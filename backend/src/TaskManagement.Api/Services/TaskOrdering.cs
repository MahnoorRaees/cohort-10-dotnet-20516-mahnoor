using System.Linq.Expressions;
using TaskManagement.Api.Entities;

namespace TaskManagement.Api.Services;

/// <summary>
/// Sort keys for columns stored as strings. Ordering by the property itself would make SQL Server
/// sort the names alphabetically (Critical, High, Low, Medium) instead of by their meaning.
/// </summary>
internal static class TaskOrdering
{
    public static readonly Expression<Func<TaskItem, int>> PriorityRank = t =>
        t.Priority == TaskPriority.Critical ? 3 :
        t.Priority == TaskPriority.High ? 2 :
        t.Priority == TaskPriority.Medium ? 1 : 0;

    public static readonly Expression<Func<TaskItem, int>> StatusRank = t =>
        t.Status == TaskItemStatus.Completed ? 2 :
        t.Status == TaskItemStatus.InProgress ? 1 : 0;
}
