using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using TaskManagement.Api.Realtime;

namespace TaskManagement.Tests.Realtime;

public sealed class RealtimeUnitTests
{
    private static Mock<HubCallerContext> Connection(string id)
    {
        var context = new Mock<HubCallerContext>();
        context.SetupGet(c => c.ConnectionId).Returns(id);
        return context;
    }

    [Fact]
    public void CloseAll_AbortsOnlyThatUsersConnections_Once()
    {
        var registry = new RealtimeConnections(NullLogger<RealtimeConnections>.Instance);
        var alicePhone = Connection("a1");
        var aliceLaptop = Connection("a2");
        var bob = Connection("b1");
        registry.Add(alicePhone.Object, 2);
        registry.Add(aliceLaptop.Object, 2);
        registry.Add(bob.Object, 3);

        Assert.Equal(2, registry.CloseAll(2));
        Assert.Equal(0, registry.CloseAll(2)); // already gone

        alicePhone.Verify(c => c.Abort(), Times.Once);
        aliceLaptop.Verify(c => c.Abort(), Times.Once);
        bob.Verify(c => c.Abort(), Times.Never);
    }

    [Fact]
    public void Remove_ForgetsTheConnection()
    {
        var registry = new RealtimeConnections(NullLogger<RealtimeConnections>.Instance);
        var connection = Connection("c1");
        registry.Add(connection.Object, 5);

        registry.Remove("c1");

        Assert.Equal(0, registry.CloseAll(5));
        connection.Verify(c => c.Abort(), Times.Never);
    }

    [Fact]
    public async Task Notifier_SendsToEachUserOnceAndToAdmins()
    {
        var proxy = new Mock<IClientProxy>();
        IReadOnlyList<string>? groups = null;
        var clients = new Mock<IHubClients>();
        clients.Setup(c => c.Groups(It.IsAny<IReadOnlyList<string>>()))
            .Callback<IReadOnlyList<string>>(g => groups = g)
            .Returns(proxy.Object);
        var hub = new Mock<IHubContext<TaskHub>>();
        hub.SetupGet(h => h.Clients).Returns(clients.Object);
        var notifier = new SignalRTaskNotifier(hub.Object, NullLogger<SignalRTaskNotifier>.Instance);

        await notifier.TaskChangedAsync(7, TaskChangeKind.Updated, [2, null, 2, 3]);

        Assert.Equal(["user:2", "user:3", TaskHub.AdminsGroup], groups);
        proxy.Verify(p => p.SendCoreAsync(
            TaskHub.TaskChangedMethod,
            It.Is<object?[]>(args => args.Length == 1 && Equals(args[0], new TaskChangedMessage(7, TaskChangeKind.Updated))),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Notifier_SwallowsSendFailures()
    {
        var clients = new Mock<IHubClients>();
        clients.Setup(c => c.Groups(It.IsAny<IReadOnlyList<string>>())).Throws(new InvalidOperationException("down"));
        var hub = new Mock<IHubContext<TaskHub>>();
        hub.SetupGet(h => h.Clients).Returns(clients.Object);
        var notifier = new SignalRTaskNotifier(hub.Object, NullLogger<SignalRTaskNotifier>.Instance);

        // The task change is already saved; a broken push must not turn the request into an error.
        var failure = await Record.ExceptionAsync(() => notifier.TaskChangedAsync(1, TaskChangeKind.Created, [1]));

        Assert.Null(failure);
    }

    [Fact]
    public void Constructors_RejectNull()
    {
        Assert.Throws<ArgumentNullException>(() => new RealtimeConnections(null!));
        Assert.Throws<ArgumentNullException>(() => new SignalRTaskNotifier(null!, NullLogger<SignalRTaskNotifier>.Instance));
        Assert.Throws<ArgumentNullException>(() => new SignalRTaskNotifier(Mock.Of<IHubContext<TaskHub>>(), null!));
    }
}
