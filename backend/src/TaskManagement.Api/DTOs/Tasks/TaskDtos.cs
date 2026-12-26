namespace TaskManagement.Api.DTOs.Tasks;

/// <summary>Minimal view of a user referenced by a task.</summary>
public sealed record UserSummaryDto(int Id, string FullName, string Email);

public sealed record CategorySummaryDto(int Id, string Name);

/// <summary>Task as shown in lists and on the detail page.</summary>
public sealed record TaskDto(
    int Id,
    string Title,
    string? Description,
    string Status,
    string Priority,
    DateTime? DueDate,
    bool IsOverdue,
    CategorySummaryDto? Category,
    UserSummaryDto? AssignedTo,
    UserSummaryDto? CreatedBy,
    DateTime CreatedAt,
    DateTime? UpdatedAt,
    DateTime? CompletedAt,
    TaskPermissionsDto Permissions)
{
    /// <summary>
    /// Version of the task, raised on every change. Send it back as
    /// <see cref="UpdateTaskRequest.ExpectedRevision"/> so a save never overwrites a newer change.
    /// </summary>
    public int Revision { get; init; }
}

/// <summary>What the current user may do with this task, so the UI can show/hide buttons.</summary>
public sealed record TaskPermissionsDto(bool CanEdit, bool CanChangeStatus, bool CanDelete);

public sealed record ActivityDto(long Id, string Action, string Details, UserSummaryDto? User, DateTime CreatedAt);

/// <summary>The rows of a CSV export, and whether the export limit left some out.</summary>
public sealed record TaskExport(IReadOnlyList<TaskDto> Tasks, bool Truncated);
