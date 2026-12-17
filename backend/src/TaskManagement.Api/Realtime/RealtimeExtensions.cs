using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Connections;

namespace TaskManagement.Api.Realtime;

public static class RealtimeExtensions
{
    /// <summary>Registers SignalR and the services that push task changes to connected clients.</summary>
    public static IServiceCollection AddRealtime(this IServiceCollection services)
    {
        ArgumentNullException.ThrowIfNull(services);

        services.AddSignalR(options =>
        {
            // Clients never send hub messages, so anything bigger than a handshake is refused.
            options.MaximumReceiveMessageSize = 1024;
            options.EnableDetailedErrors = false;
        }).AddJsonProtocol(options => options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
        services.AddSingleton<IRealtimeConnections, RealtimeConnections>();
        services.AddSingleton<ITaskNotifier, SignalRTaskNotifier>();

        return services;
    }

    /// <summary>Maps the task hub. Requires an authenticated user (see <see cref="TaskHub"/>).</summary>
    public static IEndpointConventionBuilder MapRealtime(this IEndpointRouteBuilder endpoints)
    {
        ArgumentNullException.ThrowIfNull(endpoints);

        return endpoints.MapHub<TaskHub>(TaskHub.Path, options =>
        {
            // WebSockets, with long polling as the fallback. Server-sent events are left out:
            // they would keep the token in the URL for the whole connection.
            options.Transports = HttpTransportType.WebSockets | HttpTransportType.LongPolling;
            // A connection ends when its token expires, so an expired session cannot keep listening.
            options.CloseOnAuthenticationExpiration = true;
        });
    }
}
