using TaskManagement.Api.DTOs.Tasks;

namespace TaskManagement.Api.DTOs.Dashboard;

/// <summary>
/// The Admin dashboard: the team as a whole. Only an Admin can read it
/// (<c>GET /api/dashboard/admin</c>).
/// </summary>
public sealed record AdminOverviewDto(
    UserCountsDto Users,
    int UnassignedOpen,
    IReadOnlyList<WorkloadDto> Workload,
    IReadOnlyList<RecentActivityDto> RecentActivity);

/// <summary>Active (not deleted) accounts, and how many were created in the last 7 days.</summary>
public sealed record UserCountsDto(int Total, int Admins, int Users, int NewLast7Days);

/// <summary>Open work per person. "Open" means Pending or In progress.</summary>
public sealed record WorkloadDto(
    int UserId,
    string FullName,
    int Open,
    int InProgress,
    int Overdue,
    int CompletedLast7Days);

/// <summary>One entry of the activity feed, with the task it belongs to.</summary>
public sealed record RecentActivityDto(
    long Id,
    int TaskId,
    string TaskTitle,
    string Action,
    string Details,
    UserSummaryDto? User,
    DateTime CreatedAt);

/// <summary>
/// The personal dashboard of the signed-in user (<c>GET /api/dashboard/me</c>): their own work,
/// whatever their role.
/// </summary>
public sealed record MyOverviewDto(
    int AssignedToMeOpen,
    int CreatedByMeOpen,
    int CompletedLast7Days,
    IReadOnlyList<UpNextTaskDto> UpNext,
    IReadOnlyList<RecentActivityDto> RecentActivity);

/// <summary>An open task assigned to the user, in the order they should look at it.</summary>
public sealed record UpNextTaskDto(
    int Id,
    string Title,
    string Status,
    string Priority,
    DateTime? DueDate,
    bool IsOverdue);
