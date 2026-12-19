using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using TaskManagement.Api.Data;
using TaskManagement.Api.DTOs.Auth;
using TaskManagement.Api.Entities;
using TaskManagement.Api.Options;
using TaskManagement.Tests.TestHelpers;

namespace TaskManagement.Tests.Services;

public class AdminSeederTests
{
    private static AdminSeeder CreateSut(
        AppDbContext db,
        string? email = "Admin@Example.com",
        string? password = "AdminPass123",
        bool resetPassword = false) =>
        new(
            db,
            new FakePasswordHasher(),
            Microsoft.Extensions.Options.Options.Create(new AdminSeedOptions
            {
                Email = email,
                Password = password,
                ResetPassword = resetPassword,
            }),
            NullLogger<AdminSeeder>.Instance);

    [Fact]
    public async Task Seed_CreatesSingleAdmin_WhenNoneExists()
    {
        await using var db = TestDbContextFactory.Create();

        await CreateSut(db).SeedAsync();
        await CreateSut(db).SeedAsync(); // running twice must not create a second admin

        var admin = await db.Users.SingleAsync();
        Assert.Equal(UserRole.Admin, admin.Role);
        Assert.Equal("admin@example.com", admin.Email);
        Assert.Equal(admin.PasswordHash, admin.SeedPasswordHash);
    }

    [Fact]
    public async Task Seed_ExistingAdmin_KeepsPassword_UnlessResetIsRequested()
    {
        await using var db = TestDbContextFactory.Create();
        await CreateSut(db).SeedAsync();

        await CreateSut(db, password: "ChangedPass456").SeedAsync();
        var admin = await db.Users.AsNoTracking().SingleAsync();
        Assert.Equal(new FakePasswordHasher().Hash("AdminPass123"), admin.PasswordHash);
        Assert.Equal(0, admin.TokenVersion);
    }

    [Fact]
    public async Task Seed_ResetPassword_SetsNewPassword_AndRevokesTokens()
    {
        await using var db = TestDbContextFactory.Create();
        await CreateSut(db).SeedAsync();

        await CreateSut(db, password: "RecoveredPass789", resetPassword: true).SeedAsync();

        var admin = await db.Users.AsNoTracking().SingleAsync();
        Assert.Equal(new FakePasswordHasher().Hash("RecoveredPass789"), admin.PasswordHash);
        Assert.Equal(1, admin.TokenVersion);
    }

    [Fact]
    public async Task Seed_ResetPassword_LeftOn_DoesNotResetAgainOnRestart()
    {
        await using var db = TestDbContextFactory.Create();
        await CreateSut(db).SeedAsync();
        await CreateSut(db, password: "RecoveredPass789", resetPassword: true).SeedAsync();

        // The admin picks a new password, then the API restarts with the switch still on.
        var admin = await db.Users.SingleAsync();
        admin.PasswordHash = new FakePasswordHasher().Hash("ChosenByAdmin1");
        await db.SaveChangesAsync();
        await CreateSut(db, password: "RecoveredPass789", resetPassword: true).SeedAsync();
        await CreateSut(db, password: "RecoveredPass789", resetPassword: true).SeedAsync();

        admin = await db.Users.AsNoTracking().SingleAsync();
        Assert.Equal(new FakePasswordHasher().Hash("ChosenByAdmin1"), admin.PasswordHash);
        Assert.Equal(1, admin.TokenVersion); // revoked once, by the real reset only
    }

    [Fact]
    public async Task Seed_ResetPassword_WithTheSeedPasswordItWasCreatedWith_ChangesNothing()
    {
        await using var db = TestDbContextFactory.Create();
        await CreateSut(db).SeedAsync();

        await CreateSut(db, resetPassword: true).SeedAsync();

        var admin = await db.Users.AsNoTracking().SingleAsync();
        Assert.Equal(new FakePasswordHasher().Hash("AdminPass123"), admin.SeedPasswordHash);
        Assert.Equal(0, admin.TokenVersion);
    }

