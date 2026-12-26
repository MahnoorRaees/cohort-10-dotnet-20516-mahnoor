using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using TaskManagement.Api.Data;
using TaskManagement.Api.DTOs.Tasks;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Exceptions;
using TaskManagement.Api.Realtime;
using TaskManagement.Api.Services;
using TaskManagement.Tests.TestHelpers;
using static TaskManagement.Tests.TestHelpers.TaskTestData;

namespace TaskManagement.Tests.Services;

public sealed class TaskServiceTests : IDisposable
{
    private readonly AppDbContext _db = TestDbContextFactory.Create();
    private readonly FakeCurrentUser _currentUser = new(AliceId);
    private readonly FakeTimeProvider _time = new(Now);
    private readonly RecordingTaskNotifier _notifier = new();
    private readonly TaskService _service;

    public TaskServiceTests()
    {
        SeedUsersAndCategory(_db);
        _service = new TaskService(_db, _currentUser, _time, NullLogger<TaskService>.Instance, _notifier);
    }

    public void Dispose() => _db.Dispose();

    private void ActAs(int userId) => _currentUser.UserId = userId;

    private void ActAsAdmin()
    {
        _currentUser.UserId = AdminId;
        _currentUser.IsAdmin = true;
    }

    // ---------- constructor ----------

    [Fact]
    public void Constructor_NullDependency_Throws()
    {
        var logger = NullLogger<TaskService>.Instance;
        Assert.Throws<ArgumentNullException>(() => new TaskService(null!, _currentUser, _time, logger, _notifier));
        Assert.Throws<ArgumentNullException>(() => new TaskService(_db, null!, _time, logger, _notifier));
        Assert.Throws<ArgumentNullException>(() => new TaskService(_db, _currentUser, null!, logger, _notifier));
        Assert.Throws<ArgumentNullException>(() => new TaskService(_db, _currentUser, _time, null!, _notifier));
        Assert.Throws<ArgumentNullException>(() => new TaskService(_db, _currentUser, _time, logger, null!));
    }

    // ---------- live updates ----------

    [Fact]
    public async Task Create_NotifiesCreatorAndAssignee()
    {
        var created = await _service.CreateTaskAsync(new CreateTaskRequest { Title = "Mine" });

        Assert.Equal([$"{created.Id} Created {AliceId}"], Describe(_notifier));
    }

    [Fact]
    public async Task Reassign_AlsoNotifiesThePreviousAssignee()
    {
        var task = AddTask(_db, "Moving", AliceId, assignedTo: BobId);
        ActAsAdmin();

        await _service.UpdateTaskAsync(task.Id, new UpdateTaskRequest
        {
            Title = "Moving",
            Status = TaskItemStatus.Pending,
            Priority = TaskPriority.Medium,
            AssignedToUserId = AdminId,
        });

        var (taskId, kind, users) = Assert.Single(_notifier.Sent);
        Assert.Equal(task.Id, taskId);
        Assert.Equal(TaskChangeKind.Updated, kind);
        Assert.Equal([AdminId, AliceId, BobId], users); // new assignee, creator, and Bob who loses it
    }

