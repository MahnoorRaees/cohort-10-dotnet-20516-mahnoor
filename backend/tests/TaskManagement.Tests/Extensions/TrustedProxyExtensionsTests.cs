using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TaskManagement.Api.Extensions;

namespace TaskManagement.Tests.Extensions;

public sealed class TrustedProxyExtensionsTests
{
    private static readonly IPAddress Proxy = IPAddress.Parse("10.0.0.5");

    private static IConfiguration Config(params string[] proxies) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(proxies.Select((p, i) =>
                new KeyValuePair<string, string?>($"{TrustedProxyExtensions.KnownProxiesKey}:{i}", p)))
            .Build();

    /// <summary>Runs the real ForwardedHeadersMiddleware with our options and returns the client address it settles on.</summary>
    private static async Task<HttpContext> RunAsync(IPAddress remote, string forwardedFor)
    {
        var options = new ForwardedHeadersOptions();
        TrustedProxyExtensions.Apply(options, [Proxy]);
        var middleware = new ForwardedHeadersMiddleware(_ => Task.CompletedTask, NullLoggerFactory.Instance, Options.Create(options));

        var context = new DefaultHttpContext();
        context.Request.Scheme = "http";
        context.Connection.RemoteIpAddress = remote;
        context.Request.Headers["X-Forwarded-For"] = forwardedFor;
        context.Request.Headers["X-Forwarded-Proto"] = "https";
        await middleware.Invoke(context);
        return context;
    }

    [Fact]
    public void NoProxiesConfigured_TrustsNothing()
    {
        Assert.False(new ServiceCollection().AddTrustedProxies(Config()));
    }

    [Fact]
    public void ProxiesConfigured_AreRegistered()
    {
        var services = new ServiceCollection();

        Assert.True(services.AddTrustedProxies(Config("10.0.0.5", " 2001:db8::1 ")));

        var options = services.BuildServiceProvider().GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;
        Assert.Equal([Proxy, IPAddress.Parse("2001:db8::1")], options.KnownProxies);
        Assert.Empty(options.KnownIPNetworks);
        Assert.Equal(1, options.ForwardLimit);
    }

    [Fact]
    public void ProxyThatIsNotAnAddress_FailsAtStartup()
    {
        var error = Assert.Throws<InvalidOperationException>(() => new ServiceCollection().AddTrustedProxies(Config("proxy.local")));
        Assert.Contains("proxy.local", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task FromTheTrustedProxy_TheForwardedClientAddressIsUsed()
    {
        var context = await RunAsync(Proxy, "203.0.113.7");

        Assert.Equal(IPAddress.Parse("203.0.113.7"), context.Connection.RemoteIpAddress);
        Assert.Equal("https", context.Request.Scheme);
    }

    [Fact]
    public async Task FromAnyoneElse_ForwardedHeadersAreIgnored()
    {
        var stranger = IPAddress.Parse("198.51.100.9");

        var context = await RunAsync(stranger, "203.0.113.7");

        Assert.Equal(stranger, context.Connection.RemoteIpAddress);
        Assert.Equal("http", context.Request.Scheme);
    }

    [Fact]
    public async Task AddressesAClientPutInFrontOfTheProxysHop_AreIgnored()
    {
        // The client forged "1.2.3.4"; our proxy appended the address it really saw.
        var context = await RunAsync(Proxy, "1.2.3.4, 203.0.113.7");

        Assert.Equal(IPAddress.Parse("203.0.113.7"), context.Connection.RemoteIpAddress);
    }
}
