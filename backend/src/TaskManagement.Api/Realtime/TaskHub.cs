using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using TaskManagement.Api.Data;
using TaskManagement.Api.Extensions;
using TaskManagement.Api.Logging;
using TaskManagement.Api.Security;

namespace TaskManagement.Api.Realtime;

/// <summary>
/// Push channel for "a task you can see has changed". Clients only listen: the hub has no methods
/// they can call. Messages carry a task id and the kind of change, never task data, so the browser
/// re-reads the task through the normal API, where every visibility rule is applied again.
/// </summary>
[Authorize]
public sealed class TaskHub : Hub
{
    public const string Path = "/hubs/tasks";
    public const string TaskChangedMethod = "taskChanged";
    public const string AdminsGroup = "admins";

    private readonly IRealtimeConnections _connections;
    private readonly AppDbContext _db;
    private readonly ILogger<TaskHub> _logger;

    public TaskHub(IRealtimeConnections connections, AppDbContext db, ILogger<TaskHub> logger)
    {
        _connections = connections ?? throw new ArgumentNullException(nameof(connections));
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    /// <summary>The group that receives the changes of one user's tasks.</summary>
    public static string UserGroup(int userId) => FormattableString.Invariant($"user:{userId}");

    public override async Task OnConnectedAsync()
    {
        var user = Context.User ?? throw new HubException("Authentication is required.");
        var userId = user.GetUserId();

        _connections.Add(Context, userId);
        try
        {
            // The token was checked before the connection was registered. If it was revoked in between,
            // CloseAll did not see this connection, so check again now that it can.
            if (!await TokenRevocationValidator.IsTokenStillValidAsync(user, _db, Context.ConnectionAborted))
            {
                _connections.Remove(Context.ConnectionId);
                _logger.RevokedTokenRejected();
                Context.Abort();
                return;
            }

            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId), Context.ConnectionAborted);
            if (user.IsInRole(AuthenticationExtensions.AdminRole))
            {
                await Groups.AddToGroupAsync(Context.ConnectionId, AdminsGroup, Context.ConnectionAborted);
            }

            _logger.RealtimeConnected(userId);
            await base.OnConnectedAsync();
        }
        catch
        {
            // SignalR does not call OnDisconnectedAsync when this method fails, so clean up here.
            _connections.Remove(Context.ConnectionId);
            throw;
        }
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        // Group membership ends with the connection; only our own registry needs cleaning up.
        _connections.Remove(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }
}
