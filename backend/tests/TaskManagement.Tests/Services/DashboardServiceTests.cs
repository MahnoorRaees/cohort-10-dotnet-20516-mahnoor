using Microsoft.Extensions.Time.Testing;
using TaskManagement.Api.Data;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Exceptions;
using TaskManagement.Api.Services;
using TaskManagement.Tests.TestHelpers;
using static TaskManagement.Tests.TestHelpers.TaskTestData;

namespace TaskManagement.Tests.Services;

public sealed class DashboardServiceTests : IDisposable
{
    private readonly AppDbContext _db = TestDbContextFactory.Create();
    private readonly FakeCurrentUser _currentUser = new(AliceId);
    private readonly DashboardService _service;

    public DashboardServiceTests()
    {
        SeedUsersAndCategory(_db);
        _service = new DashboardService(_db, _currentUser, new FakeTimeProvider(Now));
    }

    public void Dispose() => _db.Dispose();

    [Fact]
    public void Constructor_NullDependency_Throws()
    {
        var time = new FakeTimeProvider(Now);
        Assert.Throws<ArgumentNullException>(() => new DashboardService(null!, _currentUser, time));
        Assert.Throws<ArgumentNullException>(() => new DashboardService(_db, null!, time));
        Assert.Throws<ArgumentNullException>(() => new DashboardService(_db, _currentUser, null!));
    }

    [Fact]
    public async Task GetStats_NoTasks_ReturnsZerosWithEveryPriority()
    {
        var stats = await _service.GetStatsAsync();

        Assert.Equal(0, stats.Total);
        Assert.Equal(0, stats.CompletionRate);
        Assert.Equal(["Low", "Medium", "High", "Critical"], stats.ByPriority.Keys);
        Assert.All(stats.ByPriority.Values, count => Assert.Equal(0, count));
        Assert.Empty(stats.ByCategory);
    }

    [Fact]
    public async Task GetStats_RegularUser_CountsOnlyTheirTasks()
    {
        AddTask(_db, "Mine", AliceId, status: TaskItemStatus.Completed, priority: TaskPriority.High, categoryId: WorkCategoryId);
        AddTask(_db, "Assigned to me", BobId, assignedTo: AliceId, status: TaskItemStatus.InProgress);
        AddTask(_db, "Overdue", AliceId, dueDate: Today.AddDays(-2));
        AddTask(_db, "Due today", AliceId, dueDate: Today);
        AddTask(_db, "Due in 3 days", AliceId, dueDate: Today.AddDays(3));
        AddTask(_db, "Due in 10 days", AliceId, dueDate: Today.AddDays(10));
        AddTask(_db, "Done but past due", AliceId, status: TaskItemStatus.Completed, dueDate: Today.AddDays(-1));
        AddTask(_db, "Bob only", BobId, status: TaskItemStatus.Completed);

        var stats = await _service.GetStatsAsync();

        Assert.Equal("Mine", stats.Scope);
        Assert.Equal(7, stats.Total);
        Assert.Equal(4, stats.Pending);
        Assert.Equal(1, stats.InProgress);
        Assert.Equal(2, stats.Completed);
        Assert.Equal(1, stats.Overdue); // completed tasks are never overdue
        Assert.Equal(1, stats.DueToday);
        Assert.Equal(2, stats.DueThisWeek); // today and +3 days
        Assert.Equal(28.6, stats.CompletionRate);
        Assert.Equal(1, stats.ByPriority["High"]);
        Assert.Equal(6, stats.ByPriority["Medium"]);
        Assert.Contains(stats.ByCategory, c => c.CategoryId == WorkCategoryId && c.Name == "Work" && c.Count == 1);
        Assert.Contains(stats.ByCategory, c => c.CategoryId == null && c.Name == "Uncategorized" && c.Count == 6);
    }

    [Fact]
    public async Task GetStats_Admin_CountsEveryTask()
    {
        AddTask(_db, "Alice", AliceId);
        AddTask(_db, "Bob", BobId, status: TaskItemStatus.Completed);
        _currentUser.UserId = AdminId;
        _currentUser.IsAdmin = true;

        var stats = await _service.GetStatsAsync();

        Assert.Equal("All", stats.Scope);
        Assert.Equal(2, stats.Total);
        Assert.Equal(50, stats.CompletionRate);
    }

    [Fact]
    public async Task GetStats_TasksOfSoftDeletedCategory_CountAsUncategorized()
    {
        AddTask(_db, "In Work", AliceId, categoryId: WorkCategoryId);
        AddTask(_db, "No category", AliceId);
        var work = _db.Categories.Single(c => c.Id == WorkCategoryId);
        _db.Categories.Remove(work);
        await _db.SaveChangesAsync();

        var stats = await _service.GetStatsAsync();

        var only = Assert.Single(stats.ByCategory);
        Assert.Equal("Uncategorized", only.Name);
        Assert.Equal(2, only.Count);
    }

    // ---------- Admin overview ----------

    private void ActAsAdmin()
    {
        _currentUser.UserId = AdminId;
        _currentUser.IsAdmin = true;
    }

