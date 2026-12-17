using Microsoft.EntityFrameworkCore;
using TaskManagement.Api.Data;
using TaskManagement.Api.DTOs.Auth;
using TaskManagement.Api.DTOs.Users;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Exceptions;
using TaskManagement.Api.Logging;
using TaskManagement.Api.Realtime;

namespace TaskManagement.Api.Services;

public interface IUserService
{
    Task<UserDto> GetByIdAsync(int userId, CancellationToken cancellationToken = default);

    Task<UserDto> UpdateProfileAsync(int userId, UpdateProfileRequest request, CancellationToken cancellationToken = default);

    /// <summary>Changes the password, revokes every existing token and returns a fresh one.</summary>
    Task<AuthResponse> ChangePasswordAsync(int userId, ChangePasswordRequest request, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<UserDto>> GetUsersAsync(string? search, CancellationToken cancellationToken = default);

    /// <summary>Admin: soft-deletes a regular user and revokes their tokens.</summary>
    Task DeleteUserAsync(int userId, int requestedByUserId, CancellationToken cancellationToken = default);
}

public sealed class UserService : IUserService
{
    private readonly AppDbContext _db;
    private readonly IPasswordHasher _passwordHasher;
    private readonly ITokenService _tokenService;
    private readonly ILogger<UserService> _logger;
    private readonly IRealtimeConnections _realtime;

    public UserService(
        AppDbContext db,
        IPasswordHasher passwordHasher,
        ITokenService tokenService,
        ILogger<UserService> logger,
        IRealtimeConnections realtime)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _passwordHasher = passwordHasher ?? throw new ArgumentNullException(nameof(passwordHasher));
        _tokenService = tokenService ?? throw new ArgumentNullException(nameof(tokenService));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        _realtime = realtime ?? throw new ArgumentNullException(nameof(realtime));
    }

    public async Task<UserDto> GetByIdAsync(int userId, CancellationToken cancellationToken = default)
    {
        var user = await _db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId, cancellationToken)
            ?? throw UserNotFound(userId);

        return UserDto.FromEntity(user);
    }

    public async Task<UserDto> UpdateProfileAsync(int userId, UpdateProfileRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var user = await FindAsync(userId, cancellationToken);
        user.FullName = request.FullName.Trim();
        await SaveUserChangesAsync(cancellationToken);

        return UserDto.FromEntity(user);
    }

    public async Task<AuthResponse> ChangePasswordAsync(int userId, ChangePasswordRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var user = await FindAsync(userId, cancellationToken);

        if (!_passwordHasher.Verify(request.CurrentPassword, user.PasswordHash))
        {
            throw new BadRequestException("The current password is incorrect.");
        }

        if (_passwordHasher.Verify(request.NewPassword, user.PasswordHash))
        {
            throw new BadRequestException("The new password must be different from the current password.");
        }

        user.PasswordHash = _passwordHasher.Hash(request.NewPassword);
        user.TokenVersion++; // every token issued before this moment stops working
        await SaveUserChangesAsync(cancellationToken);

        _logger.PasswordChanged(user.Id);
        _realtime.CloseAll(user.Id); // live connections opened with the old tokens end now; the client reconnects with the new one

        var (token, expiresAt) = _tokenService.CreateToken(user);
        return new AuthResponse(token, expiresAt, UserDto.FromEntity(user));
    }

    public async Task<IReadOnlyList<UserDto>> GetUsersAsync(string? search, CancellationToken cancellationToken = default)
    {
        var users = _db.Users.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            users = users.Where(u => u.FullName.Contains(term) || u.Email.Contains(term));
        }

        return await users
            .OrderBy(u => u.FullName)
            .Take(200)
            .Select(u => new UserDto(u.Id, u.FullName, u.Email, u.Role.ToString(), u.CreatedAt))
            .ToListAsync(cancellationToken);
    }

    public async Task DeleteUserAsync(int userId, int requestedByUserId, CancellationToken cancellationToken = default)
    {
        if (userId == requestedByUserId)
        {
            throw new BadRequestException("You cannot delete your own account.");
        }

        var user = await FindAsync(userId, cancellationToken);
        if (user.Role == UserRole.Admin)
        {
            throw new ForbiddenException("The admin account cannot be deleted.");
        }

        user.TokenVersion++; // sign the user out everywhere
        _db.Users.Remove(user); // soft delete; their tasks keep CreatedByUserId / AssignedToUserId
        await SaveUserChangesAsync(cancellationToken);

        _logger.UserDeleted(user.Id, requestedByUserId);
        _realtime.CloseAll(user.Id);
    }

    /// <summary>
    /// Saves a change to a user. <c>TokenVersion</c> is a concurrency token, so when another request
    /// changed the same account in between (for example a second password change), this save fails
    /// instead of silently overwriting it.
    /// </summary>
    private async Task SaveUserChangesAsync(CancellationToken cancellationToken)
    {
        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("This account was changed by another request. Reload and try again.");
        }
    }

    private async Task<User> FindAsync(int userId, CancellationToken cancellationToken) =>
        await _db.Users.SingleOrDefaultAsync(u => u.Id == userId, cancellationToken) ?? throw UserNotFound(userId);

    private static NotFoundException UserNotFound(int userId) => new($"User {userId} was not found.");
}
