using System.Globalization;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Exceptions;
using TaskManagement.Api.Extensions;

namespace TaskManagement.Api.Security;

/// <summary>The authenticated user making the current request, as seen by services.</summary>
public interface ICurrentUser
{
    int UserId { get; }

    bool IsAdmin { get; }
}

/// <summary>
/// Reads the current user from the validated JWT. Services depend on <see cref="ICurrentUser"/>
/// instead of HttpContext, which keeps them unit-testable.
/// </summary>
public sealed class HttpCurrentUser : ICurrentUser
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public HttpCurrentUser(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor ?? throw new ArgumentNullException(nameof(httpContextAccessor));
    }

    public int UserId => Principal.GetUserId();

    public bool IsAdmin => Principal.IsInRole(AuthenticationExtensions.AdminRole);

    private System.Security.Claims.ClaimsPrincipal Principal =>
        _httpContextAccessor.HttpContext?.User is { Identity.IsAuthenticated: true } user
            ? user
            : throw new UnauthorizedException("Authentication is required.");
}

/// <summary>Formatting helpers shared by services.</summary>
internal static class Display
{
    public static string Date(DateTime? value) =>
        value?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "none";

    /// <summary>Status as people read it: "In progress" rather than "InProgress".</summary>
    public static string Status(TaskItemStatus status) => status switch
    {
        TaskItemStatus.InProgress => "In progress",
        _ => status.ToString(),
    };
}
