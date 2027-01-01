using System.Security.Claims;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Realtime;
using TaskManagement.Api.Services;
using TaskManagement.Tests.TestHelpers;

namespace TaskManagement.Tests.Realtime;

public sealed class RealtimeUnitTests
{
    private static Mock<HubCallerContext> Connection(string id)
    {
        var context = new Mock<HubCallerContext>();
        context.SetupGet(c => c.ConnectionId).Returns(id);
        return context;
    }

    /// <summary>A connection of user 7 whose token carries the given version.</summary>
    private static Mock<HubCallerContext> SignedInConnection(string id, int tokenVersion)
    {
        var connection = Connection(id);
        connection.SetupGet(c => c.User).Returns(new ClaimsPrincipal(new ClaimsIdentity(
            [
                new Claim(AuthClaimTypes.UserId, "7"),
                new Claim(AuthClaimTypes.Role, "User"),
                new Claim(AuthClaimTypes.TokenVersion, tokenVersion.ToString(System.Globalization.CultureInfo.InvariantCulture)),
            ],
            "Test")));
        return connection;
    }

    [Fact]
    public void CloseAll_AbortsOnlyThatUsersConnections_Once()
    {
        var registry = new RealtimeConnections(NullLogger<RealtimeConnections>.Instance);
        var alicePhone = Connection("a1");
        var aliceLaptop = Connection("a2");
        var bob = Connection("b1");
        registry.Add(alicePhone.Object, 2);
        registry.Add(aliceLaptop.Object, 2);
        registry.Add(bob.Object, 3);

        Assert.Equal(2, registry.CloseAll(2));
        Assert.Equal(0, registry.CloseAll(2)); // already gone

        alicePhone.Verify(c => c.Abort(), Times.Once);
        aliceLaptop.Verify(c => c.Abort(), Times.Once);
        bob.Verify(c => c.Abort(), Times.Never);
    }

    [Fact]
    public void Remove_ForgetsTheConnection()
    {
        var registry = new RealtimeConnections(NullLogger<RealtimeConnections>.Instance);
        var connection = Connection("c1");
        registry.Add(connection.Object, 5);

        registry.Remove("c1");

        Assert.Equal(0, registry.CloseAll(5));
        connection.Verify(c => c.Abort(), Times.Never);
    }

    [Theory]
    [InlineData(2, false)] // current token
    [InlineData(1, true)] // revoked after the handshake, before the hub registered the connection
    public async Task Hub_ChecksTheTokenAgainOnceTheConnectionIsRegistered(int tokenVersion, bool aborted)
    {
        using var db = TestDbContextFactory.Create();
        db.Users.Add(new User { Id = 7, FullName = "Sara", Email = "sara@test.com", PasswordHash = "x", TokenVersion = 2 });
        await db.SaveChangesAsync();
        var connection = SignedInConnection("c1", tokenVersion);
        var groups = new Mock<IGroupManager>();
        var registry = new RealtimeConnections(NullLogger<RealtimeConnections>.Instance);
        using var hub = new TaskHub(registry, db, NullLogger<TaskHub>.Instance) { Context = connection.Object, Groups = groups.Object };

        await hub.OnConnectedAsync();

        connection.Verify(c => c.Abort(), aborted ? Times.Once : Times.Never);
        groups.Verify(
            g => g.AddToGroupAsync("c1", TaskHub.UserGroup(7), It.IsAny<CancellationToken>()),
            aborted ? Times.Never : Times.Once);
        Assert.Equal(aborted ? 0 : 1, registry.CloseAll(7));
    }

    [Fact]
    public async Task Hub_ForgetsAConnectionThatFailsWhileOpening()
    {
        using var db = TestDbContextFactory.Create();
        db.Users.Add(new User { Id = 7, FullName = "Sara", Email = "sara@test.com", PasswordHash = "x", TokenVersion = 2 });
        await db.SaveChangesAsync();
        var groups = new Mock<IGroupManager>();
        groups.Setup(g => g.AddToGroupAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("The connection is gone."));
        var registry = new RealtimeConnections(NullLogger<RealtimeConnections>.Instance);
        using var hub = new TaskHub(registry, db, NullLogger<TaskHub>.Instance)
        {
            Context = SignedInConnection("c1", tokenVersion: 2).Object,
            Groups = groups.Object,
        };

        await Assert.ThrowsAsync<InvalidOperationException>(hub.OnConnectedAsync);

        Assert.Equal(0, registry.CloseAll(7));
    }

    [Fact]
    public async Task Notifier_SendsToEachUserOnceAndToAdmins()
    {
        var proxy = new Mock<IClientProxy>();
        IReadOnlyList<string>? groups = null;
        var clients = new Mock<IHubClients>();
        clients.Setup(c => c.Groups(It.IsAny<IReadOnlyList<string>>()))
            .Callback<IReadOnlyList<string>>(g => groups = g)
            .Returns(proxy.Object);
        var hub = new Mock<IHubContext<TaskHub>>();
        hub.SetupGet(h => h.Clients).Returns(clients.Object);
        var notifier = new SignalRTaskNotifier(hub.Object, NullLogger<SignalRTaskNotifier>.Instance);

        await notifier.TaskChangedAsync(7, TaskChangeKind.Updated, [2, null, 2, 3]);

        Assert.Equal(["user:2", "user:3", TaskHub.AdminsGroup], groups);
        proxy.Verify(p => p.SendCoreAsync(
            TaskHub.TaskChangedMethod,
            It.Is<object?[]>(args => args.Length == 1 && Equals(args[0], new TaskChangedMessage(7, TaskChangeKind.Updated))),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Notifier_SwallowsSendFailures()
    {
        var clients = new Mock<IHubClients>();
        clients.Setup(c => c.Groups(It.IsAny<IReadOnlyList<string>>())).Throws(new InvalidOperationException("down"));
        var hub = new Mock<IHubContext<TaskHub>>();
        hub.SetupGet(h => h.Clients).Returns(clients.Object);
        var notifier = new SignalRTaskNotifier(hub.Object, NullLogger<SignalRTaskNotifier>.Instance);

        // The task change is already saved; a broken push must not turn the request into an error.
        var failure = await Record.ExceptionAsync(() => notifier.TaskChangedAsync(1, TaskChangeKind.Created, [1]));

        Assert.Null(failure);
    }

    [Fact]
    public void Constructors_RejectNull()
    {
        Assert.Throws<ArgumentNullException>(() => new RealtimeConnections(null!));
        Assert.Throws<ArgumentNullException>(() => new SignalRTaskNotifier(null!, NullLogger<SignalRTaskNotifier>.Instance));
        Assert.Throws<ArgumentNullException>(() => new SignalRTaskNotifier(Mock.Of<IHubContext<TaskHub>>(), null!));
    }
}
