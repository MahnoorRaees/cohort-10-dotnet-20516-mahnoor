using Microsoft.AspNetCore.SignalR;
using TaskManagement.Api.Logging;

namespace TaskManagement.Api.Realtime;

public enum TaskChangeKind
{
    Created,
    Updated,
    Deleted,
}

/// <summary>What a client receives: which task changed and how. No task data.</summary>
public sealed record TaskChangedMessage(int TaskId, TaskChangeKind Kind);

/// <summary>Tells the people who can see a task that it changed.</summary>
public interface ITaskNotifier
{
    /// <summary>
    /// Notifies the given users and every admin. Pass everyone who could see the task before
    /// or after the change (creator, old and new assignee). Never throws: a failed notification
    /// must not fail the change that was already saved.
    /// </summary>
    Task TaskChangedAsync(int taskId, TaskChangeKind kind, IEnumerable<int?> userIds);
}

public sealed class SignalRTaskNotifier : ITaskNotifier
{
    private readonly IHubContext<TaskHub> _hub;
    private readonly ILogger<SignalRTaskNotifier> _logger;

    public SignalRTaskNotifier(IHubContext<TaskHub> hub, ILogger<SignalRTaskNotifier> logger)
    {
        _hub = hub ?? throw new ArgumentNullException(nameof(hub));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public async Task TaskChangedAsync(int taskId, TaskChangeKind kind, IEnumerable<int?> userIds)
    {
        ArgumentNullException.ThrowIfNull(userIds);

        var groups = userIds
            .OfType<int>()
            .Distinct()
            .Select(TaskHub.UserGroup)
            .Append(TaskHub.AdminsGroup)
            .ToList();

        try
        {
            // Not tied to the request's cancellation: the change is saved, so the message should go out.
            await _hub.Clients.Groups(groups).SendAsync(TaskHub.TaskChangedMethod, new TaskChangedMessage(taskId, kind));
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            _logger.RealtimeNotifyFailed(ex, taskId);
        }
    }
}