    [Fact]
    public async Task StatusChange_And_Delete_NotifyCreatorAndAssignee()
    {
        var task = AddTask(_db, "Shared", AliceId, assignedTo: BobId);

        await _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.InProgress });
        await _service.DeleteTaskAsync(task.Id);

        Assert.Equal([$"{task.Id} Updated {AliceId},{BobId}", $"{task.Id} Deleted {AliceId},{BobId}"], Describe(_notifier));
    }

    private static List<string> Describe(RecordingTaskNotifier notifier) =>
        [.. notifier.Sent.Select(n => $"{n.TaskId} {n.Kind} {string.Join(',', n.UserIds)}")];

    [Fact]
    public async Task RejectedChange_NotifiesNobody()
    {
        var task = AddTask(_db, "Bob's", BobId);

        await Assert.ThrowsAsync<NotFoundException>(() => _service.DeleteTaskAsync(task.Id));

        Assert.Empty(_notifier.Sent);
    }

    // ---------- visibility ----------

    [Fact]
    public async Task GetTasks_RegularUser_SeesOnlyTasksTheyCreatedOrAreAssigned()
    {
        AddTask(_db, "Alice own", AliceId);
        AddTask(_db, "Assigned to Alice", BobId, assignedTo: AliceId);
        AddTask(_db, "Bob private", BobId);

        var result = await _service.GetTasksAsync(new TaskQuery());

        Assert.Equal(2, result.TotalCount);
        Assert.DoesNotContain(result.Items, t => t.Title == "Bob private");
    }

    [Fact]
    public async Task GetTasks_Admin_SeesEveryTask()
    {
        AddTask(_db, "Alice own", AliceId);
        AddTask(_db, "Bob private", BobId);
        ActAsAdmin();

        var result = await _service.GetTasksAsync(new TaskQuery());

        Assert.Equal(2, result.TotalCount);
    }

    [Fact]
    public async Task GetTask_OfAnotherUser_ReturnsNotFoundInsteadOfForbidden()
    {
        var bobTask = AddTask(_db, "Bob private", BobId);

        await Assert.ThrowsAsync<NotFoundException>(() => _service.GetTaskAsync(bobTask.Id));
    }

    [Fact]
    public async Task GetTask_SoftDeletedTask_IsNotFound()
    {
        var task = AddTask(_db, "Old", AliceId);
        await _service.DeleteTaskAsync(task.Id);

        await Assert.ThrowsAsync<NotFoundException>(() => _service.GetTaskAsync(task.Id));
    }

    // ---------- create ----------

    [Fact]
    public async Task Create_RegularUserWithoutAssignee_AssignsToThemselves_AndLogsActivity()
    {
        var created = await _service.CreateTaskAsync(new CreateTaskRequest
        {
            Title = "  Write report  ",
            Description = "   ",
            Priority = TaskPriority.High,
            DueDate = Today.AddDays(2).AddHours(15),
            CategoryId = WorkCategoryId,
        });

        Assert.Equal("Write report", created.Title);
        Assert.Null(created.Description);
        Assert.Equal("Pending", created.Status);
        Assert.Equal("High", created.Priority);
        Assert.Equal(Today.AddDays(2), created.DueDate); // time part dropped
        Assert.Equal(AliceId, created.AssignedTo?.Id);
        Assert.Equal(AliceId, created.CreatedBy?.Id);
        Assert.Equal("Work", created.Category?.Name);
        Assert.Equal(new TaskPermissionsDto(true, true, true), created.Permissions);

        var activity = await _service.GetActivityAsync(created.Id);
        Assert.Contains(activity, a => a.Action == nameof(ActivityAction.Created));
        Assert.Contains(activity, a => a.Action == nameof(ActivityAction.Assigned));
    }

    [Fact]
    public async Task Create_Admin_CanAssignToAnotherUser()
    {
        ActAsAdmin();

        var created = await _service.CreateTaskAsync(new CreateTaskRequest { Title = "For Bob", AssignedToUserId = BobId });

        Assert.Equal(BobId, created.AssignedTo?.Id);
    }

    [Fact]
    public async Task Create_AdminWithoutAssignee_LeavesTaskUnassigned()
    {
        ActAsAdmin();

        var created = await _service.CreateTaskAsync(new CreateTaskRequest { Title = "Backlog item" });

        Assert.Null(created.AssignedTo);
    }

    [Fact]
    public async Task Create_RegularUserAssigningSomeoneElse_IsForbidden()
    {
        await Assert.ThrowsAsync<ForbiddenException>(() =>
            _service.CreateTaskAsync(new CreateTaskRequest { Title = "For Bob", AssignedToUserId = BobId }));
    }

    [Fact]
    public async Task Create_AssigneeThatDoesNotExist_IsBadRequest()
    {
        ActAsAdmin();

        await Assert.ThrowsAsync<BadRequestException>(() =>
            _service.CreateTaskAsync(new CreateTaskRequest { Title = "Ghost", AssignedToUserId = 999 }));
    }

    [Fact]
    public async Task Create_DueDateInThePast_IsBadRequest()
    {
        await Assert.ThrowsAsync<BadRequestException>(() =>
            _service.CreateTaskAsync(new CreateTaskRequest { Title = "Late", DueDate = Today.AddDays(-1) }));
    }

    [Fact]
    public async Task Create_DueToday_IsAllowed()
    {
        var created = await _service.CreateTaskAsync(new CreateTaskRequest { Title = "Today", DueDate = Today });

        Assert.Equal(Today, created.DueDate);
        Assert.False(created.IsOverdue);
    }

    [Fact]
    public async Task Create_UnknownCategory_IsBadRequest()
    {
        await Assert.ThrowsAsync<BadRequestException>(() =>
            _service.CreateTaskAsync(new CreateTaskRequest { Title = "No cat", CategoryId = 999 }));
    }

    [Fact]
    public async Task Create_NullRequest_Throws()
    {
        await Assert.ThrowsAsync<ArgumentNullException>(() => _service.CreateTaskAsync(null!));
    }

    // ---------- update ----------

    private static UpdateTaskRequest UpdateFrom(TaskItem task) => new()
    {
        Title = task.Title,
        Description = task.Description,
        Status = task.Status,
        Priority = task.Priority,
        DueDate = task.DueDate,
        CategoryId = task.CategoryId,
        AssignedToUserId = task.AssignedToUserId,
    };

    [Fact]
    public async Task Update_ByCreator_ChangesFields_AndRecordsWhatChanged()
    {
        var task = AddTask(_db, "Draft", AliceId, assignedTo: AliceId);

        var updated = await _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with
        {
            Title = "Final",
            Priority = TaskPriority.Critical,
            CategoryId = WorkCategoryId,
        });

        Assert.Equal("Final", updated.Title);
        Assert.Equal("Critical", updated.Priority);
        Assert.Equal(WorkCategoryId, updated.Category?.Id);

        var activity = await _service.GetActivityAsync(task.Id);
        var entry = Assert.Single(activity, a => a.Action == nameof(ActivityAction.Updated));
        Assert.Contains("Title: Draft → Final", entry.Details, StringComparison.Ordinal);
        Assert.Contains("Priority: Medium → Critical", entry.Details, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Update_WithNoChanges_AddsNoActivity()
    {
        var task = AddTask(_db, "Same", AliceId);

        await _service.UpdateTaskAsync(task.Id, UpdateFrom(task));

        Assert.Empty(await _service.GetActivityAsync(task.Id));
    }

    [Fact]
    public async Task Update_ByAssigneeWhoIsNotCreator_IsForbidden()
    {
        var task = AddTask(_db, "Bob's task", BobId, assignedTo: AliceId);

        await Assert.ThrowsAsync<ForbiddenException>(() =>
            _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { Title = "Hijacked" }));
    }

    [Fact]
    public async Task Update_TaskOfAnotherUser_IsNotFound()
    {
        var task = AddTask(_db, "Bob private", BobId);

        await Assert.ThrowsAsync<NotFoundException>(() => _service.UpdateTaskAsync(task.Id, UpdateFrom(task)));
    }

    [Fact]
    public async Task Update_KeepingAnExistingPastDueDate_IsAllowed()
    {
        var task = AddTask(_db, "Overdue", AliceId, dueDate: Today.AddDays(-3));

        var updated = await _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { Title = "Overdue, renamed" });

        Assert.True(updated.IsOverdue);
    }

    [Fact]
    public async Task Update_MovingDueDateIntoThePast_IsBadRequest()
    {
        var task = AddTask(_db, "Task", AliceId);

        await Assert.ThrowsAsync<BadRequestException>(() =>
            _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { DueDate = Today.AddDays(-1) }));
    }

    [Fact]
    public async Task Update_RegularUserReassigningToSomeoneElse_IsForbidden()
    {
        var task = AddTask(_db, "Mine", AliceId, assignedTo: AliceId);

        await Assert.ThrowsAsync<ForbiddenException>(() =>
            _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { AssignedToUserId = BobId }));
    }

    [Fact]
    public async Task Update_Admin_CanReassign_AndUnassign()
    {
        var task = AddTask(_db, "Alice's", AliceId, assignedTo: AliceId);
        ActAsAdmin();

        var reassigned = await _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { AssignedToUserId = BobId });
        Assert.Equal(BobId, reassigned.AssignedTo?.Id);

        var unassigned = await _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { AssignedToUserId = null });
        Assert.Null(unassigned.AssignedTo);

        var activity = await _service.GetActivityAsync(task.Id);
        Assert.Contains(activity, a => a.Details == "Unassigned");
    }

    [Fact]
    public async Task Activity_NamesTheAssignee_NotTheirId()
    {
        ActAsAdmin();
        var created = await _service.CreateTaskAsync(new CreateTaskRequest { Title = "Shared work", AssignedToUserId = BobId });
        var task = await _db.Tasks.AsNoTracking().SingleAsync(t => t.Id == created.Id);

        await _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { AssignedToUserId = AliceId });

        var details = (await _service.GetActivityAsync(task.Id)).Select(a => a.Details).ToList();
        Assert.Contains("Assigned to Bob", details);
        Assert.Contains("Assigned to Alice", details);
        Assert.DoesNotContain(details, d => d.Contains('#', StringComparison.Ordinal));
    }

    [Fact]
    public async Task Activity_NamesCategories_EvenOneDeletedSinceItWasSet()
    {
        var task = AddTask(_db, "Filed", AliceId, categoryId: WorkCategoryId);
        var home = new Category { Name = "Home" };
        _db.Categories.Add(home);
        _db.Categories.Remove(await _db.Categories.SingleAsync(c => c.Id == WorkCategoryId)); // soft delete
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        await _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { CategoryId = home.Id });
        await _service.UpdateTaskAsync(task.Id, UpdateFrom(task) with { CategoryId = null });

        var details = (await _service.GetActivityAsync(task.Id)).Select(a => a.Details).ToList();
        Assert.Contains("Category: Work → Home", details);
        Assert.Contains("Category: Home → none", details);
    }

    [Fact]
    public async Task Activity_WritesStatusesAsPeopleReadThem()
    {
        var task = AddTask(_db, "Started", AliceId);

        await _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.InProgress });

        var activity = await _service.GetActivityAsync(task.Id);
        Assert.Contains(activity, a => a.Details == "Status: Pending → In progress");
    }

    // ---------- status ----------

    [Fact]
    public async Task UpdateStatus_ByAssignee_IsAllowed_AndSetsCompletedAt()
    {
        var task = AddTask(_db, "Bob's task", BobId, assignedTo: AliceId);

        var done = await _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.Completed });

        Assert.Equal("Completed", done.Status);
        Assert.Equal(Now.UtcDateTime, done.CompletedAt);
        Assert.False(done.Permissions.CanEdit);
        Assert.True(done.Permissions.CanChangeStatus);

        var activity = await _service.GetActivityAsync(task.Id);
        Assert.Contains(activity, a => a.Details == "Status: Pending → Completed");
    }

    [Fact]
    public async Task UpdateStatus_WhenTaskIsReassignedMeanwhile_IsConflict_AndWritesNothing()
    {
        var databaseName = Guid.NewGuid().ToString();
        await using var db = TestDbContextFactory.Create(databaseName);
        SeedUsersAndCategory(db);
        var task = AddTask(db, "Shared", BobId, assignedTo: AliceId);

        // Alice (the assignee) passes the permission check; before her save, Bob reassigns the task.
        var time = new InterleavingTimeProvider(Now, () =>
        {
            using var other = TestDbContextFactory.Create(databaseName);
            other.Tasks.Single(t => t.Id == task.Id).AssignedToUserId = BobId;
            other.SaveChanges();
        });
        var service = new TaskService(db, new FakeCurrentUser(AliceId), time, NullLogger<TaskService>.Instance, new RecordingTaskNotifier());

        await Assert.ThrowsAsync<ConflictException>(() =>
            service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.Completed }));

        await using var check = TestDbContextFactory.Create(databaseName);
        var stored = await check.Tasks.SingleAsync(t => t.Id == task.Id);
        Assert.Equal(TaskItemStatus.Pending, stored.Status);
        Assert.Null(stored.CompletedAt);
        // The activity row is rolled back with the same transaction on SQL Server. The in-memory
        // provider has no transactions, so that part is checked against a real database instead.
    }

    [Fact]
    public async Task UpdateStatus_WhenTaskIsDeletedMeanwhile_IsConflict_AndStaysDeleted()
    {
        var databaseName = Guid.NewGuid().ToString();
        await using var db = TestDbContextFactory.Create(databaseName);
        SeedUsersAndCategory(db);
        var task = AddTask(db, "To delete", BobId, assignedTo: AliceId);

        // Alice's status change is authorized, then Bob (the creator) deletes the task before her save.
        var time = new InterleavingTimeProvider(Now, () =>
        {
            using var other = TestDbContextFactory.Create(databaseName);
            other.Tasks.Remove(other.Tasks.Single(t => t.Id == task.Id));
            other.SaveChanges();
        });
        var service = new TaskService(db, new FakeCurrentUser(AliceId), time, NullLogger<TaskService>.Instance, new RecordingTaskNotifier());

        await Assert.ThrowsAsync<ConflictException>(() =>
            service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.Completed }));

        await using var check = TestDbContextFactory.Create(databaseName);
        var stored = await check.Tasks.IgnoreQueryFilters().SingleAsync(t => t.Id == task.Id);
        Assert.True(stored.IsDeleted);
        Assert.Equal(TaskItemStatus.Pending, stored.Status);
    }

    [Fact]
    public async Task UpdateTask_WhenTitleIsEditedMeanwhile_IsConflict_AndKeepsTheOtherEdit()
    {
        var databaseName = Guid.NewGuid().ToString();
        await using var db = TestDbContextFactory.Create(databaseName);
        SeedUsersAndCategory(db);
        var task = AddTask(db, "Original", AliceId);

        var time = new InterleavingTimeProvider(Now, () =>
        {
            using var other = TestDbContextFactory.Create(databaseName);
            other.Tasks.Single(t => t.Id == task.Id).Title = "Edited by admin";
            other.SaveChanges();
        });
        var service = new TaskService(db, new FakeCurrentUser(AliceId), time, NullLogger<TaskService>.Instance, new RecordingTaskNotifier());

        await Assert.ThrowsAsync<ConflictException>(() => service.UpdateTaskAsync(task.Id, new UpdateTaskRequest
        {
            Title = "Edited by Alice",
            Status = TaskItemStatus.Pending,
            Priority = TaskPriority.Medium,
            AssignedToUserId = AliceId,
        }));

        await using var check = TestDbContextFactory.Create(databaseName);
        Assert.Equal("Edited by admin", (await check.Tasks.SingleAsync(t => t.Id == task.Id)).Title);
    }

    [Fact]
    public async Task UpdateTask_WithAnOlderExpectedRevision_IsConflict_AndWritesNothing()
    {
        var task = AddTask(_db, "Original", AliceId);
        var opened = await _service.GetTaskAsync(task.Id);
        await _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.InProgress });

        var error = await Assert.ThrowsAsync<ConflictException>(() => _service.UpdateTaskAsync(task.Id, new UpdateTaskRequest
        {
            Title = "Edited from an old copy",
            Status = TaskItemStatus.Pending,
            Priority = TaskPriority.Medium,
            AssignedToUserId = AliceId,
            ExpectedRevision = opened.Revision,
        }));

        Assert.Contains("changed by someone else", error.Message);
        var stored = await _db.Tasks.AsNoTracking().SingleAsync(t => t.Id == task.Id);
        Assert.Equal("Original", stored.Title);
        Assert.Equal(TaskItemStatus.InProgress, stored.Status);
    }

    [Fact]
    public async Task UpdateTask_WithTheCurrentExpectedRevision_Saves_AndReturnsTheNextRevision()
    {
        var task = AddTask(_db, "Original", AliceId);
        var opened = await _service.GetTaskAsync(task.Id);

        var saved = await _service.UpdateTaskAsync(task.Id, new UpdateTaskRequest
        {
            Title = "Edited",
            Status = TaskItemStatus.Pending,
            Priority = TaskPriority.Medium,
            AssignedToUserId = AliceId,
            ExpectedRevision = opened.Revision,
        });

        Assert.Equal("Edited", saved.Title);
        Assert.Equal(opened.Revision + 1, saved.Revision);
    }

    [Fact]
    public async Task EveryChange_MovesTheRevisionForward()
    {
        var task = AddTask(_db, "Task", AliceId);

        await _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.InProgress });
        await _service.DeleteTaskAsync(task.Id);

        Assert.Equal(2, (await _db.Tasks.IgnoreQueryFilters().AsNoTracking().SingleAsync(t => t.Id == task.Id)).Revision);
    }

    /// <summary>Runs the given action once, the first time the service reads the clock.</summary>
    private sealed class InterleavingTimeProvider : TimeProvider
    {
        private readonly DateTimeOffset _now;
        private readonly Action _onFirstRead;
        private bool _done;

        public InterleavingTimeProvider(DateTimeOffset now, Action onFirstRead)
        {
            _now = now;
            _onFirstRead = onFirstRead ?? throw new ArgumentNullException(nameof(onFirstRead));
        }

        public override DateTimeOffset GetUtcNow()
        {
            if (!_done)
            {
                _done = true;
                _onFirstRead();
            }

            return _now;
        }
    }

    [Fact]
    public async Task UpdateStatus_ReopeningCompletedTask_ClearsCompletedAt()
    {
        var task = AddTask(_db, "Done", AliceId);
        var done = await _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.Completed });
        Assert.NotNull(done.CompletedAt); // precondition: completing the task set CompletedAt

        var reopened = await _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.InProgress });

        Assert.Null(reopened.CompletedAt);
    }

    [Fact]
    public async Task UpdateStatus_SameStatus_AddsNoActivity()
    {
        var task = AddTask(_db, "Task", AliceId);

        await _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest { Status = TaskItemStatus.Pending });

        Assert.Empty(await _service.GetActivityAsync(task.Id));
    }

    [Fact]
    public async Task UpdateStatus_MissingStatus_IsBadRequest()
    {
        var task = AddTask(_db, "Task", AliceId);

        await Assert.ThrowsAsync<BadRequestException>(() => _service.UpdateStatusAsync(task.Id, new UpdateTaskStatusRequest()));
    }

    // ---------- delete ----------

    [Fact]
    public async Task Delete_ByCreator_SoftDeletesTheTask()
    {
        var task = AddTask(_db, "Old", AliceId);

        await _service.DeleteTaskAsync(task.Id);

        var row = await _db.Tasks.IgnoreQueryFilters().AsNoTracking().SingleAsync(t => t.Id == task.Id);
        Assert.True(row.IsDeleted);
        Assert.True(await _db.ActivityLogs.IgnoreQueryFilters().AnyAsync(a => a.TaskItemId == task.Id && a.Action == ActivityAction.Deleted));
        Assert.False(await _db.ActivityLogs.AnyAsync(a => a.TaskItemId == task.Id)); // history hidden with the task
    }

    [Fact]
    public async Task Delete_ByAssigneeWhoIsNotCreator_IsForbidden()
    {
        var task = AddTask(_db, "Bob's task", BobId, assignedTo: AliceId);

        await Assert.ThrowsAsync<ForbiddenException>(() => _service.DeleteTaskAsync(task.Id));
    }

    [Fact]
    public async Task Delete_ByAdmin_IsAllowed()
    {
        var task = AddTask(_db, "Bob's task", BobId);
        ActAsAdmin();

        await _service.DeleteTaskAsync(task.Id);

        Assert.False(await _db.Tasks.AnyAsync(t => t.Id == task.Id));
    }

    [Fact]
    public async Task GetActivity_TaskOfAnotherUser_IsNotFound()
    {
        var task = AddTask(_db, "Bob private", BobId);

        await Assert.ThrowsAsync<NotFoundException>(() => _service.GetActivityAsync(task.Id));
    }

    // ---------- filters, sorting, paging ----------

    [Fact]
    public async Task GetTasks_FiltersCombine()
    {
        AddTask(_db, "Match", AliceId, status: TaskItemStatus.InProgress, priority: TaskPriority.High, categoryId: WorkCategoryId);
        AddTask(_db, "Wrong status", AliceId, status: TaskItemStatus.Pending, priority: TaskPriority.High, categoryId: WorkCategoryId);
        AddTask(_db, "Wrong priority", AliceId, status: TaskItemStatus.InProgress, priority: TaskPriority.Low, categoryId: WorkCategoryId);
        AddTask(_db, "No category", AliceId, status: TaskItemStatus.InProgress, priority: TaskPriority.High);

        var result = await _service.GetTasksAsync(new TaskQuery
        {
            Status = TaskItemStatus.InProgress,
            Priority = TaskPriority.High,
            CategoryId = WorkCategoryId,
        });

        Assert.Equal("Match", Assert.Single(result.Items).Title);
    }

    [Fact]
    public async Task GetTasks_Search_MatchesTitleAndDescription()
    {
        AddTask(_db, "Prepare invoice", AliceId);
        var withDescription = AddTask(_db, "Call client", AliceId);
        AddTask(_db, "Unrelated", AliceId);
        var stored = await _db.Tasks.SingleAsync(t => t.Id == withDescription.Id);
        stored.Description = "Discuss the invoice";
        await _db.SaveChangesAsync();

        var result = await _service.GetTasksAsync(new TaskQuery { Search = " invoice " });

        Assert.Equal(2, result.TotalCount);
    }

    [Fact]
    public async Task GetTasks_OverdueFilter_ExcludesCompletedAndFutureTasks()
    {
        AddTask(_db, "Overdue", AliceId, dueDate: Today.AddDays(-1));
        AddTask(_db, "Overdue but done", AliceId, status: TaskItemStatus.Completed, dueDate: Today.AddDays(-1));
        AddTask(_db, "Future", AliceId, dueDate: Today.AddDays(1));

        var result = await _service.GetTasksAsync(new TaskQuery { Overdue = true });

        var task = Assert.Single(result.Items);
        Assert.Equal("Overdue", task.Title);
        Assert.True(task.IsOverdue);
    }

    [Fact]
    public async Task GetTasks_DueDateRange_IsInclusive()
    {
        AddTask(_db, "Before", AliceId, dueDate: Today);
        AddTask(_db, "Start", AliceId, dueDate: Today.AddDays(1));
        AddTask(_db, "End", AliceId, dueDate: Today.AddDays(3));
        AddTask(_db, "After", AliceId, dueDate: Today.AddDays(4));

        var result = await _service.GetTasksAsync(new TaskQuery { DueFrom = Today.AddDays(1), DueTo = Today.AddDays(3) });

        Assert.Equal(["Start", "End"], result.Items.Select(t => t.Title).Order().Reverse());
    }

    [Fact]
    public async Task GetTasks_DueDateBoundsWithTime_CompareWholeDays()
    {
        AddTask(_db, "Due tomorrow", AliceId, dueDate: Today.AddDays(1));

        // A time part on either bound must not exclude a task that is due on that day.
        var result = await _service.GetTasksAsync(new TaskQuery
        {
            DueFrom = Today.AddDays(1).AddHours(15),
            DueTo = Today.AddDays(1).AddHours(9),
        });

        Assert.Equal("Due tomorrow", Assert.Single(result.Items).Title);
    }

    [Fact]
    public async Task GetTasks_DueFromAfterDueTo_IsBadRequest()
    {
        await Assert.ThrowsAsync<BadRequestException>(() =>
            _service.GetTasksAsync(new TaskQuery { DueFrom = Today.AddDays(2), DueTo = Today }));
    }

    [Fact]
    public async Task GetTasks_AssigneeFilter_OnlyAppliesForAdmin()
    {
        AddTask(_db, "Alice own", AliceId, assignedTo: AliceId);
        AddTask(_db, "Alice for Bob", AliceId, assignedTo: BobId);

        var asUser = await _service.GetTasksAsync(new TaskQuery { AssignedToUserId = BobId });
        Assert.Equal(2, asUser.TotalCount); // ignored for regular users

        ActAsAdmin();
        var asAdmin = await _service.GetTasksAsync(new TaskQuery { AssignedToUserId = BobId });
        Assert.Equal("Alice for Bob", Assert.Single(asAdmin.Items).Title);
    }

    [Fact]
    public async Task GetTasks_SortByPriority_UsesLogicalOrderNotAlphabetical()
    {
        AddTask(_db, "Low", AliceId, priority: TaskPriority.Low);
        AddTask(_db, "Critical", AliceId, priority: TaskPriority.Critical);
        AddTask(_db, "Medium", AliceId, priority: TaskPriority.Medium);
        AddTask(_db, "High", AliceId, priority: TaskPriority.High);

        var result = await _service.GetTasksAsync(new TaskQuery { SortBy = TaskSortField.Priority, SortDirection = SortDirection.Desc });

        Assert.Equal(["Critical", "High", "Medium", "Low"], result.Items.Select(t => t.Title));
    }

    [Fact]
    public async Task GetTasks_SortByStatusAscending_PendingFirst()
    {
        AddTask(_db, "Done", AliceId, status: TaskItemStatus.Completed);
        AddTask(_db, "Todo", AliceId, status: TaskItemStatus.Pending);
        AddTask(_db, "Doing", AliceId, status: TaskItemStatus.InProgress);

        var result = await _service.GetTasksAsync(new TaskQuery { SortBy = TaskSortField.Status, SortDirection = SortDirection.Asc });

        Assert.Equal(["Todo", "Doing", "Done"], result.Items.Select(t => t.Title));
    }

    [Fact]
    public async Task GetTasks_SortByDueDateAscending_PutsTasksWithoutDueDateLast()
    {
        AddTask(_db, "No date", AliceId);
        AddTask(_db, "Later", AliceId, dueDate: Today.AddDays(5));
        AddTask(_db, "Sooner", AliceId, dueDate: Today.AddDays(1));

        var result = await _service.GetTasksAsync(new TaskQuery { SortBy = TaskSortField.DueDate, SortDirection = SortDirection.Asc });

        Assert.Equal(["Sooner", "Later", "No date"], result.Items.Select(t => t.Title));
    }

    [Fact]
    public async Task GetTasks_SortByTitle_BothDirections()
    {
        AddTask(_db, "B", AliceId);
        AddTask(_db, "A", AliceId);
        AddTask(_db, "C", AliceId);

        var asc = await _service.GetTasksAsync(new TaskQuery { SortBy = TaskSortField.Title, SortDirection = SortDirection.Asc });
        var desc = await _service.GetTasksAsync(new TaskQuery { SortBy = TaskSortField.Title, SortDirection = SortDirection.Desc });

        Assert.Equal(["A", "B", "C"], asc.Items.Select(t => t.Title));
        Assert.Equal(["C", "B", "A"], desc.Items.Select(t => t.Title));
    }

    [Fact]
    public async Task GetTasks_Paging_ReturnsRequestedPageAndTotals()
    {
        for (var i = 1; i <= 5; i++)
        {
            AddTask(_db, $"Task {i}", AliceId);
        }

        var page = await _service.GetTasksAsync(new TaskQuery
        {
            SortBy = TaskSortField.Title,
            SortDirection = SortDirection.Asc,
            Page = 2,
            PageSize = 2,
        });

        Assert.Equal(["Task 3", "Task 4"], page.Items.Select(t => t.Title));
        Assert.Equal(5, page.TotalCount);
        Assert.Equal(3, page.TotalPages);
        Assert.True(page.HasNextPage);
        Assert.True(page.HasPreviousPage);
    }

    // ---------- export ----------

    [Fact]
    public async Task Export_UsesVisibilityFiltersAndSort_AndIgnoresPaging()
    {
        AddTask(_db, "Alice low", AliceId, priority: TaskPriority.Low);
        AddTask(_db, "Alice critical", AliceId, priority: TaskPriority.Critical);
        AddTask(_db, "Alice done", AliceId, status: TaskItemStatus.Completed);
        AddTask(_db, "Bob's", BobId, priority: TaskPriority.Critical);

        var export = await _service.ExportTasksAsync(new TaskQuery
        {
            Status = TaskItemStatus.Pending,
            SortBy = TaskSortField.Priority,
            SortDirection = SortDirection.Desc,
            Page = 5,
            PageSize = 1,
        });

        Assert.False(export.Truncated);
        Assert.Equal(["Alice critical", "Alice low"], export.Tasks.Select(t => t.Title));
    }

    [Fact]
    public async Task Export_StopsAtTheLimit_AndSaysSo()
    {
        _db.Tasks.AddRange(Enumerable.Range(1, TaskService.MaxExportRows + 1)
            .Select(i => new TaskItem { Title = $"Task {i}", CreatedByUserId = AliceId }));
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();

        var export = await _service.ExportTasksAsync(new TaskQuery());

        Assert.True(export.Truncated);
        Assert.Equal(TaskService.MaxExportRows, export.Tasks.Count);
    }

    [Fact]
    public async Task Export_NullQuery_Throws()
    {
        await Assert.ThrowsAsync<ArgumentNullException>(() => _service.ExportTasksAsync(null!));
    }
}
