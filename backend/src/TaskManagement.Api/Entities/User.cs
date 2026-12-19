namespace TaskManagement.Api.Entities;

public class User : BaseEntity
{
    public string FullName { get; set; } = string.Empty;

    public string Email { get; set; } = string.Empty;

    /// <summary>BCrypt hash. The plain-text password is never stored.</summary>
    public string PasswordHash { get; set; } = string.Empty;

    public UserRole Role { get; set; } = UserRole.User;

    /// <summary>
    /// Incremented whenever existing sessions must end (password change, account deletion).
    /// Every JWT carries the version it was issued with; a token with an older version is rejected.
    /// </summary>
    public int TokenVersion { get; set; }

    /// <summary>
    /// Admin only: hash of the AdminSeed:Password last applied to this account (at creation or by a
    /// reset). A reset runs only when the configured password differs from it, so a recovery switch
    /// left on cannot undo a password the admin changed later. Null for every other account.
    /// </summary>
    public string? SeedPasswordHash { get; set; }

    /// <summary>Tasks that have been assigned to this user.</summary>
    public ICollection<TaskItem> AssignedTasks { get; set; } = new List<TaskItem>();

    /// <summary>Tasks this user created.</summary>
    public ICollection<TaskItem> CreatedTasks { get; set; } = new List<TaskItem>();
}
