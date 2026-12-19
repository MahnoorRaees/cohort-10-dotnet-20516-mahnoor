using System.Globalization;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;
using Serilog;
using TaskManagement.Api.Controllers;
using TaskManagement.Api.Data;
using TaskManagement.Api.Extensions;
using TaskManagement.Api.Middleware;
using TaskManagement.Api.Options;
using TaskManagement.Api.Realtime;
using TaskManagement.Api.Security;
using TaskManagement.Api.Services;

// Bootstrap logger: catches errors that happen before the host is fully built.
Log.Logger = new LoggerConfiguration()
    .WriteTo.Console(formatProvider: CultureInfo.InvariantCulture)
    .CreateBootstrapLogger();

try
{
    var builder = WebApplication.CreateBuilder(args);

    // Don't advertise the web server in a "Server" response header.
    builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);

    // Serilog reads its sinks/levels from the "Serilog" section of appsettings.json.
    builder.Host.UseSerilog((context, services, configuration) => configuration
        .ReadFrom.Configuration(context.Configuration)
        .ReadFrom.Services(services)
        .Enrich.FromLogContext());

    // EF Core + SQL Server. The connection string lives in configuration, not in code.
    var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
        ?? throw new InvalidOperationException("Connection string 'DefaultConnection' is not configured.");
    builder.Services.AddDbContext<AppDbContext>(options => options.UseSqlServer(connectionString));

    // Authentication (JWT) + authorization (Admin / User roles).
    builder.Services.AddJwtAuthentication(builder.Configuration);
    builder.Services.AddAuthRateLimiting(builder.Configuration);
    var behindReverseProxy = builder.Services.AddTrustedProxies(builder.Configuration);
    builder.Services.Configure<AdminSeedOptions>(builder.Configuration.GetSection(AdminSeedOptions.SectionName));

    // Application services (dependency injection).
    builder.Services.AddSingleton(TimeProvider.System);
    builder.Services.AddSingleton<IPasswordHasher, BCryptPasswordHasher>();
    builder.Services.AddScoped<ITokenService, JwtTokenService>();
    builder.Services.AddScoped<IAuthService, AuthService>();
    builder.Services.AddScoped<IUserService, UserService>();
    builder.Services.AddScoped<ITaskService, TaskService>();
    builder.Services.AddScoped<IDashboardService, DashboardService>();
    builder.Services.AddScoped<ICategoryService, CategoryService>();
    builder.Services.AddHttpContextAccessor();
    builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
    builder.Services.AddScoped<AdminSeeder>();
    builder.Services.AddRealtime();

    // Health checks: "live" = process is up, "ready" = database is reachable (used by Docker).
    builder.Services.AddHealthChecks()
        .AddDbContextCheck<AppDbContext>("database", tags: ["ready"]);

    // Enums travel as readable strings ("InProgress") in both directions.
    builder.Services.AddControllers()
        .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
    builder.Services.AddOpenApi();

    // Global exception handling -> ProblemDetails JSON responses.
    builder.Services.AddProblemDetails();
    builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

    // Allow the React dev server to call the API.
    var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
    builder.Services.AddCors(options => options.AddPolicy("Frontend", policy => policy
        .WithOrigins(allowedOrigins)
        .WithMethods("GET", "POST", "PUT", "PATCH", "DELETE")
        .WithHeaders("Authorization", "Content-Type", "X-Requested-With", "X-SignalR-User-Agent")
        .WithExposedHeaders("Location", "Retry-After", "Content-Disposition", TasksController.ExportTruncatedHeader)));

    var app = builder.Build();

    await app.InitializeDatabaseAsync();

    // First, so the rate limiter, HTTPS redirection and logs see the real client address and scheme.
    if (behindReverseProxy)
    {
        app.UseForwardedHeaders();
    }

    // Request logging wraps the exception handler, so it records the FINAL status code
    // (e.g. 401/404 from a handled AppException) instead of seeing the raw exception as a 500.
    app.UseSerilogRequestLogging();
    app.UseMiddleware<SecurityHeadersMiddleware>();
    app.UseExceptionHandler();
    // Responses that end with an error status but no body (401/403 from authentication and
    // authorization, 404 for unknown routes) also get a ProblemDetails body. It is written as
    // application/problem+json whatever the Accept header says (also for Accept: text/html).
    app.UseStatusCodePages(async statusCodeContext =>
    {
        var httpContext = statusCodeContext.HttpContext;
        var problem = new ProblemDetails
        {
            Status = httpContext.Response.StatusCode,
            Title = ReasonPhrases.GetReasonPhrase(httpContext.Response.StatusCode),
            Instance = httpContext.Request.Path,
        };
        problem.Extensions["traceId"] = httpContext.TraceIdentifier;
        await Results.Problem(problem).ExecuteAsync(httpContext);
    });

    if (app.Environment.IsDevelopment())
    {
        app.MapOpenApi();
        app.MapScalarApiReference(); // API explorer UI at /scalar
    }

    else
    {
        app.UseHsts(); // browsers must only use HTTPS for this host from now on
    }

    // Disabled inside Docker, where TLS is terminated outside the container.
    if (app.Configuration.GetValue("UseHttpsRedirection", true))
    {
        app.UseHttpsRedirection();
    }
    app.UseCors("Frontend");
    app.UseRateLimiter();
    app.UseAuthentication();
    app.UseAuthorization();
    app.MapControllers();
    app.MapRealtime();
    app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
    app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });

    // Kept for monitors that still poll the original endpoint; same JSON as before. Prefer /health/live.
    app.MapGet("/api/health", (TimeProvider time) => Results.Ok(new { status = "Healthy", timeUtc = time.GetUtcNow().UtcDateTime }))
        .ExcludeFromDescription();

    await app.RunAsync();
}
catch (Exception ex) when (ex is not HostAbortedException)
{
    Log.Fatal(ex, "Application terminated unexpectedly");
    Environment.ExitCode = 1;
}
finally
{
    await Log.CloseAndFlushAsync();
}