    [Fact]
    public async Task Seed_ResetPassword_EachNewConfiguredPassword_IsAppliedOnce()
    {
        await using var db = TestDbContextFactory.Create();
        await CreateSut(db).SeedAsync();

        await CreateSut(db, password: "FirstReset111", resetPassword: true).SeedAsync();
        await CreateSut(db, password: "SecondReset222", resetPassword: true).SeedAsync();

        var admin = await db.Users.AsNoTracking().SingleAsync();
        Assert.Equal(new FakePasswordHasher().Hash("SecondReset222"), admin.PasswordHash);
        Assert.Equal(new FakePasswordHasher().Hash("SecondReset222"), admin.SeedPasswordHash);
        Assert.Equal(2, admin.TokenVersion);
    }

    [Fact]
    public async Task Seed_ResetPassword_AdminFromBeforeTheMarker_IsReset()
    {
        await using var db = TestDbContextFactory.Create();
        db.Users.Add(new User
        {
            FullName = "Old admin",
            Email = "admin@example.com",
            PasswordHash = new FakePasswordHasher().Hash("AdminPass123"),
            Role = UserRole.Admin,
        });
        await db.SaveChangesAsync();

        await CreateSut(db, resetPassword: true).SeedAsync();

        var admin = await db.Users.AsNoTracking().SingleAsync();
        Assert.Equal(new FakePasswordHasher().Hash("AdminPass123"), admin.SeedPasswordHash);
        Assert.Equal(1, admin.TokenVersion);
    }

    [Fact]
    public async Task Seed_ResetPassword_WithAnotherEmail_ChangesNothing()
    {
        await using var db = TestDbContextFactory.Create();
        await CreateSut(db).SeedAsync();

        await CreateSut(db, email: "someone@example.com", password: "RecoveredPass789", resetPassword: true).SeedAsync();

        var admin = await db.Users.AsNoTracking().SingleAsync();
        Assert.Equal(new FakePasswordHasher().Hash("AdminPass123"), admin.PasswordHash);
        Assert.Equal(0, admin.TokenVersion);
    }

    [Fact]
    public async Task Seed_ResetPassword_TooLong_ChangesNothing()
    {
        await using var db = TestDbContextFactory.Create();
        await CreateSut(db).SeedAsync();

        var tooLong = "Aa1" + new string('x', LoginRequest.MaxPasswordLength);
        await CreateSut(db, password: tooLong, resetPassword: true).SeedAsync();

        Assert.Equal(new FakePasswordHasher().Hash("AdminPass123"), (await db.Users.AsNoTracking().SingleAsync()).PasswordHash);
    }

    [Fact]
    public async Task Seed_SkipsPasswordThatLoginWouldReject()
    {
        await using var db = TestDbContextFactory.Create();
        var tooLong = "Aa1" + new string('x', LoginRequest.MaxPasswordLength);

        await CreateSut(db, password: tooLong).SeedAsync();

        Assert.False(await db.Users.AnyAsync());
    }

    [Theory]
    [InlineData(null, "AdminPass123")]
    [InlineData("admin@example.com", null)]
    [InlineData("", "")]
    public async Task Seed_SkipsWhenCredentialsAreNotConfigured(string? email, string? password)
    {
        await using var db = TestDbContextFactory.Create();

        await CreateSut(db, email, password).SeedAsync();

        Assert.Empty(await db.Users.ToListAsync());
    }

    [Fact]
    public async Task Seed_DoesNotPromoteExistingRegularUser()
    {
        await using var db = TestDbContextFactory.Create();
        db.Users.Add(new User { FullName = "Normal", Email = "admin@example.com", PasswordHash = "x", Role = UserRole.User });
        await db.SaveChangesAsync();

        await CreateSut(db).SeedAsync();

        var user = await db.Users.SingleAsync();
        Assert.Equal(UserRole.User, user.Role);
    }
}
