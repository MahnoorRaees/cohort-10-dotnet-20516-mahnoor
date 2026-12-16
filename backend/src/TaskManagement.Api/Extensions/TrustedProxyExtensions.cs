using System.Net;
using Microsoft.AspNetCore.HttpOverrides;

namespace TaskManagement.Api.Extensions;

/// <summary>
/// Trusts <c>X-Forwarded-For</c> / <c>X-Forwarded-Proto</c> only from the reverse proxies listed in
/// <c>ReverseProxy:KnownProxies</c>. With the list empty (the default) the headers are ignored, so a
/// client cannot pick its own address, and therefore its own rate-limit bucket, by sending them.
/// </summary>
public static class TrustedProxyExtensions
{
    public const string KnownProxiesKey = "ReverseProxy:KnownProxies";

    /// <summary>Registers the trusted proxies. Returns true when there is at least one.</summary>
    public static bool AddTrustedProxies(this IServiceCollection services, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(configuration);

        var proxies = configuration.GetSection(KnownProxiesKey).Get<string[]>() ?? [];
        if (proxies.Length == 0)
        {
            return false;
        }

        var addresses = ParseProxies(proxies);
        services.Configure<ForwardedHeadersOptions>(options => Apply(options, addresses));
        return true;
    }

    /// <summary>Fails at startup on a value that is not an IP address, instead of trusting nothing silently.</summary>
    public static IReadOnlyList<IPAddress> ParseProxies(IEnumerable<string> values)
    {
        ArgumentNullException.ThrowIfNull(values);

        return values
            .Select(value => IPAddress.TryParse(value?.Trim(), out var address)
                ? address
                : throw new InvalidOperationException(
                    $"'{value}' in {KnownProxiesKey} is not an IP address. List the proxy's address, for example 10.0.0.5."))
            .ToList();
    }

    public static void Apply(ForwardedHeadersOptions options, IEnumerable<IPAddress> proxies)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(proxies);

        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        // Only the hop added by our own proxy is used; anything a client put before it is ignored.
        options.ForwardLimit = 1;
        // The defaults trust loopback; replace them with exactly the configured proxies.
        options.KnownProxies.Clear();
        options.KnownIPNetworks.Clear();
        foreach (var proxy in proxies)
        {
            options.KnownProxies.Add(proxy);
        }
    }
}
