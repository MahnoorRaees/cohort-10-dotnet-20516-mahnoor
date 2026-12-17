using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using TaskManagement.Api.Logging;

namespace TaskManagement.Api.Realtime;

/// <summary>
/// Open hub connections by user, so a user's live connections can be closed the moment their
/// tokens are revoked (password change, account deleted) instead of when the token expires.
/// </summary>
public interface IRealtimeConnections
{
    void Add(HubCallerContext connection, int userId);

    void Remove(string connectionId);

    /// <summary>Closes every open connection of the user. Their client must reconnect with a valid token.</summary>
    int CloseAll(int userId);
}

/// <summary>
/// In-memory registry for a single API instance. Running several instances needs a SignalR
/// backplane (for example Redis) and a shared registry; see ADR-0008.
/// </summary>
public sealed class RealtimeConnections : IRealtimeConnections
{
    private readonly ConcurrentDictionary<string, (int UserId, HubCallerContext Context)> _connections = new(StringComparer.Ordinal);
    private readonly ILogger<RealtimeConnections> _logger;

    public RealtimeConnections(ILogger<RealtimeConnections> logger)
    {
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public void Add(HubCallerContext connection, int userId)
    {
        ArgumentNullException.ThrowIfNull(connection);
        _connections[connection.ConnectionId] = (userId, connection);
    }

    public void Remove(string connectionId) => _connections.TryRemove(connectionId, out _);

    public int CloseAll(int userId)
    {
        var closed = 0;
        foreach (var (connectionId, entry) in _connections)
        {
            if (entry.UserId == userId && _connections.TryRemove(connectionId, out _))
            {
                entry.Context.Abort();
                closed++;
            }
        }

        if (closed > 0)
        {
            _logger.RealtimeConnectionsClosed(userId, closed);
        }

        return closed;
    }
}
