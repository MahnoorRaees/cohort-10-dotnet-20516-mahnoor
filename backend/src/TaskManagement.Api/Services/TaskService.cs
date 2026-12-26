using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using TaskManagement.Api.Data;
using TaskManagement.Api.DTOs.Common;
using TaskManagement.Api.DTOs.Tasks;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Exceptions;
using TaskManagement.Api.Logging;
using TaskManagement.Api.Realtime;
using TaskManagement.Api.Security;

namespace TaskManagement.Api.Services;

public interface ITaskService
{
    Task<PagedResult<TaskDto>> GetTasksAsync(TaskQuery query, CancellationToken cancellationToken = default);

    /// <summary>
    /// Every visible task that matches the filters, in the requested order, up to
    /// <see cref="TaskService.MaxExportRows"/>. Paging is ignored.
    /// </summary>
    Task<TaskExport> ExportTasksAsync(TaskQuery query, CancellationToken cancellationToken = default);

    Task<TaskDto> GetTaskAsync(int taskId, CancellationToken cancellationToken = default);

    Task<TaskDto> CreateTaskAsync(CreateTaskRequest request, CancellationToken cancellationToken = default);

    Task<TaskDto> UpdateTaskAsync(int taskId, UpdateTaskRequest request, CancellationToken cancellationToken = default);

    Task<TaskDto> UpdateStatusAsync(int taskId, UpdateTaskStatusRequest request, CancellationToken cancellationToken = default);

    Task DeleteTaskAsync(int taskId, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ActivityDto>> GetActivityAsync(int taskId, CancellationToken cancellationToken = default);
}

/// <summary>
/// Task use cases with the authorization rules enforced in ONE place:
/// <list type="bullet">
/// <item>Admin: sees and manages every task, can assign to anyone.</item>
/// <item>User: sees tasks they created or that are assigned to them. Only the creator may edit or delete;
/// the assignee may change the status. A user can only assign a task to themselves.</item>
/// <item>A task the caller may not see returns 404 (not 403), so task ids of other users cannot be probed.</item>
/// </list>
/// </summary>
public sealed class TaskService : ITaskService
{
    private const string TaskChangedMessage = "This task was changed by someone else. Reload it and try again.";

    private readonly AppDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly TimeProvider _timeProvider;
    private readonly ILogger<TaskService> _logger;
    private readonly ITaskNotifier _notifier;

    public TaskService(
        AppDbContext db,
        ICurrentUser currentUser,
        TimeProvider timeProvider,
        ILogger<TaskService> logger,
        ITaskNotifier notifier)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _currentUser = currentUser ?? throw new ArgumentNullException(nameof(currentUser));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        _notifier = notifier ?? throw new ArgumentNullException(nameof(notifier));
    }

    private DateTime UtcNow => _timeProvider.GetUtcNow().UtcDateTime;

    private DateTime TodayUtc => UtcNow.Date;

    /// <summary>The most rows one export returns, so a single request cannot read an unbounded table.</summary>
    public const int MaxExportRows = 5000;

    public async Task<PagedResult<TaskDto>> GetTasksAsync(TaskQuery query, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(query);

        var tasks = FilterTasks(query);
        var totalCount = await tasks.CountAsync(cancellationToken);

        var items = await ApplySorting(tasks, query.SortBy, query.SortDirection)
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .Select(ToDto())
            .ToListAsync(cancellationToken);

        return new PagedResult<TaskDto>(items, query.Page, query.PageSize, totalCount);
    }

    public async Task<TaskExport> ExportTasksAsync(TaskQuery query, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(query);

        // One row more than the limit tells whether anything was left out, without a second COUNT.
        var rows = await ApplySorting(FilterTasks(query), query.SortBy, query.SortDirection)
            .Take(MaxExportRows + 1)
            .Select(ToDto())
            .ToListAsync(cancellationToken);

        var truncated = rows.Count > MaxExportRows;
        return new TaskExport(truncated ? rows.GetRange(0, MaxExportRows) : rows, truncated);
    }

