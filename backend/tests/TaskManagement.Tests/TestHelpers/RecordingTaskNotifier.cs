using TaskManagement.Api.Realtime;

namespace TaskManagement.Tests.TestHelpers;

/// <summary>Records live-update notifications instead of sending them.</summary>
public sealed class RecordingTaskNotifier : ITaskNotifier
{
    public List<(int TaskId, TaskChangeKind Kind, int[] UserIds)> Sent { get; } = [];

    public Task TaskChangedAsync(int taskId, TaskChangeKind kind, IEnumerable<int?> userIds)
    {
        Sent.Add((taskId, kind, userIds.OfType<int>().Distinct().Order().ToArray()));
        return Task.CompletedTask;
    }
}

/// <summary>Records which users had their live connections closed.</summary>
public sealed class RecordingRealtimeConnections : IRealtimeConnections
{
    public List<int> Closed { get; } = [];

    public void Add(Microsoft.AspNetCore.SignalR.HubCallerContext connection, int userId)
    {
    }

    public void Remove(string connectionId)
    {
    }

    public int CloseAll(int userId)
    {
        Closed.Add(userId);
        return 0;
    }
}
