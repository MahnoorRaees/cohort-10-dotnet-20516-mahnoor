using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using TaskManagement.Api.DTOs.Auth;
using TaskManagement.Api.DTOs.Categories;
using TaskManagement.Api.DTOs.Common;
using TaskManagement.Api.DTOs.Dashboard;
using TaskManagement.Api.DTOs.Tasks;
using TaskManagement.Api.DTOs.Users;
using TaskManagement.Api.Entities;

namespace TaskManagement.Tests.Integration;

[Collection(ApiTestGroup.Name)]
public sealed class TaskEndpointsTests
{
    private readonly ApiFactory _factory;

    public TaskEndpointsTests(ApiFactory factory)
    {
        _factory = factory ?? throw new ArgumentNullException(nameof(factory));
    }

    private static async Task<TaskDto> CreateTaskAsync(HttpClient client, CreateTaskRequest request)
    {
        var response = await client.PostAsJsonAsync("/api/tasks", request, ApiClient.Json);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.NotNull(response.Headers.Location);
        var task = await response.Content.ReadFromJsonAsync<TaskDto>(ApiClient.Json);
        Assert.NotNull(task);
        return task;
    }

    [Fact]
    public async Task TaskLifecycle_CreateReadUpdateStatusDelete()
    {
        var (client, auth) = await ApiClient.NewUserAsync(_factory);

        var created = await CreateTaskAsync(client, new CreateTaskRequest { Title = "Ship PR 3", Priority = TaskPriority.High });
        Assert.Equal("High", created.Priority);
        Assert.Equal(auth.User.Id, created.AssignedTo?.Id);

        var fetched = await client.GetFromJsonAsync<TaskDto>($"/api/tasks/{created.Id}", ApiClient.Json);
        Assert.Equal("Ship PR 3", fetched?.Title);

        var update = await client.PutAsJsonAsync($"/api/tasks/{created.Id}", new UpdateTaskRequest
        {
            Title = "Ship PR 3 today",
            Status = TaskItemStatus.InProgress,
            Priority = TaskPriority.Critical,
            AssignedToUserId = auth.User.Id,
        }, ApiClient.Json);
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);

        var status = await client.PatchAsJsonAsync($"/api/tasks/{created.Id}/status", new UpdateTaskStatusRequest { Status = TaskItemStatus.Completed }, ApiClient.Json);
        var completed = await status.Content.ReadFromJsonAsync<TaskDto>(ApiClient.Json);
        Assert.Equal("Completed", completed?.Status);
        Assert.NotNull(completed?.CompletedAt);

        var activity = await client.GetFromJsonAsync<List<ActivityDto>>($"/api/tasks/{created.Id}/activity", ApiClient.Json);
        Assert.True(activity?.Count >= 3);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/tasks/{created.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/tasks/{created.Id}")).StatusCode);
    }

