using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using TaskManagement.Api.DTOs.Tasks;
using TaskManagement.Api.DTOs.Users;
using TaskManagement.Api.Realtime;

namespace TaskManagement.Tests.Integration;

/// <summary>The live-update hub through the real pipeline: authentication, who hears what, revocation.</summary>
[Collection(ApiTestGroup.Name)]
public sealed class RealtimeEndpointsTests
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan Quiet = TimeSpan.FromMilliseconds(500);

    private readonly ApiFactory _factory;

    public RealtimeEndpointsTests(ApiFactory factory)
    {
        _factory = factory ?? throw new ArgumentNullException(nameof(factory));
    }

    private HubConnection Connect(string token) =>
        new HubConnectionBuilder()
            .WithUrl(new Uri(_factory.Server.BaseAddress, TaskHub.Path), options =>
            {
                options.HttpMessageHandlerFactory = _ => _factory.Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling; // TestServer has no real sockets
                options.AccessTokenProvider = () => Task.FromResult<string?>(token);
            })
            .AddJsonProtocol(options => options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()))
            .Build();

    /// <summary>Connects and returns a channel of every taskChanged message the connection receives.</summary>
    private async Task<(HubConnection Connection, System.Threading.Channels.Channel<TaskChangedMessage> Messages)> ListenAsync(string token)
    {
        var connection = Connect(token);
        var messages = System.Threading.Channels.Channel.CreateUnbounded<TaskChangedMessage>();
        connection.On<TaskChangedMessage>(TaskHub.TaskChangedMethod, message => messages.Writer.TryWrite(message));
        await connection.StartAsync();
        return (connection, messages);
    }

    private static async Task<TaskChangedMessage> NextAsync(System.Threading.Channels.Channel<TaskChangedMessage> messages)
    {
        using var timeout = new CancellationTokenSource(Wait);
        return await messages.Reader.ReadAsync(timeout.Token);
    }

    [Fact]
    public async Task Negotiate_WithoutToken_Is401()
    {
        var response = await _factory.CreateClient().PostAsync($"{TaskHub.Path}/negotiate?negotiateVersion=1", null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task QueryStringToken_IsAcceptedByTheHubOnly()
    {
        var (_, auth) = await ApiClient.NewUserAsync(_factory);
        var anonymous = _factory.CreateClient();
        var token = Uri.EscapeDataString(auth.Token);

        var hub = await anonymous.PostAsync($"{TaskHub.Path}/negotiate?negotiateVersion=1&access_token={token}", null);
        var api = await anonymous.GetAsync($"/api/users/me?access_token={token}");

        Assert.Equal(HttpStatusCode.OK, hub.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, api.StatusCode); // every other endpoint needs the header
    }

    [Fact]
    public async Task Negotiate_WithAForgedToken_Is401()
    {
        var response = await _factory.CreateClient()
            .PostAsync($"{TaskHub.Path}/negotiate?negotiateVersion=1&access_token=not.a.token", null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task TaskChange_ReachesCreatorAssigneeAndAdmins_ButNotOtherUsers()
    {
        var (bobClient, bob) = await ApiClient.NewUserAsync(_factory);
        var (_, outsider) = await ApiClient.NewUserAsync(_factory);
        var (_, admin) = await ApiClient.AdminAsync(_factory);

        var (bobHub, bobMessages) = await ListenAsync(bob.Token);
        var (outsiderHub, outsiderMessages) = await ListenAsync(outsider.Token);
        var (adminHub, adminMessages) = await ListenAsync(admin.Token);
        await using (bobHub)
        await using (outsiderHub)
        await using (adminHub)
        {
            var created = await bobClient.PostAsJsonAsync("/api/tasks", new CreateTaskRequest { Title = "Live task" }, ApiClient.Json);
            var task = await created.Content.ReadFromJsonAsync<TaskDto>(ApiClient.Json);
            Assert.NotNull(task);

            Assert.Equal(new TaskChangedMessage(task.Id, TaskChangeKind.Created), await NextAsync(bobMessages));
            Assert.Equal(new TaskChangedMessage(task.Id, TaskChangeKind.Created), await NextAsync(adminMessages));

            var moved = await bobClient.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "InProgress" });
            moved.EnsureSuccessStatusCode();
            Assert.Equal(new TaskChangedMessage(task.Id, TaskChangeKind.Updated), await NextAsync(bobMessages));

            await Task.Delay(Quiet);
            Assert.False(outsiderMessages.Reader.TryRead(out _), "A user who cannot see the task must hear nothing.");
        }
    }

    [Fact]
    public async Task PasswordChange_ClosesTheLiveConnectionsOpenedWithOldTokens()
    {
        var (client, user) = await ApiClient.NewUserAsync(_factory);
        var (connection, _) = await ListenAsync(user.Token);
        await using (connection)
        {
            var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            connection.Closed += _ =>
            {
                closed.TrySetResult();
                return Task.CompletedTask;
            };

            var change = await client.PostAsJsonAsync("/api/users/me/password", new ChangePasswordRequest
            {
                CurrentPassword = "Password123",
                NewPassword = "Password456",
            });
            change.EnsureSuccessStatusCode();

            await closed.Task.WaitAsync(Wait);
            Assert.Equal(HubConnectionState.Disconnected, connection.State);

            // The old token cannot open a new connection either.
            var retry = Connect(user.Token);
            await using (retry)
            {
                await Assert.ThrowsAnyAsync<HttpRequestException>(() => retry.StartAsync());
            }
        }
    }

    [Fact]
    public async Task Registry_ForgetsConnectionsThatEnd()
    {
        var (_, user) = await ApiClient.NewUserAsync(_factory);
        var connections = _factory.Services.GetRequiredService<IRealtimeConnections>();

        var (connection, _) = await ListenAsync(user.Token);
        await connection.DisposeAsync();
        await Task.Delay(Quiet);

        Assert.Equal(0, connections.CloseAll(user.User.Id));
    }
}
