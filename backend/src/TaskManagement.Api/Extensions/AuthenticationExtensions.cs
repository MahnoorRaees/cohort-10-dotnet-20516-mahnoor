using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using TaskManagement.Api.Data;
using TaskManagement.Api.Logging;
using TaskManagement.Api.Options;
using TaskManagement.Api.Realtime;
using TaskManagement.Api.Security;
using TaskManagement.Api.Services;

namespace TaskManagement.Api.Extensions;

public static class AuthenticationExtensions
{
    public const string AdminRole = "Admin";
    public const string UserRole = "User";

    /// <summary>Registers JWT bearer authentication and role-based authorization.</summary>
    public static IServiceCollection AddJwtAuthentication(this IServiceCollection services, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(configuration);

        services.AddOptions<JwtOptions>()
            .Bind(configuration.GetSection(JwtOptions.SectionName))
            .ValidateDataAnnotations()
            .ValidateOnStart();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();

        // Configure the bearer handler from the validated JwtOptions (no secrets in code).
        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<IOptions<JwtOptions>>((bearer, jwtOptions) =>
            {
                var jwt = jwtOptions.Value;
                bearer.MapInboundClaims = false;
                bearer.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = jwt.Issuer,
                    ValidateAudience = true,
                    ValidAudience = jwt.Audience,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromMinutes(1),
                    NameClaimType = AuthClaimTypes.Name,
                    RoleClaimType = AuthClaimTypes.Role,
                };

                // Reject tokens of deleted users, tokens issued before a password change, and stale roles.
                bearer.Events = new JwtBearerEvents
                {
                    // Browsers cannot set headers on a WebSocket, so the hub alone also accepts the token
                    // in the access_token query parameter. Every other endpoint still needs the header.
                    // The query string is not logged (Serilog logs the path only; Microsoft.AspNetCore.Hosting
                    // request logs are kept at Warning).
                    OnMessageReceived = context =>
                    {
                        if (context.HttpContext.Request.Path.StartsWithSegments(TaskHub.Path, StringComparison.OrdinalIgnoreCase)
                            && string.IsNullOrEmpty(context.Request.Headers.Authorization)
                            && context.Request.Query.TryGetValue("access_token", out var token)
                            && token.Count == 1
                            && !string.IsNullOrEmpty(token[0]))
                        {
                            context.Token = token[0];
                        }

                        return Task.CompletedTask;
                    },
                    OnTokenValidated = async context =>
                    {
                        var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                        if (context.Principal is null
                            || !await TokenRevocationValidator.IsTokenStillValidAsync(context.Principal, db, context.HttpContext.RequestAborted))
                        {
                            context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>()
                                .CreateLogger(nameof(TokenRevocationValidator))
                                .RevokedTokenRejected();
                            context.Fail("The access token has been revoked.");
                        }
                    },
                };
            });

        services.AddAuthorization();

        return services;
    }
}