    [Fact]
    public async Task EnumsAreSerializedAsStrings()
    {
        var (client, _) = await ApiClient.NewUserAsync(_factory);

        var response = await client.PostAsync("/api/tasks", JsonContent.Create(new { title = "Strings", priority = "Low" }));
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Contains("\"priority\":\"Low\"", body, StringComparison.Ordinal);
        Assert.Contains("\"status\":\"Pending\"", body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task AuthenticationAndAuthorizationErrors_HaveProblemDetailsBody()
    {
        using var anonymous = _factory.CreateClient();
        var (user, _) = await ApiClient.NewUserAsync(_factory);

        await AssertProblemAsync(await anonymous.GetAsync("/api/tasks"), HttpStatusCode.Unauthorized);
        await AssertProblemAsync(await user.GetAsync("/api/users"), HttpStatusCode.Forbidden);
        await AssertProblemAsync(await user.GetAsync("/api/does-not-exist"), HttpStatusCode.NotFound);

        // Also when the client asks for HTML.
        using var htmlRequest = new HttpRequestMessage(HttpMethod.Get, "/api/tasks");
        htmlRequest.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/html"));
        await AssertProblemAsync(await anonymous.SendAsync(htmlRequest), HttpStatusCode.Unauthorized);
    }

    private static async Task AssertProblemAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        Assert.Equal(expected, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.NotNull(problem);
        Assert.Equal((int)expected, problem.Status);
    }

    [Fact]
    public async Task OtherUsersTask_Returns404_AndIsNotListed()
    {
        var (owner, _) = await ApiClient.NewUserAsync(_factory);
        var (stranger, _) = await ApiClient.NewUserAsync(_factory);
        var task = await CreateTaskAsync(owner, new CreateTaskRequest { Title = "Private" });

        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/tasks/{task.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync($"/api/tasks/{task.Id}")).StatusCode);

        var list = await stranger.GetFromJsonAsync<PagedResult<TaskDto>>("/api/tasks", ApiClient.Json);
        Assert.NotNull(list);
        Assert.DoesNotContain(list.Items, t => t.Id == task.Id);
    }

    [Fact]
    public async Task Admin_AssignsTaskToUser_WhoCanChangeStatusButNotEdit()
    {
        var (admin, _) = await ApiClient.AdminAsync(_factory);
        var (user, userAuth) = await ApiClient.NewUserAsync(_factory);

        var task = await CreateTaskAsync(admin, new CreateTaskRequest { Title = "For the user", AssignedToUserId = userAuth.User.Id });

        var seen = await user.GetFromJsonAsync<TaskDto>($"/api/tasks/{task.Id}", ApiClient.Json);
        Assert.Equal(new TaskPermissionsDto(CanEdit: false, CanChangeStatus: true, CanDelete: false), seen?.Permissions);

        var status = await user.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new UpdateTaskStatusRequest { Status = TaskItemStatus.InProgress }, ApiClient.Json);
        Assert.Equal(HttpStatusCode.OK, status.StatusCode);

        var delete = await user.DeleteAsync($"/api/tasks/{task.Id}");
        Assert.Equal(HttpStatusCode.Forbidden, delete.StatusCode);
        Assert.Equal("application/problem+json", delete.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task RegularUser_CannotAssignToSomeoneElse()
    {
        var (user, _) = await ApiClient.NewUserAsync(_factory);
        var (other, otherAuth) = await ApiClient.NewUserAsync(_factory);
        other.Dispose();

        var response = await user.PostAsJsonAsync("/api/tasks", new CreateTaskRequest { Title = "Sneaky", AssignedToUserId = otherAuth.User.Id }, ApiClient.Json);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Theory]
    [InlineData("/api/tasks?pageSize=0")]
    [InlineData("/api/tasks?pageSize=101")]
    [InlineData("/api/tasks?status=Unknown")]
    [InlineData("/api/tasks?dueFrom=2030-01-10&dueTo=2030-01-01")]
    public async Task InvalidQueries_Return400(string url)
    {
        var (client, _) = await ApiClient.NewUserAsync(_factory);

        var response = await client.GetAsync(new Uri(url, UriKind.Relative));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task CreateTask_InvalidBody_ReturnsValidationProblem()
    {
        var (client, _) = await ApiClient.NewUserAsync(_factory);

        var response = await client.PostAsJsonAsync("/api/tasks", new CreateTaskRequest { Title = "ab" }, ApiClient.Json);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.NotNull(problem);
        Assert.Contains("Title", problem.Errors.Keys);
    }

    [Fact]
    public async Task UpdateTask_WithoutStatusOrPriority_Is400_AndChangesNothing()
    {
        var (client, _) = await ApiClient.NewUserAsync(_factory);
        var task = await CreateTaskAsync(client, new CreateTaskRequest { Title = "Keep my status", Priority = TaskPriority.High });
        var started = await client.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { status = "InProgress" });
        started.EnsureSuccessStatusCode();

        // A PUT replaces every field; leaving these out must not reset them to Pending / Low.
        var response = await client.PutAsJsonAsync($"/api/tasks/{task.Id}", new { title = "Keep my status" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var current = await client.GetFromJsonAsync<TaskDto>($"/api/tasks/{task.Id}", ApiClient.Json);
        Assert.NotNull(current);
        Assert.Equal("InProgress", current.Status);
        Assert.Equal("High", current.Priority);
    }

    [Fact]
    public async Task Dashboard_ReturnsScopeForUserAndAdmin()
    {
        var (user, _) = await ApiClient.NewUserAsync(_factory);
        await CreateTaskAsync(user, new CreateTaskRequest { Title = "Count me" });
        var (admin, _) = await ApiClient.AdminAsync(_factory);

        var mine = await user.GetFromJsonAsync<DashboardStatsDto>("/api/dashboard/stats", ApiClient.Json);
        var all = await admin.GetFromJsonAsync<DashboardStatsDto>("/api/dashboard/stats", ApiClient.Json);

        Assert.Equal("Mine", mine?.Scope);
        Assert.Equal(1, mine?.Total);
        Assert.Equal("All", all?.Scope);
        Assert.True(all?.Total >= 1);
    }

    [Fact]
    public async Task AdminOverview_OnlyForAdmin()
    {
        var (user, _) = await ApiClient.NewUserAsync(_factory);
        var (admin, _) = await ApiClient.AdminAsync(_factory);

        Assert.Equal(HttpStatusCode.Forbidden, (await user.GetAsync("/api/dashboard/admin")).StatusCode);

        var overview = await admin.GetFromJsonAsync<AdminOverviewDto>("/api/dashboard/admin", ApiClient.Json);
        Assert.NotNull(overview);
        Assert.True(overview.Users.Admins >= 1);
        Assert.True(overview.Users.Total >= 2);
    }

    [Fact]
    public async Task MyOverview_ShowsTheCallersOwnWork()
    {
        var (user, auth) = await ApiClient.NewUserAsync(_factory);
        var task = await CreateTaskAsync(user, new CreateTaskRequest { Title = "Up next for me" });

        var overview = await user.GetFromJsonAsync<MyOverviewDto>("/api/dashboard/me", ApiClient.Json);

        Assert.NotNull(overview);
        Assert.Equal(1, overview.AssignedToMeOpen);
        Assert.Equal(task.Id, Assert.Single(overview.UpNext).Id);
        var created = Assert.Single(overview.RecentActivity, a => a.Action == "Created");
        Assert.Equal(auth.User.Id, created.User?.Id);
    }

    [Fact]
    public async Task Export_ReturnsOnlyTheCallersTasks_AsACsvFile()
    {
        var (owner, _) = await ApiClient.NewUserAsync(_factory);
        var (other, _) = await ApiClient.NewUserAsync(_factory);
        await CreateTaskAsync(owner, new CreateTaskRequest { Title = "=Exported, safely" });
        await CreateTaskAsync(other, new CreateTaskRequest { Title = "Someone else's" });

        var response = await owner.GetAsync("/api/tasks/export?sortBy=Title&sortDirection=Asc");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/csv", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("attachment", response.Content.Headers.ContentDisposition?.DispositionType);
        Assert.StartsWith("tasks-", response.Content.Headers.ContentDisposition?.FileNameStar ?? response.Content.Headers.ContentDisposition?.FileName, StringComparison.Ordinal);
        Assert.Equal("false", Assert.Single(response.Headers.GetValues("X-Export-Truncated")));

        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);
        var csv = System.Text.Encoding.UTF8.GetString(bytes[3..]);
        Assert.StartsWith("Id,Title,Description,Status,Priority,DueDate,Category,AssignedTo,CreatedBy,CreatedAtUtc,CompletedAtUtc\r\n", csv, StringComparison.Ordinal);
        Assert.Contains("\"'=Exported, safely\"", csv, StringComparison.Ordinal);
        Assert.DoesNotContain("Someone else's", csv, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Export_InvalidFilter_Returns400()
    {
        var (client, _) = await ApiClient.NewUserAsync(_factory);

        var response = await client.GetAsync("/api/tasks/export?dueFrom=2027-02-01&dueTo=2027-01-01");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Categories_AnyoneCanRead_OnlyAdminCanWrite()
    {
        var (user, _) = await ApiClient.NewUserAsync(_factory);
        var (admin, _) = await ApiClient.AdminAsync(_factory);
        var name = $"Cat-{Guid.NewGuid():N}"[..20];

        var forbidden = await user.PostAsJsonAsync("/api/categories", new SaveCategoryRequest { Name = name });
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);

        var created = await admin.PostAsJsonAsync("/api/categories", new SaveCategoryRequest { Name = name });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var category = await created.Content.ReadFromJsonAsync<CategoryDto>();
        Assert.NotNull(category);

        var duplicate = await admin.PostAsJsonAsync("/api/categories", new SaveCategoryRequest { Name = name.ToUpperInvariant() });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);

        var list = await user.GetFromJsonAsync<List<CategoryDto>>("/api/categories");
        Assert.NotNull(list);
        Assert.Contains(list, c => c.Id == category.Id);

        var renamed = await admin.PutAsJsonAsync($"/api/categories/{category.Id}", new SaveCategoryRequest { Name = name + "x" });
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/categories/{category.Id}")).StatusCode);
    }

    [Fact]
    public async Task ChangePassword_RevokesOldToken()
    {
        var (client, auth) = await ApiClient.NewUserAsync(_factory);
        var oldToken = auth.Token;

        var change = await client.PostAsJsonAsync("/api/users/me/password", new ChangePasswordRequest
        {
            CurrentPassword = "Password123",
            NewPassword = "NewPassword456",
        });
        Assert.Equal(HttpStatusCode.OK, change.StatusCode);
        var fresh = await change.Content.ReadFromJsonAsync<AuthResponse>();
        Assert.NotNull(fresh);

        using var withOld = new HttpRequestMessage(HttpMethod.Get, "/api/users/me");
        withOld.Headers.Authorization = new AuthenticationHeaderValue("Bearer", oldToken);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(withOld)).StatusCode);

        using var withNew = new HttpRequestMessage(HttpMethod.Get, "/api/users/me");
        withNew.Headers.Authorization = new AuthenticationHeaderValue("Bearer", fresh.Token);
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(withNew)).StatusCode);
    }

