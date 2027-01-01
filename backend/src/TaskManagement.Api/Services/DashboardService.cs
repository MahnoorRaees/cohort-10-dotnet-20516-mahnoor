using Microsoft.EntityFrameworkCore;
using TaskManagement.Api.Data;
using TaskManagement.Api.DTOs.Dashboard;
using TaskManagement.Api.DTOs.Tasks;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Exceptions;
using TaskManagement.Api.Security;

namespace TaskManagement.Api.Services;

public interface IDashboardService
{
    Task<DashboardStatsDto> GetStatsAsync(CancellationToken cancellationToken = default);

    /// <summary>The team view for an Admin. Throws <see cref="ForbiddenException"/> for anyone else.</summary>
    Task<AdminOverviewDto> GetAdminOverviewAsync(CancellationToken cancellationToken = default);

    /// <summary>The signed-in user's own work, whatever their role.</summary>
    Task<MyOverviewDto> GetMyOverviewAsync(CancellationToken cancellationToken = default);
}

/// <summary>
/// Dashboard numbers, computed with aggregate queries in the database (no task rows are loaded).
/// Regular users get stats for their own tasks; an Admin gets stats for all tasks.
/// </summary>
public sealed class DashboardService : IDashboardService
{
    /// <summary>How many people the workload list shows.</summary>
    public const int WorkloadSize = 10;

    /// <summary>How many entries the activity feeds show.</summary>
    public const int ActivitySize = 10;

    /// <summary>How many tasks "Up next" shows.</summary>
    public const int UpNextSize = 5;

    private readonly AppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly TimeProvider _timeProvider;

    public DashboardService(AppDbContext db, ICurrentUser currentUser, TimeProvider timeProvider)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _currentUser = currentUser ?? throw new ArgumentNullException(nameof(currentUser));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public async Task<DashboardStatsDto> GetStatsAsync(CancellationToken cancellationToken = default)
    {
        var tasks = _db.Tasks.AsNoTracking();
        if (!_currentUser.IsAdmin)
        {
            var userId = _currentUser.UserId;
            tasks = tasks.Where(t => t.CreatedByUserId == userId || t.AssignedToUserId == userId);
        }

        var today = _timeProvider.GetUtcNow().UtcDateTime.Date;
        var weekEnd = today.AddDays(7);

        // One aggregate query, so every number on the dashboard comes from the same snapshot of the
        // data (separate COUNT queries could each see a different state while tasks are changing).
        // Tasks are grouped by status, priority, category and due-date bucket; the groups are few,
        // and all totals are added up from them in memory.
        var groups = await tasks
            .GroupBy(t => new
            {
                t.Status,
                t.Priority,
                // A soft-deleted category is filtered out of t.Category, so its tasks count as uncategorized.
                CategoryId = t.Category == null ? null : (int?)t.Category.Id,
                CategoryName = t.Category == null ? null : t.Category.Name,
                Due = t.DueDate == null ? DueBucket.None
                    : t.DueDate < today ? DueBucket.Overdue
                    : t.DueDate == today ? DueBucket.Today
                    : t.DueDate < weekEnd ? DueBucket.ThisWeek
                    : DueBucket.Later,
            })
            .Select(g => new { g.Key.Status, g.Key.Priority, g.Key.CategoryId, g.Key.CategoryName, g.Key.Due, Count = g.Count() })
            .ToListAsync(cancellationToken);

        int Sum(Func<TaskItemStatus, TaskPriority, DueBucket, bool> predicate) =>
            groups.Where(g => predicate(g.Status, g.Priority, g.Due)).Sum(g => g.Count);

        var pending = Sum((s, _, _) => s == TaskItemStatus.Pending);
        var inProgress = Sum((s, _, _) => s == TaskItemStatus.InProgress);
        var completed = Sum((s, _, _) => s == TaskItemStatus.Completed);
        var total = pending + inProgress + completed;

        var overdue = Sum((s, _, d) => s != TaskItemStatus.Completed && d == DueBucket.Overdue);
        var dueToday = Sum((s, _, d) => s != TaskItemStatus.Completed && d == DueBucket.Today);
        var dueThisWeek = Sum((s, _, d) => s != TaskItemStatus.Completed && d is DueBucket.Today or DueBucket.ThisWeek);

        var byCategory = groups
            .GroupBy(g => (g.CategoryId, g.CategoryName))
            .Select(c => new CategoryCountDto(c.Key.CategoryId, c.Key.CategoryName ?? "Uncategorized", c.Sum(g => g.Count)))
            .ToList();

        // Always return every priority (with 0s) so charts have a stable shape.
        var byPriority = Enum.GetValues<TaskPriority>()
            .ToDictionary(p => p.ToString(), p => Sum((_, priority, _) => priority == p));

        return new DashboardStatsDto(
            Scope: _currentUser.IsAdmin ? "All" : "Mine",
            Total: total,
            Pending: pending,
            InProgress: inProgress,
            Completed: completed,
            Overdue: overdue,
            DueToday: dueToday,
            DueThisWeek: dueThisWeek,
            CompletionRate: total == 0 ? 0 : Math.Round(completed * 100.0 / total, 1),
            ByPriority: byPriority,
            ByCategory: byCategory.OrderByDescending(c => c.Count).ThenBy(c => c.Name, StringComparer.Ordinal).ToList());
    }

