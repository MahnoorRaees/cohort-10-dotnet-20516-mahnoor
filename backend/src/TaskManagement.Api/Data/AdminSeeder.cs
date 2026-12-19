using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using TaskManagement.Api.DTOs.Auth;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Logging;
using TaskManagement.Api.Options;
using TaskManagement.Api.Services;

namespace TaskManagement.Api.Data;

/// <summary>
/// Creates the single default Admin account if no active admin exists yet.
/// Every other account is created through /api/auth/register and always gets the "User" role.
/// </summary>
public sealed class AdminSeeder
{
    private readonly AppDbContext _db;
    private readonly IPasswordHasher _passwordHasher;
    private readonly AdminSeedOptions _options;
    private readonly ILogger<AdminSeeder> _logger;

    public AdminSeeder(
        AppDbContext db,
        IPasswordHasher passwordHasher,
        IOptions<AdminSeedOptions> options,
        ILogger<AdminSeeder> logger)
    {
        ArgumentNullException.ThrowIfNull(options);
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _passwordHasher = passwordHasher ?? throw new ArgumentNullException(nameof(passwordHasher));
        _options = options.Value ?? throw new ArgumentNullException(nameof(options));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public async Task SeedAsync(CancellationToken cancellationToken = default)
    {
        var admin = await _db.Users.FirstOrDefaultAsync(u => u.Role == UserRole.Admin, cancellationToken);
        if (admin is not null && !_options.ResetPassword)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(_options.Email) || string.IsNullOrWhiteSpace(_options.Password))
        {
            _logger.AdminSeedNotConfigured();
            return;
        }

        if (_options.Password.Length > LoginRequest.MaxPasswordLength)
        {
            // Login could never accept this password, so the admin would be locked out.
            _logger.AdminSeedPasswordTooLong(LoginRequest.MaxPasswordLength);
            return;
        }

        var email = AuthService.NormalizeEmail(_options.Email);

        if (admin is not null)
        {
            await ResetAdminPasswordAsync(admin, email, cancellationToken);
            return;
        }

        if (await _db.Users.AnyAsync(u => u.Email == email, cancellationToken))
        {
            _logger.AdminSeedEmailTaken();
            return;
        }

        var passwordHash = _passwordHasher.Hash(_options.Password);
        _db.Users.Add(new User
        {
            FullName = _options.FullName,
            Email = email,
            PasswordHash = passwordHash,
            SeedPasswordHash = passwordHash,
            Role = UserRole.Admin,
        });

        await _db.SaveChangesAsync(cancellationToken);
        _logger.AdminSeeded();
    }

    /// <summary>
    /// Recovery path for an admin that cannot log in. It applies each configured password once:
    /// restarting with the switch still on does not reset the password again.
    /// </summary>
    private async Task ResetAdminPasswordAsync(User admin, string email, CancellationToken cancellationToken)
    {
        if (admin.Email != email)
        {
            // Only the admin named in configuration may be reset; never another account.
            _logger.AdminPasswordResetEmailMismatch();
            return;
        }

        if (admin.SeedPasswordHash is not null && _passwordHasher.Verify(_options.Password!, admin.SeedPasswordHash))
        {
            // This configured password was already applied once. Applying it again on every restart
            // would undo a password the admin chose since then, so a reset needs a new password.
            _logger.AdminPasswordResetAlreadyApplied(admin.Id);
            return;
        }

        var passwordHash = _passwordHasher.Hash(_options.Password!);
        admin.PasswordHash = passwordHash;
        admin.SeedPasswordHash = passwordHash;
        admin.TokenVersion++; // sign the admin out everywhere
        await _db.SaveChangesAsync(cancellationToken);
        _logger.AdminPasswordReset(admin.Id);
    }
}
