using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TaskManagement.Api.DTOs.Common;
using TaskManagement.Api.DTOs.Tasks;
using TaskManagement.Api.Export;
using TaskManagement.Api.Services;

namespace TaskManagement.Api.Controllers;

/// <summary>Task CRUD. Visibility and permissions are enforced by <see cref="ITaskService"/>.</summary>
[ApiController]
[Route("api/tasks")]
[Authorize]
[Produces("application/json")]
[ProducesResponseType(StatusCodes.Status401Unauthorized)]
public sealed class TasksController : ControllerBase
{
    private readonly ITaskService _taskService;

    public TasksController(ITaskService taskService)
    {
        _taskService = taskService ?? throw new ArgumentNullException(nameof(taskService));
    }

    /// <summary>Lists tasks visible to the caller, with search, filters, sorting and pagination.</summary>
    [HttpGet]
    [ProducesResponseType<PagedResult<TaskDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<PagedResult<TaskDto>>> GetTasks([FromQuery] TaskQuery query, CancellationToken cancellationToken) =>
        Ok(await _taskService.GetTasksAsync(query, cancellationToken));

    /// <summary>Header set to "true" when the export hit <see cref="TaskService.MaxExportRows"/>.</summary>
    public const string ExportTruncatedHeader = "X-Export-Truncated";

    /// <summary>
    /// The visible tasks that match the same filters and sort as the list, as a CSV file (paging is
    /// ignored; at most <see cref="TaskService.MaxExportRows"/> rows).
    /// </summary>
    [HttpGet("export")]
    [Produces("text/csv")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK, "text/csv")]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest, "application/problem+json")]
    public async Task<IActionResult> ExportTasks([FromQuery] TaskQuery query, CancellationToken cancellationToken)
    {
        var export = await _taskService.ExportTasksAsync(query, cancellationToken);
        Response.Headers[ExportTruncatedHeader] = export.Truncated ? "true" : "false";

        // The byte order mark makes Excel read the file as UTF-8 (names with accents, the arrow in "→").
        var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(TaskCsv.Write(export.Tasks))).ToArray();
        var fileName = $"tasks-{DateTime.UtcNow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}.csv";
        return File(bytes, "text/csv; charset=utf-8", fileName);
    }

    /// <summary>Gets one task. Returns 404 for tasks the caller is not allowed to see.</summary>
    [HttpGet("{id:int}")]
    [ProducesResponseType<TaskDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TaskDto>> GetTask(int id, CancellationToken cancellationToken) =>
        Ok(await _taskService.GetTaskAsync(id, cancellationToken));

    /// <summary>Creates a task. Regular users can only assign tasks to themselves.</summary>
    [HttpPost]
    [ProducesResponseType<TaskDto>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<TaskDto>> CreateTask(CreateTaskRequest request, CancellationToken cancellationToken)
    {
        var task = await _taskService.CreateTaskAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetTask), new { id = task.Id }, task);
    }

    /// <summary>Updates every editable field. Only the creator or an admin may do this.</summary>
    [HttpPut("{id:int}")]
    [ProducesResponseType<TaskDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TaskDto>> UpdateTask(int id, UpdateTaskRequest request, CancellationToken cancellationToken) =>
        Ok(await _taskService.UpdateTaskAsync(id, request, cancellationToken));

    /// <summary>Changes only the status (used by the Kanban board). Creator, assignee or admin.</summary>
    [HttpPatch("{id:int}/status")]
    [ProducesResponseType<TaskDto>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TaskDto>> UpdateStatus(int id, UpdateTaskStatusRequest request, CancellationToken cancellationToken) =>
        Ok(await _taskService.UpdateStatusAsync(id, request, cancellationToken));

    /// <summary>Soft-deletes a task. Only the creator or an admin may do this.</summary>
    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteTask(int id, CancellationToken cancellationToken)
    {
        await _taskService.DeleteTaskAsync(id, cancellationToken);
        return NoContent();
    }

    /// <summary>Activity timeline of a task, newest first.</summary>
    [HttpGet("{id:int}/activity")]
    [ProducesResponseType<IReadOnlyList<ActivityDto>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<ActivityDto>>> GetActivity(int id, CancellationToken cancellationToken) =>
        Ok(await _taskService.GetActivityAsync(id, cancellationToken));
}
