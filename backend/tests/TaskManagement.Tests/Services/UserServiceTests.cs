using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using TaskManagement.Api.Data;
using TaskManagement.Api.DTOs.Users;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Exceptions;
using TaskManagement.Api.Services;
using TaskManagement.Tests.TestHelpers;
using static TaskManagement.Tests.TestHelpers.TaskTestData;

namespace TaskManagement.Tests.Services;

public sealed class UserServiceTests : IDisposable
{
    private readonly AppDbContext _db = TestDbContextFactory.Create();
    private readonly FakePasswordHasher _hasher = new();
    private readonly RecordingRealtimeConnections _realtime = new();
    private readonly UserService _service;

    public UserServiceTests()
    {
        SeedUsersAndCategory(_db);
        foreach (var user in _db.Users)
        {
            user.PasswordHash = _hasher.Hash("OldPassword1");
        }

        _db.SaveChanges();
        _db.ChangeTracker.Clear();
        _service = new UserService(_db, _hasher, TestJwt.CreateTokenService(), NullLogger<UserService>.Instance, _realtime);
    }

    public void Dispose() => _db.Dispose();

    private async Task<User> Reload(int id) => await _db.Users.IgnoreQueryFilters().AsNoTracking().SingleAsync(u => u.Id == id);

    [Fact]
    public void Constructor_NullDependency_Throws()
    {
        var tokens = TestJwt.CreateTokenService();
        var logger = NullLogger<UserService>.Instance;
        Assert.Throws<ArgumentNullException>(() => new UserService(null!, _hasher, tokens, logger, _realtime));
        Assert.Throws<ArgumentNullException>(() => new UserService(_db, null!, tokens, logger, _realtime));
        Assert.Throws<ArgumentNullException>(() => new UserService(_db, _hasher, null!, logger, _realtime));
        Assert.Throws<ArgumentNullException>(() => new UserService(_db, _hasher, tokens, null!, _realtime));
        Assert.Throws<ArgumentNullException>(() => new UserService(_db, _hasher, tokens, logger, null!));
    }

