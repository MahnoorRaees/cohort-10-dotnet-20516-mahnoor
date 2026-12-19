using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TaskManagement.Api.DTOs.Dashboard;
using TaskManagement.Api.Extensions;
using TaskManagement.Api.Services;

namespace TaskManagement.Api.Controllers;

[ApiController]
[Route("api/dashboard")]
[Authorize]
[Produces("application/json")]
public sealed class DashboardController : ControllerBase
{
    private readonly IDashboardService _dashboardService;

    public DashboardController(IDashboardService dashboardService)
    {
        _dashboardService = dashboardService ?? throw new ArgumentNullException(nameof(dashboardService));
    }

    /// <summary>Task counts by status/priority/category. Users see their own tasks; Admin sees all.</summary>
    [HttpGet("stats")]
    [ProducesResponseType<DashboardStatsDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<DashboardStatsDto>> GetStats(CancellationToken cancellationToken) =>
        Ok(await _dashboardService.GetStatsAsync(cancellationToken));

    /// <summary>Team overview for the Admin dashboard: people, workload, unassigned work, recent activity.</summary>
    [HttpGet("admin")]
    [Authorize(Roles = AuthenticationExtensions.AdminRole)]
    [ProducesResponseType<AdminOverviewDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<AdminOverviewDto>> GetAdminOverview(CancellationToken cancellationToken) =>
        Ok(await _dashboardService.GetAdminOverviewAsync(cancellationToken));

    /// <summary>The signed-in user's own work for the personal dashboard: counts, up next, recent activity.</summary>
    [HttpGet("me")]
    [ProducesResponseType<MyOverviewDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<MyOverviewDto>> GetMyOverview(CancellationToken cancellationToken) =>
        Ok(await _dashboardService.GetMyOverviewAsync(cancellationToken));
}
