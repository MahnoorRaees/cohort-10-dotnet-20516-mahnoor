namespace TaskManagement.Api.Options;

/// <summary>
/// Credentials for the single default Admin account, created on startup if no admin exists.
/// Values come from user-secrets / environment variables, never from source control.
/// </summary>
public sealed class AdminSeedOptions
{
    public const string SectionName = "AdminSeed";

    public string FullName { get; init; } = "System Administrator";

    public string? Email { get; init; }

    public string? Password { get; init; }

    /// <summary>
    /// Recovery switch. When true, an existing Admin whose email matches <see cref="Email"/> gets
    /// <see cref="Password"/> as its new password on startup, and all of its tokens are revoked.
    /// Each configured password is applied once: restarting with the switch still on changes nothing,
    /// so a password the admin chose afterwards is kept. Turn it off again after the reset.
    /// </summary>
    public bool ResetPassword { get; init; }
}
