namespace TaskManagement.Api.Entities;

/// <summary>A single task. Named TaskItem to avoid clashing with System.Threading.Tasks.Task.</summary>
public class TaskItem : BaseEntity
{
    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }

    public TaskItemStatus Status { get; set; } = TaskItemStatus.Pending;

    public TaskPriority Priority { get; set; } = TaskPriority.Medium;

    public DateTime? DueDate { get; set; }

    public int? CategoryId { get; set; }

    public Category? Category { get; set; }

    /// <summary>User the task is assigned to (null = unassigned).</summary>
    public int? AssignedToUserId { get; set; }

    public User? AssignedToUser { get; set; }

    /// <summary>
    /// Always set by the API when a task is created. Optional at the database level on purpose:
    /// a required relationship to a soft-deletable User would make EF Core use an INNER JOIN, and
    /// tasks whose creator was soft-deleted would disappear from queries that include the creator.
    /// As an optional relationship EF uses a LEFT JOIN: the task stays visible and the creator is null.
    /// </summary>
    public int? CreatedByUserId { get; set; }

    public User? CreatedByUser { get; set; }

    /// <summary>When the task was moved to <see cref="TaskItemStatus.Completed"/> (null otherwise).</summary>
    public DateTime? CompletedAt { get; set; }

    /// <summary>
    /// Increases by one on every change to the task, including a soft delete (set by
    /// <c>AppDbContext</c>). It is a concurrency token: a save only succeeds if no other request
    /// changed the task since it was read.
    /// </summary>
    public int Revision { get; set; }

    public ICollection<ActivityLog> Activities { get; set; } = [];
}