    public async Task<AdminOverviewDto> GetAdminOverviewAsync(CancellationToken cancellationToken = default)
    {
        // The endpoint is Admin-only as well; this check keeps the service safe on its own.
        if (!_currentUser.IsAdmin)
        {
            throw new ForbiddenException("Only an Admin can see the team overview.");
        }

        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var today = now.Date;
        var since = now.AddDays(-7);

        var roles = await _db.Users.AsNoTracking()
            .GroupBy(u => u.Role)
            .Select(g => new { Role = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);
        var newUsers = await _db.Users.AsNoTracking().CountAsync(u => u.CreatedAt >= since, cancellationToken);
        var admins = roles.Where(r => r.Role == UserRole.Admin).Sum(r => r.Count);
        var regular = roles.Where(r => r.Role == UserRole.User).Sum(r => r.Count);

        // No owner, or an owner whose account was deleted: both are waiting for someone to take them.
        // Tasks keep the id of a deleted owner, but deleted accounts are filtered out of Users.
        var unassignedOpen = await _db.Tasks.AsNoTracking()
            .CountAsync(
                t => t.Status != TaskItemStatus.Completed && !_db.Users.Any(u => u.Id == t.AssignedToUserId),
                cancellationToken);

        return new AdminOverviewDto(
            new UserCountsDto(admins + regular, admins, regular, newUsers),
            unassignedOpen,
            await WorkloadAsync(today, since, cancellationToken),
            await RecentActivityAsync(_db.Tasks.AsNoTracking(), cancellationToken));
    }

    public async Task<MyOverviewDto> GetMyOverviewAsync(CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.UserId;
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var today = now.Date;
        var since = now.AddDays(-7);

        var mine = _db.Tasks.AsNoTracking().Where(t => t.CreatedByUserId == userId || t.AssignedToUserId == userId);

        // One query for the three numbers, so they come from the same snapshot. It returns one row,
        // or none when the user has no tasks.
        var rows = await mine
            .GroupBy(_ => 1)
            .Select(g => new
            {
                AssignedOpen = g.Count(t => t.AssignedToUserId == userId && t.Status != TaskItemStatus.Completed),
                CreatedOpen = g.Count(t => t.CreatedByUserId == userId && t.Status != TaskItemStatus.Completed),
                Completed = g.Count(t => t.AssignedToUserId == userId && t.Status == TaskItemStatus.Completed
                    && t.CompletedAt != null && t.CompletedAt >= since),
            })
            .ToListAsync(cancellationToken);
        var counts = rows.SingleOrDefault();

        // Overdue first, then by due date (tasks without one last), then the most urgent priority.
        var upNext = await _db.Tasks.AsNoTracking()
            .Where(t => t.AssignedToUserId == userId && t.Status != TaskItemStatus.Completed)
            .OrderBy(t => t.DueDate == null)
            .ThenBy(t => t.DueDate)
            .ThenByDescending(TaskOrdering.PriorityRank)
            .ThenBy(t => t.Id)
            .Take(UpNextSize)
            .Select(t => new { t.Id, t.Title, t.Status, t.Priority, t.DueDate })
            .ToListAsync(cancellationToken);

        return new MyOverviewDto(
            counts?.AssignedOpen ?? 0,
            counts?.CreatedOpen ?? 0,
            counts?.Completed ?? 0,
            upNext.Select(t => new UpNextTaskDto(
                t.Id, t.Title, t.Status.ToString(), t.Priority.ToString(), t.DueDate, t.DueDate < today)).ToList(),
            await RecentActivityAsync(mine, cancellationToken));
    }

    /// <summary>
    /// Open work per person, busiest first. People with nothing assigned fill the remaining places,
    /// so the Admin can also see who is free.
    /// </summary>
    private async Task<IReadOnlyList<WorkloadDto>> WorkloadAsync(DateTime today, DateTime since, CancellationToken cancellationToken)
    {
        var perAssignee = await _db.Tasks.AsNoTracking()
            .Where(t => t.AssignedToUserId != null)
            .GroupBy(t => t.AssignedToUserId!.Value)
            .Select(g => new
            {
                UserId = g.Key,
                Open = g.Count(t => t.Status != TaskItemStatus.Completed),
                InProgress = g.Count(t => t.Status == TaskItemStatus.InProgress),
                Overdue = g.Count(t => t.Status != TaskItemStatus.Completed && t.DueDate != null && t.DueDate < today),
                Completed = g.Count(t => t.Status == TaskItemStatus.Completed && t.CompletedAt != null && t.CompletedAt >= since),
            })
            .ToListAsync(cancellationToken);

        var ids = perAssignee.Select(w => w.UserId).ToList();
        // Deleted accounts are filtered out here, so their old tasks do not show up as a person.
        var names = await _db.Users.AsNoTracking()
            .Where(u => ids.Contains(u.Id))
            .Select(u => new { u.Id, u.FullName })
            .ToDictionaryAsync(u => u.Id, u => u.FullName, cancellationToken);

        var busy = perAssignee
            .Where(w => names.ContainsKey(w.UserId))
            .Select(w => new WorkloadDto(w.UserId, names[w.UserId], w.Open, w.InProgress, w.Overdue, w.Completed))
            .OrderByDescending(w => w.Open)
            .ThenByDescending(w => w.Overdue)
            .ThenBy(w => w.FullName, StringComparer.Ordinal)
            .Take(WorkloadSize)
            .ToList();

        if (busy.Count < WorkloadSize)
        {
            var listed = busy.Select(w => w.UserId).ToList();
            var free = await _db.Users.AsNoTracking()
                .Where(u => !listed.Contains(u.Id))
                .OrderBy(u => u.FullName)
                .ThenBy(u => u.Id)
                .Take(WorkloadSize - busy.Count)
                .Select(u => new WorkloadDto(u.Id, u.FullName, 0, 0, 0, 0))
                .ToListAsync(cancellationToken);
            busy.AddRange(free);
        }

        return busy;
    }

    /// <summary>The latest activity on the given tasks, newest first. Deleted tasks are left out.</summary>
    private async Task<IReadOnlyList<RecentActivityDto>> RecentActivityAsync(IQueryable<TaskItem> tasks, CancellationToken cancellationToken) =>
        await (from a in _db.ActivityLogs.AsNoTracking()
               join t in tasks on a.TaskItemId equals t.Id
               orderby a.CreatedAt descending, a.Id descending
               select new RecentActivityDto(
                   a.Id,
                   t.Id,
                   t.Title,
                   a.Action.ToString(),
                   a.Details,
                   a.User == null ? null : new UserSummaryDto(a.User.Id, a.User.FullName, a.User.Email),
                   a.CreatedAt))
            .Take(ActivitySize)
            .ToListAsync(cancellationToken);

    private enum DueBucket
    {
        None,
        Overdue,
        Today,
        ThisWeek,
        Later,
    }
}