    [Fact]
    public async Task GetById_Missing_IsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(() => _service.GetByIdAsync(999));
    }

    [Fact]
    public async Task UpdateProfile_TrimsName()
    {
        var updated = await _service.UpdateProfileAsync(AliceId, new UpdateProfileRequest { FullName = "  Alice Khan " });

        Assert.Equal("Alice Khan", updated.FullName);
        Assert.Equal("Alice Khan", (await Reload(AliceId)).FullName);
    }

    [Fact]
    public async Task ChangePassword_Valid_StoresNewHash_BumpsTokenVersion_AndReturnsNewToken()
    {
        var response = await _service.ChangePasswordAsync(AliceId, new ChangePasswordRequest
        {
            CurrentPassword = "OldPassword1",
            NewPassword = "NewPassword1",
        });

        var user = await Reload(AliceId);
        Assert.True(_hasher.Verify("NewPassword1", user.PasswordHash));
        Assert.Equal(1, user.TokenVersion);
        Assert.False(string.IsNullOrEmpty(response.Token));
        Assert.Equal(AliceId, response.User.Id);
        Assert.Equal([AliceId], _realtime.Closed); // live connections on the old tokens are closed
    }

    [Fact]
    public async Task ChangePassword_WhenAccountChangedMeanwhile_IsConflict_AndKeepsTheOtherChange()
    {
        var databaseName = Guid.NewGuid().ToString();
        await using var db = TestDbContextFactory.Create(databaseName);
        SeedUsersAndCategory(db);
        var stored = await db.Users.SingleAsync(u => u.Id == AliceId);
        stored.PasswordHash = _hasher.Hash("OldPassword1");
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        // While this request checks the password, a second request changes the same account.
        var hasher = new InterleavingHasher(_hasher, () =>
        {
            using var other = TestDbContextFactory.Create(databaseName);
            other.Users.Single(u => u.Id == AliceId).TokenVersion++;
            other.SaveChanges();
        });
        var service = new UserService(db, hasher, TestJwt.CreateTokenService(), NullLogger<UserService>.Instance, new RecordingRealtimeConnections());

        await Assert.ThrowsAsync<ConflictException>(() => service.ChangePasswordAsync(AliceId, new ChangePasswordRequest
        {
            CurrentPassword = "OldPassword1",
            NewPassword = "NewPassword2",
        }));

        await using var check = TestDbContextFactory.Create(databaseName);
        var alice = await check.Users.SingleAsync(u => u.Id == AliceId);
        Assert.Equal(1, alice.TokenVersion); // the other request's change survived
        Assert.Equal(_hasher.Hash("OldPassword1"), alice.PasswordHash); // this request's change was not written
    }

    /// <summary>Runs the given action once, in the middle of the first password check.</summary>
    private sealed class InterleavingHasher : IPasswordHasher
    {
        private readonly IPasswordHasher _inner;
        private readonly Action _onFirstVerify;
        private bool _done;

        public InterleavingHasher(IPasswordHasher inner, Action onFirstVerify)
        {
            _inner = inner ?? throw new ArgumentNullException(nameof(inner));
            _onFirstVerify = onFirstVerify ?? throw new ArgumentNullException(nameof(onFirstVerify));
        }

        public string Hash(string password) => _inner.Hash(password);

        public bool Verify(string password, string passwordHash)
        {
            if (!_done)
            {
                _done = true;
                _onFirstVerify();
            }

            return _inner.Verify(password, passwordHash);
        }
    }

    [Fact]
    public async Task ChangePassword_WrongCurrentPassword_IsBadRequest_AndChangesNothing()
    {
        await Assert.ThrowsAsync<BadRequestException>(() => _service.ChangePasswordAsync(AliceId, new ChangePasswordRequest
        {
            CurrentPassword = "Wrong",
            NewPassword = "NewPassword1",
        }));

        Assert.Equal(0, (await Reload(AliceId)).TokenVersion);
        Assert.Empty(_realtime.Closed);
    }

    [Fact]
    public async Task ChangePassword_SameAsCurrent_IsBadRequest()
    {
        await Assert.ThrowsAsync<BadRequestException>(() => _service.ChangePasswordAsync(AliceId, new ChangePasswordRequest
        {
            CurrentPassword = "OldPassword1",
            NewPassword = "OldPassword1",
        }));
    }

    [Fact]
    public async Task GetUsers_SearchesNameAndEmail_SortedByName()
    {
        var all = await _service.GetUsersAsync(null);
        var bob = await _service.GetUsersAsync(" bob@ ");

        Assert.Equal(["Admin", "Alice", "Bob"], all.Select(u => u.FullName));
        Assert.Equal("Bob", Assert.Single(bob).FullName);
    }

    [Fact]
    public async Task DeleteUser_RegularUser_SoftDeletesAndRevokesTokens()
    {
        await _service.DeleteUserAsync(BobId, requestedByUserId: AdminId);

        var bob = await Reload(BobId);
        Assert.True(bob.IsDeleted);
        Assert.Equal(1, bob.TokenVersion);
        Assert.Equal([BobId], _realtime.Closed);
        Assert.DoesNotContain(await _service.GetUsersAsync(null), u => u.Id == BobId);
    }

    [Fact]
    public async Task DeleteUser_Self_IsBadRequest()
    {
        await Assert.ThrowsAsync<BadRequestException>(() => _service.DeleteUserAsync(AdminId, requestedByUserId: AdminId));
    }

    [Fact]
    public async Task DeleteUser_Admin_IsForbidden()
    {
        await Assert.ThrowsAsync<ForbiddenException>(() => _service.DeleteUserAsync(AdminId, requestedByUserId: AliceId));
    }

    [Fact]
    public async Task DeleteUser_Missing_IsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(() => _service.DeleteUserAsync(999, requestedByUserId: AdminId));
    }
}