    /// <summary>The visible tasks that match the filters of <paramref name="query"/> (no sorting or paging).</summary>
    private IQueryable<TaskItem> FilterTasks(TaskQuery query)
    {

        // Due dates are stored as dates (midnight), so compare whole days: a bound with a time part
        // must not exclude a task due on that day.
        var dueFromDate = query.DueFrom?.Date;
        var dueToDate = query.DueTo?.Date;
        if (dueFromDate > dueToDate)
        {
            throw new BadRequestException("DueFrom must be on or before DueTo.");
        }

        var tasks = VisibleTasks();

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            tasks = tasks.Where(t => t.Title.Contains(term) || (t.Description != null && t.Description.Contains(term)));
        }

        if (query.Status is { } status)
        {
            tasks = tasks.Where(t => t.Status == status);
        }

        if (query.Priority is { } priority)
        {
            tasks = tasks.Where(t => t.Priority == priority);
        }

        if (query.CategoryId is { } categoryId)
        {
            tasks = tasks.Where(t => t.CategoryId == categoryId);
        }

        if (query.AssignedToUserId is { } assigneeId && _currentUser.IsAdmin)
        {
            tasks = tasks.Where(t => t.AssignedToUserId == assigneeId);
        }

        if (dueFromDate is { } dueFrom)
        {
            tasks = tasks.Where(t => t.DueDate >= dueFrom);
        }

        if (dueToDate is { } dueTo)
        {
            tasks = tasks.Where(t => t.DueDate <= dueTo);
        }

        if (query.Overdue == true)
        {
            var today = TodayUtc;
            tasks = tasks.Where(t => t.DueDate < today && t.Status != TaskItemStatus.Completed);
        }