    [Fact]
    public async Task UpdateProfile_ChangesName()
    {
        var (client, _) = await ApiClient.NewUserAsync(_factory);

        var response = await client.PutAsJsonAsync("/api/users/me", new UpdateProfileRequest { FullName = "Renamed User" });

        Assert.Equal("Renamed User", (await response.Content.ReadFromJsonAsync<UserDto>())?.FullName);
    }

    [Fact]
    public async Task Admin_DeletesUser_WhoseTokenStopsWorking()
    {
        var (admin, _) = await ApiClient.AdminAsync(_factory);
        var (user, userAuth) = await ApiClient.NewUserAsync(_factory);

        var forbidden = await user.GetAsync("/api/users");
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);

        var users = await admin.GetFromJsonAsync<List<UserDto>>($"/api/users?search={userAuth.User.Email}");
        Assert.NotNull(users);
        Assert.Equal(userAuth.User.Id, Assert.Single(users).Id);

        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/users/{userAuth.User.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await user.GetAsync("/api/users/me")).StatusCode);
    }

    [Theory]
    [InlineData("/api/tasks")]
    [InlineData("/api/dashboard/stats")]
    [InlineData("/api/dashboard/admin")]
    [InlineData("/api/dashboard/me")]
    [InlineData("/api/tasks/export")]
    [InlineData("/api/categories")]
    public async Task ProtectedEndpoints_WithoutToken_Return401(string url)
    {
        using var client = _factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(new Uri(url, UriKind.Relative))).StatusCode);
    }
}
