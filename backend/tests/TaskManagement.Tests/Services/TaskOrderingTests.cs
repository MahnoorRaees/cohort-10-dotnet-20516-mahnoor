using Microsoft.EntityFrameworkCore;
using TaskManagement.Api.Data;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Services;

namespace TaskManagement.Tests.Services;

public sealed class TaskOrderingTests
{
    [Fact]
    public void Ranks_FollowTheMeaning_NotTheAlphabet()
    {
        var priority = TaskOrdering.PriorityRank.Compile();
        var status = TaskOrdering.StatusRank.Compile();

        Assert.Equal(
            [TaskPriority.Critical, TaskPriority.High, TaskPriority.Medium, TaskPriority.Low],
            Enum.GetValues<TaskPriority>().OrderByDescending(p => priority(new TaskItem { Title = "t", Priority = p })));
        Assert.Equal(
            [TaskItemStatus.Pending, TaskItemStatus.InProgress, TaskItemStatus.Completed],
            Enum.GetValues<TaskItemStatus>().OrderBy(s => status(new TaskItem { Title = "t", Status = s })));
    }

    /// <summary>The in-memory database sorts enums by value, so only the SQL shows what SQL Server will do.</summary>
    [Fact]
    public void PriorityRank_IsTranslatedToANumberInSql()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlServer("Server=unused;Database=unused").Options;
        using var db = new AppDbContext(options);

        var sql = db.Tasks.OrderByDescending(TaskOrdering.PriorityRank).ToQueryString();

        var orderBy = sql[sql.IndexOf("ORDER BY", StringComparison.Ordinal)..];
        Assert.Contains("CASE", orderBy, StringComparison.Ordinal);
        Assert.Contains("N'Critical' THEN 3", orderBy, StringComparison.Ordinal);
    }
}
