using TaskManagement.Api.DTOs.Tasks;
using TaskManagement.Api.Export;

namespace TaskManagement.Tests.Export;

public sealed class TaskCsvTests
{
    private static TaskDto Task(
        string title = "Write report",
        string? description = null,
        DateTime? dueDate = null,
        DateTime? completedAt = null,
        CategorySummaryDto? category = null,
        UserSummaryDto? assignedTo = null) =>
        new(
            7,
            title,
            description,
            "Pending",
            "High",
            dueDate,
            false,
            category,
            assignedTo,
            new UserSummaryDto(2, "Sara Ali", "sara@example.com"),
            new DateTime(2026, 12, 19, 10, 30, 0, DateTimeKind.Utc),
            null,
            completedAt,
            new TaskPermissionsDto(true, true, true));

    [Fact]
    public void Write_StartsWithTheHeader_AndEndsEveryLineWithCrLf()
    {
        var csv = TaskCsv.Write([Task()]);

        var lines = csv.Split("\r\n");
        Assert.Equal(string.Join(',', TaskCsv.Columns), lines[0]);
        Assert.Equal("7,Write report,,Pending,High,,,,Sara Ali,2026-12-19T10:30:00Z,", lines[1]);
        Assert.Equal(string.Empty, lines[2]);
    }

    [Fact]
    public void Write_FormatsDatesAndNames()
    {
        var csv = TaskCsv.Write([Task(
            dueDate: new DateTime(2027, 1, 5),
            completedAt: new DateTime(2027, 1, 4, 8, 0, 0, DateTimeKind.Utc),
            category: new CategorySummaryDto(1, "Work"),
            assignedTo: new UserSummaryDto(3, "Bilal Ahmed", "bilal@example.com"))]);

        Assert.Contains("7,Write report,,Pending,High,2027-01-05,Work,Bilal Ahmed,Sara Ali,2026-12-19T10:30:00Z,2027-01-04T08:00:00Z", csv, StringComparison.Ordinal);
        Assert.DoesNotContain("@example.com", csv, StringComparison.Ordinal);
    }

    [Fact]
    public void Write_NoTasks_IsOnlyTheHeader()
    {
        Assert.Equal(string.Join(',', TaskCsv.Columns) + "\r\n", TaskCsv.Write([]));
    }

    [Theory]
    [InlineData(null, "")]
    [InlineData("", "")]
    [InlineData("plain", "plain")]
    [InlineData("a,b", "\"a,b\"")]
    [InlineData("say \"hi\"", "\"say \"\"hi\"\"\"")]
    [InlineData("line 1\nline 2", "\"line 1\nline 2\"")]
    [InlineData("=SUM(A1:A9)", "'=SUM(A1:A9)")]
    [InlineData("+1", "'+1")]
    [InlineData("-cmd", "'-cmd")]
    [InlineData("@me", "'@me")]
    [InlineData("\tlead", "'\tlead")]
    [InlineData("=HYPERLINK(\"x\",\"y\")", "\"'=HYPERLINK(\"\"x\"\",\"\"y\"\")\"")]
    [InlineData("a=b", "a=b")]
    public void Field_QuotesAndDefusesFormulas(string? value, string expected)
    {
        Assert.Equal(expected, TaskCsv.Field(value));
    }

    [Fact]
    public void Write_Null_Throws()
    {
        Assert.Throws<ArgumentNullException>(() => TaskCsv.Write(null!));
    }
}
