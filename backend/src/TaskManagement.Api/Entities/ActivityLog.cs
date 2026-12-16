namespace TaskManagement.Api.Entities;

/// <summary>
/// Append-only audit trail of what happened to a task (created, updated, status changed, ...).
/// Deliberately NOT a <see cref="BaseEntity"/>: audit entries are never edited or deleted.
/// </summary>
public class ActivityLog
{
    public long Id { get; set; }

    public int TaskItemId { get; set; }

    public TaskItem? TaskItem { get; set; }

    /// <summary>User who performed the action (null if that user was later soft-deleted and filtered out).</summary>
    public int? UserId { get; set; }

    public User? User { get; set; }

    public ActivityAction Action { get; set; }

    /// <summary>Human-readable summary, e.g. "Status: Pending → In progress" or "Assigned to Sara Ali".</summary>
    public string Details { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; }
}
