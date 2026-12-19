using System.Globalization;
using System.Text;
using TaskManagement.Api.DTOs.Tasks;

namespace TaskManagement.Api.Export;

/// <summary>
/// Writes tasks as CSV (RFC 4180): comma-separated, CRLF line ends, fields quoted when needed.
/// The column names match what the web app's import reads, so an export can be imported again.
/// </summary>
public static class TaskCsv
{
    public static readonly string[] Columns =
    [
        "Id", "Title", "Description", "Status", "Priority", "DueDate", "Category",
        "AssignedTo", "CreatedBy", "CreatedAtUtc", "CompletedAtUtc",
    ];

    public static string Write(IEnumerable<TaskDto> tasks)
    {
        ArgumentNullException.ThrowIfNull(tasks);

        var csv = new StringBuilder();
        AppendRow(csv, Columns);
        foreach (var task in tasks)
        {
            AppendRow(csv,
            [
                task.Id.ToString(CultureInfo.InvariantCulture),
                task.Title,
                task.Description,
                task.Status,
                task.Priority,
                task.DueDate?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                task.Category?.Name,
                task.AssignedTo?.FullName,
                task.CreatedBy?.FullName,
                Timestamp(task.CreatedAt),
                task.CompletedAt is { } completed ? Timestamp(completed) : null,
            ]);
        }

        return csv.ToString();
    }

    private static string Timestamp(DateTime value) =>
        value.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);

    private static void AppendRow(StringBuilder csv, IEnumerable<string?> fields)
    {
        csv.AppendJoin(',', fields.Select(Field));
        csv.Append("\r\n");
    }

    /// <summary>One field, made safe for spreadsheets and quoted when it holds a delimiter.</summary>
    public static string Field(string? value)
    {
        if (string.IsNullOrEmpty(value))
        {
            return string.Empty;
        }

        // A cell that starts with one of these is run as a formula by Excel and similar apps
        // ("CSV injection"); a leading apostrophe makes them show it as plain text.
        if (value[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            value = "'" + value;
        }

        return value.AsSpan().IndexOfAny(",\"\r\n") >= 0
            ? "\"" + value.Replace("\"", "\"\"", StringComparison.Ordinal) + "\""
            : value;
    }
}