        return tasks;
    }

    public async Task<TaskDto> GetTaskAsync(int taskId, CancellationToken cancellationToken = default)
    {
        return await VisibleTasks()
            .Where(t => t.Id == taskId)
            .Select(ToDto())
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw TaskNotFound(taskId);
    }

    public async Task<TaskDto> CreateTaskAsync(CreateTaskRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        EnsureDueDateNotInPast(request.DueDate);
        await EnsureCategoryExistsAsync(request.CategoryId, cancellationToken);

        // A regular user's task is assigned to themselves by default and can only be assigned to themselves.
        var assigneeId = request.AssignedToUserId ?? (_currentUser.IsAdmin ? null : _currentUser.UserId);
        var assigneeName = await EnsureCanAssignAsync(assigneeId, currentAssigneeId: null, cancellationToken);

        var task = new TaskItem
        {
            Title = request.Title.Trim(),
            Description = NormalizeDescription(request.Description),
            Priority = request.Priority,
            Status = TaskItemStatus.Pending,
            DueDate = request.DueDate?.Date,
            CategoryId = request.CategoryId,
            AssignedToUserId = assigneeId,
            CreatedByUserId = _currentUser.UserId,
        };

        AddActivity(task, ActivityAction.Created, $"Task created with priority {task.Priority}");
        if (assigneeId is not null)
        {
            AddActivity(task, ActivityAction.Assigned, $"Assigned to {assigneeName}");
        }

        _db.Tasks.Add(task);
        await _db.SaveChangesAsync(cancellationToken);

        _logger.TaskCreated(task.Id, _currentUser.UserId);
        await _notifier.TaskChangedAsync(task.Id, TaskChangeKind.Created, [task.CreatedByUserId, task.AssignedToUserId]);
        return await GetTaskAsync(task.Id, cancellationToken);
    }

    public async Task<TaskDto> UpdateTaskAsync(int taskId, UpdateTaskRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var task = await FindVisibleTaskAsync(taskId, cancellationToken);
        if (!CanEdit(task))
        {
            throw new ForbiddenException("Only the task's creator or an admin can edit this task.");
        }

        // The editor's version must still be the current one. The revision read here is also the
        // concurrency token of the save, so a change that lands in between is refused there too.
        if (request.ExpectedRevision is { } expectedRevision && expectedRevision != task.Revision)
        {
            throw new ConflictException(TaskChangedMessage);
        }

        if (request.DueDate?.Date != task.DueDate)
        {
            EnsureDueDateNotInPast(request.DueDate);
        }

        var categoryChange = string.Empty;
        if (request.CategoryId != task.CategoryId)
        {
            await EnsureCategoryExistsAsync(request.CategoryId, cancellationToken);
            categoryChange =
                $"Category: {await CategoryNameAsync(task.CategoryId, cancellationToken)} → {await CategoryNameAsync(request.CategoryId, cancellationToken)}";
        }

        // The previous assignee must hear about the change too: the task leaves their list.
        var previousAssigneeId = task.AssignedToUserId;
        string? assigneeName = null;
        if (request.AssignedToUserId != task.AssignedToUserId)
        {
            assigneeName = await EnsureCanAssignAsync(request.AssignedToUserId, task.AssignedToUserId, cancellationToken);
        }

        var changes = new List<string>();
        Track(changes, "Title", task.Title, request.Title.Trim(), v => task.Title = v);
        Track(changes, "Description", task.Description, NormalizeDescription(request.Description), v => task.Description = v, showValues: false);
        Track(changes, "Priority", task.Priority, request.Priority, v => task.Priority = v);
        Track(changes, "Due date", task.DueDate, request.DueDate?.Date, v => task.DueDate = v, format: Display.Date);
        if (categoryChange.Length > 0)
        {
            changes.Add(categoryChange);
            task.CategoryId = request.CategoryId;
        }

        if (changes.Count > 0)
        {
            AddActivity(task, ActivityAction.Updated, string.Join("; ", changes));
        }

        if (request.AssignedToUserId != task.AssignedToUserId)
        {
            AddActivity(task, ActivityAction.Assigned, assigneeName is null ? "Unassigned" : $"Assigned to {assigneeName}");
            task.AssignedToUserId = request.AssignedToUserId;
        }

        var oldStatus = ApplyStatus(task, request.Status);

        await SaveTaskChangesAsync(cancellationToken);
        _logger.TaskUpdated(task.Id, _currentUser.UserId);
        LogStatusChange(task, oldStatus);
        await _notifier.TaskChangedAsync(
            task.Id, TaskChangeKind.Updated, [task.CreatedByUserId, previousAssigneeId, task.AssignedToUserId]);

        return await GetTaskAsync(task.Id, cancellationToken);
    }

    public async Task<TaskDto> UpdateStatusAsync(int taskId, UpdateTaskStatusRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        var newStatus = request.Status ?? throw new BadRequestException("Status is required.");

        var task = await FindVisibleTaskAsync(taskId, cancellationToken);
        if (!CanChangeStatus(task))
        {
            throw new ForbiddenException("Only the creator, the assignee or an admin can change the status.");
        }

        var oldStatus = ApplyStatus(task, newStatus);
        await SaveTaskChangesAsync(cancellationToken);
        LogStatusChange(task, oldStatus);
        await NotifyUpdatedAsync(task);

        return await GetTaskAsync(task.Id, cancellationToken);
    }

    public async Task DeleteTaskAsync(int taskId, CancellationToken cancellationToken = default)
    {
        var task = await FindVisibleTaskAsync(taskId, cancellationToken);
        if (!CanDelete(task))
        {
            throw new ForbiddenException("Only the task's creator or an admin can delete this task.");
        }

        AddActivity(task, ActivityAction.Deleted, "Task deleted");
        _db.Tasks.Remove(task); // converted to a soft delete by AppDbContext
        await SaveTaskChangesAsync(cancellationToken);

        _logger.TaskDeleted(task.Id, _currentUser.UserId);
        await _notifier.TaskChangedAsync(task.Id, TaskChangeKind.Deleted, [task.CreatedByUserId, task.AssignedToUserId]);
    }

    private Task NotifyUpdatedAsync(TaskItem task) =>
        _notifier.TaskChangedAsync(task.Id, TaskChangeKind.Updated, [task.CreatedByUserId, task.AssignedToUserId]);

    public async Task<IReadOnlyList<ActivityDto>> GetActivityAsync(int taskId, CancellationToken cancellationToken = default)
    {
        if (!await VisibleTasks().AnyAsync(t => t.Id == taskId, cancellationToken))
        {
            throw TaskNotFound(taskId);
        }

        // The visibility check is repeated inside the same query, so access that ends between the
        // check above and this read cannot return the history.
        var visibleTasks = VisibleTasks();
        return await _db.ActivityLogs
            .AsNoTracking()
            .Where(a => a.TaskItemId == taskId && visibleTasks.Any(t => t.Id == a.TaskItemId))
            .OrderByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .Select(a => new ActivityDto(
                a.Id,
                a.Action.ToString(),
                a.Details,
                a.User == null ? null : new UserSummaryDto(a.User.Id, a.User.FullName, a.User.Email),
                a.CreatedAt))
            .ToListAsync(cancellationToken);
    }

    /// <summary>
    /// Saves a change to an existing task. <c>Revision</c> is a concurrency token, so if another request
    /// changed or deleted the task after this one read it and checked its permissions, nothing is written.
    /// </summary>
    private async Task SaveTaskChangesAsync(CancellationToken cancellationToken)
    {
        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException(TaskChangedMessage);
        }
    }

    // ---------- authorization ----------

    /// <summary>Tasks the current user is allowed to see. Every read and write starts here.</summary>
    private IQueryable<TaskItem> VisibleTasks()
    {
        var tasks = _db.Tasks.AsNoTracking();
        if (_currentUser.IsAdmin)
        {
            return tasks;
        }

        var userId = _currentUser.UserId;
        return tasks.Where(t => t.CreatedByUserId == userId || t.AssignedToUserId == userId);
    }

    private async Task<TaskItem> FindVisibleTaskAsync(int taskId, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId;
        var isAdmin = _currentUser.IsAdmin;

        return await _db.Tasks
            .Where(t => t.Id == taskId && (isAdmin || t.CreatedByUserId == userId || t.AssignedToUserId == userId))
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw TaskNotFound(taskId);
    }

    private bool CanEdit(TaskItem task) => _currentUser.IsAdmin || task.CreatedByUserId == _currentUser.UserId;

    private bool CanDelete(TaskItem task) => CanEdit(task);

    private bool CanChangeStatus(TaskItem task) => CanEdit(task) || task.AssignedToUserId == _currentUser.UserId;

    /// <summary>
    /// Checks the caller may assign the task to <c>assigneeId</c> and returns that user's name for the
    /// activity log, or null when the task is being unassigned.
    /// </summary>
    private async Task<string?> EnsureCanAssignAsync(int? assigneeId, int? currentAssigneeId, CancellationToken cancellationToken)
    {
        if (assigneeId is null)
        {
            return null;
        }

        if (!_currentUser.IsAdmin && assigneeId != _currentUser.UserId && assigneeId != currentAssigneeId)
        {
            throw new ForbiddenException("Only an admin can assign tasks to other users.");
        }

        return await _db.Users
            .Where(u => u.Id == assigneeId)
            .Select(u => u.FullName)
            .SingleOrDefaultAsync(cancellationToken)
            ?? throw new BadRequestException($"User {assigneeId} does not exist.");
    }

    /// <summary>
    /// The category's name for the activity log. A category deleted since it was set is still named,
    /// so the history stays readable.
    /// </summary>
    private async Task<string> CategoryNameAsync(int? categoryId, CancellationToken cancellationToken)
    {
        if (categoryId is null)
        {
            return "none";
        }

        return await _db.Categories
            .IgnoreQueryFilters()
            .Where(c => c.Id == categoryId)
            .Select(c => c.Name)
            .SingleOrDefaultAsync(cancellationToken)
            ?? "none";
    }

    // ---------- helpers ----------

    /// <summary>Changes the status and records it. Returns the old status, or null if nothing changed.</summary>
    private TaskItemStatus? ApplyStatus(TaskItem task, TaskItemStatus newStatus)
    {
        if (task.Status == newStatus)
        {
            return null;
        }

        var oldStatus = task.Status;
        AddActivity(task, ActivityAction.StatusChanged, $"Status: {Display.Status(oldStatus)} → {Display.Status(newStatus)}");

        task.Status = newStatus;
        task.CompletedAt = newStatus == TaskItemStatus.Completed ? UtcNow : null;
        return oldStatus;
    }

    /// <summary>Logged only after the save succeeded, so a rejected write leaves no success event.</summary>
    private void LogStatusChange(TaskItem task, TaskItemStatus? oldStatus)
    {
        if (oldStatus is { } from)
        {
            _logger.TaskStatusChanged(task.Id, from, task.Status, _currentUser.UserId);
        }
    }

    private void AddActivity(TaskItem task, ActivityAction action, string details)
    {
        task.Activities.Add(new ActivityLog
        {
            Action = action,
            Details = details.Length > 1000 ? details[..1000] : details,
            UserId = _currentUser.UserId,
            CreatedAt = UtcNow,
        });
    }

    private void EnsureDueDateNotInPast(DateTime? dueDate)
    {
        if (dueDate is { } date && date.Date < TodayUtc)
        {
            throw new BadRequestException("Due date cannot be in the past.");
        }
    }

    private async Task EnsureCategoryExistsAsync(int? categoryId, CancellationToken cancellationToken)
    {
        if (categoryId is { } id && !await _db.Categories.AnyAsync(c => c.Id == id, cancellationToken))
        {
            throw new BadRequestException($"Category {id} does not exist.");
        }
    }

    private static string? NormalizeDescription(string? description) =>
        string.IsNullOrWhiteSpace(description) ? null : description.Trim();

    private static void Track<T>(
        List<string> changes,
        string field,
        T oldValue,
        T newValue,
        Action<T> apply,
        bool showValues = true,
        Func<T, string>? format = null)
    {
        if (EqualityComparer<T>.Default.Equals(oldValue, newValue))
        {
            return;
        }

        format ??= v => v?.ToString() ?? "none";
        changes.Add(showValues ? $"{field}: {format(oldValue)} → {format(newValue)}" : $"{field} changed");
        apply(newValue);
    }

    private static NotFoundException TaskNotFound(int taskId) => new($"Task {taskId} was not found.");

    private static IQueryable<TaskItem> ApplySorting(IQueryable<TaskItem> tasks, TaskSortField sortBy, SortDirection direction)
    {
        // Status and priority are stored as strings, so sort by their logical rank, not alphabetically.
        Expression<Func<TaskItem, int>> priorityRank = t =>
            t.Priority == TaskPriority.Critical ? 3 :
            t.Priority == TaskPriority.High ? 2 :
            t.Priority == TaskPriority.Medium ? 1 : 0;
        Expression<Func<TaskItem, int>> statusRank = t =>
            t.Status == TaskItemStatus.Completed ? 2 :
            t.Status == TaskItemStatus.InProgress ? 1 : 0;

        var ascending = direction == SortDirection.Asc;
        var sorted = sortBy switch
        {
            TaskSortField.DueDate => ascending
                // Tasks without a due date go last when sorting by "soonest due".
                ? tasks.OrderBy(t => t.DueDate == null).ThenBy(t => t.DueDate)
                : tasks.OrderByDescending(t => t.DueDate),
            TaskSortField.Priority => ascending ? tasks.OrderBy(priorityRank) : tasks.OrderByDescending(priorityRank),
            TaskSortField.Status => ascending ? tasks.OrderBy(statusRank) : tasks.OrderByDescending(statusRank),
            TaskSortField.Title => ascending ? tasks.OrderBy(t => t.Title) : tasks.OrderByDescending(t => t.Title),
            _ => ascending ? tasks.OrderBy(t => t.CreatedAt) : tasks.OrderByDescending(t => t.CreatedAt),
        };

        // Stable ordering so pagination never shows the same task twice.
        return sorted.ThenBy(t => t.Id);
    }

    /// <summary>Projection evaluated by the database: only the needed columns are read.</summary>
    private Expression<Func<TaskItem, TaskDto>> ToDto()
    {
        var userId = _currentUser.UserId;
        var isAdmin = _currentUser.IsAdmin;
        var today = TodayUtc;

        return t => new TaskDto(
            t.Id,
            t.Title,
            t.Description,
            t.Status.ToString(),
            t.Priority.ToString(),
            t.DueDate,
            t.DueDate != null && t.DueDate < today && t.Status != TaskItemStatus.Completed,
            t.Category == null ? null : new CategorySummaryDto(t.Category.Id, t.Category.Name),
            t.AssignedToUser == null ? null : new UserSummaryDto(t.AssignedToUser.Id, t.AssignedToUser.FullName, t.AssignedToUser.Email),
            t.CreatedByUser == null ? null : new UserSummaryDto(t.CreatedByUser.Id, t.CreatedByUser.FullName, t.CreatedByUser.Email),
            t.CreatedAt,
            t.UpdatedAt,
            t.CompletedAt,
            new TaskPermissionsDto(
                isAdmin || t.CreatedByUserId == userId,
                isAdmin || t.CreatedByUserId == userId || t.AssignedToUserId == userId,
                isAdmin || t.CreatedByUserId == userId))
        {
            Revision = t.Revision,
        };
    }
}
