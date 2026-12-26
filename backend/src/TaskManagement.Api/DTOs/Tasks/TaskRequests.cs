using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using TaskManagement.Api.Entities;

namespace TaskManagement.Api.DTOs.Tasks;

public sealed record CreateTaskRequest
{
    [Required]
    [StringLength(200, MinimumLength = 3)]
    public string Title { get; init; } = string.Empty;

    [StringLength(2000)]
    public string? Description { get; init; }

    [EnumDataType(typeof(TaskPriority))]
    public TaskPriority Priority { get; init; } = TaskPriority.Medium;

    public DateTime? DueDate { get; init; }

    [Range(1, int.MaxValue)]
    public int? CategoryId { get; init; }

    /// <summary>Admin may assign to anyone; a regular user can only assign to themselves (or leave empty).</summary>
    [Range(1, int.MaxValue)]
    public int? AssignedToUserId { get; init; }
}

public sealed record UpdateTaskRequest
{
    [Required]
    [StringLength(200, MinimumLength = 3)]
    public string Title { get; init; } = string.Empty;

    [StringLength(2000)]
    public string? Description { get; init; }

    // PUT replaces every field: a body without status or priority is rejected (400) instead of
    // silently resetting them to Pending / Low.
    [JsonRequired]
    [EnumDataType(typeof(TaskItemStatus))]
    public TaskItemStatus Status { get; init; }

    [JsonRequired]
    [EnumDataType(typeof(TaskPriority))]
    public TaskPriority Priority { get; init; }

    public DateTime? DueDate { get; init; }

    [Range(1, int.MaxValue)]
    public int? CategoryId { get; init; }

    [Range(1, int.MaxValue)]
    public int? AssignedToUserId { get; init; }

    /// <summary>
    /// The task's <c>revision</c> when the editor opened it. If the task has changed since, the update
    /// is refused with 409 Conflict instead of overwriting that change. Optional for API clients.
    /// </summary>
    [Range(0, int.MaxValue)]
    public int? ExpectedRevision { get; init; }
}

public sealed record UpdateTaskStatusRequest
{
    [Required]
    [EnumDataType(typeof(TaskItemStatus))]
    public TaskItemStatus? Status { get; init; }
}

public enum TaskSortField
{
    CreatedAt = 0,
    DueDate = 1,
    Priority = 2,
    Title = 3,
    Status = 4,
}

public enum SortDirection
{
    Desc = 0,
    Asc = 1,
}

/// <summary>Query-string filters for GET /api/tasks. Every filter is optional.</summary>
public sealed record TaskQuery
{
    /// <summary>Free-text search in title and description.</summary>
    [StringLength(100)]
    public string? Search { get; init; }

    [EnumDataType(typeof(TaskItemStatus))]
    public TaskItemStatus? Status { get; init; }

    [EnumDataType(typeof(TaskPriority))]
    public TaskPriority? Priority { get; init; }

    [Range(1, int.MaxValue)]
    public int? CategoryId { get; init; }

    /// <summary>Admin only: filter by assignee. Ignored for regular users.</summary>
    [Range(1, int.MaxValue)]
    public int? AssignedToUserId { get; init; }

    public DateTime? DueFrom { get; init; }

    public DateTime? DueTo { get; init; }

    /// <summary>Only tasks past their due date that are not completed.</summary>
    public bool? Overdue { get; init; }

    [EnumDataType(typeof(TaskSortField))]
    public TaskSortField SortBy { get; init; } = TaskSortField.CreatedAt;

    [EnumDataType(typeof(SortDirection))]
    public SortDirection SortDirection { get; init; } = SortDirection.Desc;

    [Range(1, 10_000)]
    public int Page { get; init; } = 1;

    [Range(1, 100)]
    public int PageSize { get; init; } = 10;
}
