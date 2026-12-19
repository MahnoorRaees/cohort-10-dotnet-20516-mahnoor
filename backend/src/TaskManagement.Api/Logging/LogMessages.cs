using TaskManagement.Api.Entities;

namespace TaskManagement.Api.Logging;

/// <summary>
/// All application log messages in one place, using compile-time generated
/// <see cref="LoggerMessageAttribute"/> methods. This is the high-performance logging
/// pattern recommended by Microsoft: no boxing or string formatting when a level is disabled,
/// and every event has a stable EventId that is easy to search for in log files.
/// </summary>
internal static partial class LogMessages
{
    // 1xxx: startup / database
    [LoggerMessage(EventId = 1000, Level = LogLevel.Information, Message = "Applying database migrations...")]
    public static partial void ApplyingMigrations(this ILogger logger);

    [LoggerMessage(EventId = 1001, Level = LogLevel.Information, Message = "Database is up to date")]
    public static partial void DatabaseUpToDate(this ILogger logger);

    [LoggerMessage(EventId = 1010, Level = LogLevel.Information, Message = "Default admin account created")]
    public static partial void AdminSeeded(this ILogger logger);

    [LoggerMessage(EventId = 1011, Level = LogLevel.Warning,
        Message = "No admin account exists and AdminSeed:Email / AdminSeed:Password are not configured. Skipping admin seeding.")]
    public static partial void AdminSeedNotConfigured(this ILogger logger);

    [LoggerMessage(EventId = 1012, Level = LogLevel.Warning,
        Message = "Cannot seed admin: a non-admin user already uses the configured admin email.")]
    public static partial void AdminSeedEmailTaken(this ILogger logger);

    [LoggerMessage(EventId = 1013, Level = LogLevel.Warning,
        Message = "Cannot seed admin: AdminSeed:Password is longer than {MaxLength} characters, which login does not accept.")]
    public static partial void AdminSeedPasswordTooLong(this ILogger logger, int maxLength);

    [LoggerMessage(EventId = 1014, Level = LogLevel.Warning,
        Message = "Admin {UserId} password was reset from AdminSeed:Password because AdminSeed:ResetPassword is true. Remove the setting now.")]
    public static partial void AdminPasswordReset(this ILogger logger, int userId);

    [LoggerMessage(EventId = 1015, Level = LogLevel.Warning,
        Message = "AdminSeed:ResetPassword is true, but AdminSeed:Email does not match the existing admin. Nothing was changed.")]
    public static partial void AdminPasswordResetEmailMismatch(this ILogger logger);

    [LoggerMessage(EventId = 1016, Level = LogLevel.Warning,
        Message = "AdminSeed:ResetPassword is true, but this AdminSeed:Password was already applied to admin {UserId}. Nothing was changed. Set ResetPassword to false; to reset again, configure a new password.")]
    public static partial void AdminPasswordResetAlreadyApplied(this ILogger logger, int userId);

    // 2xxx: authentication
    [LoggerMessage(EventId = 2000, Level = LogLevel.Information, Message = "New user registered with id {UserId}")]
    public static partial void UserRegistered(this ILogger logger, int userId);

    [LoggerMessage(EventId = 2001, Level = LogLevel.Information, Message = "User {UserId} logged in")]
    public static partial void UserLoggedIn(this ILogger logger, int userId);

    [LoggerMessage(EventId = 2002, Level = LogLevel.Warning, Message = "Failed login attempt")]
    public static partial void LoginFailed(this ILogger logger);

    [LoggerMessage(EventId = 2003, Level = LogLevel.Information, Message = "User {UserId} changed their password; existing tokens revoked")]
    public static partial void PasswordChanged(this ILogger logger, int userId);

    [LoggerMessage(EventId = 2004, Level = LogLevel.Warning, Message = "Rejected a revoked or stale access token")]
    public static partial void RevokedTokenRejected(this ILogger logger);

    [LoggerMessage(EventId = 2005, Level = LogLevel.Information, Message = "User {UserId} was deleted by admin {AdminId}")]
    public static partial void UserDeleted(this ILogger logger, int userId, int adminId);

    // 3xxx: tasks and categories (user activity)
    [LoggerMessage(EventId = 3000, Level = LogLevel.Information, Message = "Task {TaskId} created by user {UserId}")]
    public static partial void TaskCreated(this ILogger logger, int taskId, int userId);

    [LoggerMessage(EventId = 3001, Level = LogLevel.Information, Message = "Task {TaskId} updated by user {UserId}")]
    public static partial void TaskUpdated(this ILogger logger, int taskId, int userId);

    [LoggerMessage(EventId = 3002, Level = LogLevel.Information, Message = "Task {TaskId} status changed from {OldStatus} to {NewStatus} by user {UserId}")]
    public static partial void TaskStatusChanged(this ILogger logger, int taskId, TaskItemStatus oldStatus, TaskItemStatus newStatus, int userId);

    [LoggerMessage(EventId = 3003, Level = LogLevel.Information, Message = "Task {TaskId} deleted by user {UserId}")]
    public static partial void TaskDeleted(this ILogger logger, int taskId, int userId);

    [LoggerMessage(EventId = 3010, Level = LogLevel.Information, Message = "Category {CategoryId} {Change}")]
    public static partial void CategoryChanged(this ILogger logger, int categoryId, string change);

    // 4xxx: real-time updates
    [LoggerMessage(EventId = 4000, Level = LogLevel.Debug, Message = "User {UserId} connected to live updates")]
    public static partial void RealtimeConnected(this ILogger logger, int userId);

    [LoggerMessage(EventId = 4001, Level = LogLevel.Information, Message = "Closed {Count} live connection(s) of user {UserId} after their tokens were revoked")]
    public static partial void RealtimeConnectionsClosed(this ILogger logger, int userId, int count);

    [LoggerMessage(EventId = 4002, Level = LogLevel.Warning, Message = "Could not send the live update for task {TaskId}")]
    public static partial void RealtimeNotifyFailed(this ILogger logger, Exception exception, int taskId);

    // 9xxx: errors
    [LoggerMessage(EventId = 9000, Level = LogLevel.Warning, Message = "Handled {ExceptionType} on {Method} {Path}: {Detail}")]
    public static partial void HandledException(this ILogger logger, string exceptionType, string method, string path, string detail);

    [LoggerMessage(EventId = 9001, Level = LogLevel.Error, Message = "Unhandled exception on {Method} {Path}")]
    public static partial void UnhandledException(this ILogger logger, Exception exception, string method, string path);
}
