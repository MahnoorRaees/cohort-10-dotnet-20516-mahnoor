import { HubConnectionState, type HubConnection } from '@microsoft/signalr';

type Handler = (...args: unknown[]) => void;

/** A stand-in for the SignalR connection that tests drive by hand. */
export class FakeHubConnection {
  state: HubConnectionState = HubConnectionState.Disconnected;
  failStart = false;
  readonly handlers = new Map<string, Handler>();
  private reconnecting: Handler[] = [];
  private reconnected: Handler[] = [];
  private closed: Handler[] = [];

  on(method: string, handler: Handler) {
    this.handlers.set(method, handler);
  }
  onreconnecting(handler: Handler) {
    this.reconnecting.push(handler);
  }
  onreconnected(handler: Handler) {
    this.reconnected.push(handler);
  }
  onclose(handler: Handler) {
    this.closed.push(handler);
  }
  start(): Promise<void> {
    if (this.failStart) return Promise.reject(new Error('negotiate failed'));
    this.state = HubConnectionState.Connected;
    return Promise.resolve();
  }
  stop(): Promise<void> {
    this.state = HubConnectionState.Disconnected;
    return Promise.resolve();
  }

  /** The server pushes a message. */
  emit(method: string, ...args: unknown[]) {
    this.handlers.get(method)?.(...args);
  }
  dropAndReconnect() {
    this.state = HubConnectionState.Reconnecting;
    this.reconnecting.forEach((h) => h());
  }
  reconnect() {
    this.state = HubConnectionState.Connected;
    this.reconnected.forEach((h) => h());
  }
  close() {
    this.state = HubConnectionState.Disconnected;
    this.closed.forEach((h) => h());
  }
}

/** Every connection the app opened during the current test, newest last. */
export const fakeHubs: FakeHubConnection[] = [];

export function createFakeConnection(): HubConnection {
  const hub = new FakeHubConnection();
  fakeHubs.push(hub);
  return hub as unknown as HubConnection;
}