    private void SetCompletedAt(int taskId, DateTime completedAt)
    {
        var task = _db.Tasks.Single(t => t.Id == taskId);
        task.CompletedAt = completedAt;
        _db.SaveChanges();
        _db.ChangeTracker.Clear();
    }

    private void AddActivity(int taskId, int? userId, ActivityAction action, string details, DateTime at)
    {
        _db.ActivityLogs.Add(new ActivityLog { TaskItemId = taskId, UserId = userId, Action = action, Details = details, CreatedAt = at });
        _db.SaveChanges();
        _db.ChangeTracker.Clear();
    }

    [Fact]
    public async Task GetAdminOverview_RegularUser_IsForbidden()
    {
        await Assert.ThrowsAsync<ForbiddenException>(() => _service.GetAdminOverviewAsync());
    }

    [Fact]
    public async Task GetAdminOverview_EmptyTeam_ListsEveryoneAsFree()
    {
        ActAsAdmin();

        var overview = await _service.GetAdminOverviewAsync();

        Assert.Equal(3, overview.Users.Total);
        Assert.Equal(1, overview.Users.Admins);
        Assert.Equal(2, overview.Users.Users);
        Assert.Equal(0, overview.UnassignedOpen);
        Assert.Equal(["Admin", "Alice", "Bob"], overview.Workload.Select(w => w.FullName));
        Assert.All(overview.Workload, w => Assert.Equal(0, w.Open));
        Assert.Empty(overview.RecentActivity);
    }

    [Fact]
    public async Task GetAdminOverview_CountsWorkloadPerPerson_BusiestFirst()
    {
        AddTask(_db, "Bob 1", AdminId, assignedTo: BobId, status: TaskItemStatus.InProgress);
        AddTask(_db, "Bob 2", AdminId, assignedTo: BobId, dueDate: Today.AddDays(-1));
        AddTask(_db, "Alice open", AdminId, assignedTo: AliceId);
        var recent = AddTask(_db, "Alice done", AdminId, assignedTo: AliceId, status: TaskItemStatus.Completed);
        var old = AddTask(_db, "Alice done long ago", AdminId, assignedTo: AliceId, status: TaskItemStatus.Completed);
        AddTask(_db, "Nobody's", AdminId);
        AddTask(_db, "Nobody's but done", AdminId, status: TaskItemStatus.Completed);
        SetCompletedAt(recent.Id, Now.UtcDateTime.AddDays(-2));
        SetCompletedAt(old.Id, Now.UtcDateTime.AddDays(-30));
        ActAsAdmin();

        var overview = await _service.GetAdminOverviewAsync();

        Assert.Equal(1, overview.UnassignedOpen);
        Assert.Equal(["Bob", "Alice", "Admin"], overview.Workload.Select(w => w.FullName));
        var bob = overview.Workload[0];
        Assert.Equal((2, 1, 1, 0), (bob.Open, bob.InProgress, bob.Overdue, bob.CompletedLast7Days));
        var alice = overview.Workload[1];
        Assert.Equal((1, 0, 0, 1), (alice.Open, alice.InProgress, alice.Overdue, alice.CompletedLast7Days));
    }

    [Fact]
    public async Task GetAdminOverview_LeavesOutDeletedPeopleAndDeletedTasks()
    {
        var kept = AddTask(_db, "Kept", AdminId, assignedTo: AliceId);
        var removed = AddTask(_db, "Removed", AdminId, assignedTo: BobId);
        AddTask(_db, "Left behind", AdminId, assignedTo: BobId);
        AddTask(_db, "Done before leaving", AdminId, assignedTo: BobId, status: TaskItemStatus.Completed);
        AddActivity(kept.Id, AliceId, ActivityAction.Created, "Task created", Now.UtcDateTime.AddHours(-2));
        AddActivity(removed.Id, BobId, ActivityAction.Created, "Task created", Now.UtcDateTime.AddHours(-1));
        _db.Tasks.Remove(_db.Tasks.Single(t => t.Id == removed.Id));
        _db.Users.Remove(_db.Users.Single(u => u.Id == BobId));
        await _db.SaveChangesAsync();
        _db.ChangeTracker.Clear();
        ActAsAdmin();

        var overview = await _service.GetAdminOverviewAsync();

        Assert.Equal(2, overview.Users.Total);
        Assert.DoesNotContain(overview.Workload, w => w.UserId == BobId);
        Assert.Equal(1, overview.UnassignedOpen); // "Left behind" has no owner any more
        var entry = Assert.Single(overview.RecentActivity);
        Assert.Equal("Kept", entry.TaskTitle);
        Assert.Equal("Created", entry.Action);
        Assert.Equal("Alice", entry.User?.FullName);
    }

    [Fact]
    public async Task GetAdminOverview_ActivityIsNewestFirst_AndCapped()
    {
        var task = AddTask(_db, "Busy", AdminId);
        for (var i = 0; i < DashboardService.ActivitySize + 3; i++)
        {
            AddActivity(task.Id, AdminId, ActivityAction.Updated, $"Edit {i}", Now.UtcDateTime.AddMinutes(i));
        }

        ActAsAdmin();

        var overview = await _service.GetAdminOverviewAsync();

        Assert.Equal(DashboardService.ActivitySize, overview.RecentActivity.Count);
        Assert.Equal($"Edit {DashboardService.ActivitySize + 2}", overview.RecentActivity[0].Details);
    }

    [Fact]
    public async Task GetAdminOverview_CountsNewUsersOfTheLastSevenDays()
    {
        // The audit code stamps CreatedAt with the real clock; move the seeded users into the past.
        foreach (var user in _db.Users)
        {
            user.CreatedAt = Now.UtcDateTime.AddDays(-30);
        }

        _db.Users.Single(u => u.Id == BobId).CreatedAt = Now.UtcDateTime.AddDays(-1);
        await _db.SaveChangesAsync();
        ActAsAdmin();

        var overview = await _service.GetAdminOverviewAsync();

        Assert.Equal(1, overview.Users.NewLast7Days);
    }

    // ---------- personal overview ----------

    [Fact]
    public async Task GetMyOverview_NoTasks_ReturnsZeros()
    {
        var overview = await _service.GetMyOverviewAsync();

        Assert.Equal((0, 0, 0), (overview.AssignedToMeOpen, overview.CreatedByMeOpen, overview.CompletedLast7Days));
        Assert.Empty(overview.UpNext);
        Assert.Empty(overview.RecentActivity);
    }

    [Fact]
    public async Task GetMyOverview_CountsOnlyTheUsersOwnWork()
    {
        AddTask(_db, "Assigned to Alice by Bob", BobId, assignedTo: AliceId);
        AddTask(_db, "Alice's own", AliceId, assignedTo: AliceId, status: TaskItemStatus.InProgress);
        AddTask(_db, "Alice made it for Bob", AliceId, assignedTo: BobId);
        var done = AddTask(_db, "Alice finished", AliceId, assignedTo: AliceId, status: TaskItemStatus.Completed);
        AddTask(_db, "Bob only", BobId, assignedTo: BobId);
        SetCompletedAt(done.Id, Now.UtcDateTime.AddDays(-1));

        var overview = await _service.GetMyOverviewAsync();

        Assert.Equal(2, overview.AssignedToMeOpen);
        Assert.Equal(2, overview.CreatedByMeOpen);
        Assert.Equal(1, overview.CompletedLast7Days);
        Assert.DoesNotContain(overview.UpNext, t => t.Title == "Bob only" || t.Title == "Alice made it for Bob");
    }

    [Fact]
    public async Task GetMyOverview_UpNext_OverdueFirstThenByDueDateThenPriority()
    {
        AddTask(_db, "No date, critical", AliceId, assignedTo: AliceId, priority: TaskPriority.Critical);
        AddTask(_db, "Next week", AliceId, assignedTo: AliceId, dueDate: Today.AddDays(7));
        AddTask(_db, "Tomorrow, low", AliceId, assignedTo: AliceId, priority: TaskPriority.Low, dueDate: Today.AddDays(1));
        AddTask(_db, "Tomorrow, high", AliceId, assignedTo: AliceId, priority: TaskPriority.High, dueDate: Today.AddDays(1));
        AddTask(_db, "Late", AliceId, assignedTo: AliceId, dueDate: Today.AddDays(-3));
        AddTask(_db, "Done", AliceId, assignedTo: AliceId, status: TaskItemStatus.Completed, dueDate: Today.AddDays(-5));

        var overview = await _service.GetMyOverviewAsync();

        Assert.Equal(["Late", "Tomorrow, high", "Tomorrow, low", "Next week", "No date, critical"], overview.UpNext.Select(t => t.Title));
        Assert.True(overview.UpNext[0].IsOverdue);
        Assert.All(overview.UpNext.Skip(1), t => Assert.False(t.IsOverdue));
        Assert.Equal("High", overview.UpNext[1].Priority);
        Assert.Equal("Pending", overview.UpNext[1].Status);
    }

    [Fact]
    public async Task GetMyOverview_ActivityOnlyFromTheUsersTasks()
    {
        var mine = AddTask(_db, "Mine", BobId, assignedTo: AliceId);
        var theirs = AddTask(_db, "Theirs", BobId);
        AddActivity(mine.Id, BobId, ActivityAction.Assigned, "Assigned to Alice", Now.UtcDateTime);
        AddActivity(theirs.Id, BobId, ActivityAction.Created, "Task created", Now.UtcDateTime);

        var overview = await _service.GetMyOverviewAsync();

        var entry = Assert.Single(overview.RecentActivity);
        Assert.Equal(mine.Id, entry.TaskId);
        Assert.Equal("Bob", entry.User?.FullName);
    }

    [Fact]
    public async Task GetMyOverview_ForAnAdmin_IsTheirOwnWorkOnly()
    {
        AddTask(_db, "Alice's", AliceId, assignedTo: AliceId);
        AddTask(_db, "Admin's", AdminId, assignedTo: AdminId);
        ActAsAdmin();

        var overview = await _service.GetMyOverviewAsync();

        Assert.Equal("Admin's", Assert.Single(overview.UpNext).Title);
    }
}
