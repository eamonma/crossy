// The seat's socket (PROTOCOL.md §2, §12b): the store's transport for a paired TV. It opens
// `wss://{session-host}/games/{gameId}/ws`, says `hello {protocolVersion, seat}` with the seat's
// token in the frame (never the URL), and decodes the seat's stream with `decodeSeatServerMessage`.
// The store reads a member's stream, so the seat's `welcome` reaches it as what it is to the TV: a
// snapshot (`sync`). The store then holds no self user id, and nobody in the room is "you".
//
// How the socket ends decides what the TV does (§2 close codes, §12b):
//
//   a fatal error, or 1008   revoked, expired, or not this room's: forget the seat, pair again
//   1013                     no member in the room for a while, or a busy address: keep the seat
//                            and the last board, and say hello again in 60 s
//   4001                     opened elsewhere: another screen of this seat took over; stop
//   anything else            a drop: reconnect on the member's backoff (§7)
import {
  PROTOCOL_VERSION,
  SEAT_EVICTED_CLOSE_CODE,
  SEAT_IDLE_CLOSE_CODE,
  SEAT_IDLE_RETRY_MS,
  decodeSeatServerMessage,
  encode,
} from "@crossy/protocol";
import type { ClientMessage, ServerMessage } from "@crossy/protocol";
import { BackoffSchedule } from "../../net/backoff";
import type { GameTransport } from "../../store/transport";

const HEARTBEAT_MS = 15_000; // PROTOCOL.md §9, §12b
const FATAL_CLOSE = 1008;
const OPEN = 1;

/** Why the seat's socket ended for good. */
export type SeatEnd = "forget" | "elsewhere";

export interface SeatTransportOptions {
  readonly url: string;
  readonly token: string;
  /** A decoded frame, as the store reads it. */
  onMessage(message: ServerMessage): void;
  /** The socket dropped and will be tried again. */
  onConnectionLost(): void;
  /** The seat is done on this screen: forget it, or another screen took over. */
  onEnded(end: SeatEnd): void;
  /** True on 1013 (waiting to be let back in), false once the room welcomes the seat again. */
  onIdle?(waiting: boolean): void;
  createSocket?(url: string): WebSocket;
  random?(): number;
}

export class SeatTransport implements GameTransport {
  private readonly o: SeatTransportOptions;
  private readonly schedule: BackoffSchedule;
  private socket: WebSocket | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private openedAt = 0;
  private fatal = false;
  private idle = false;
  private stopped = false;

  constructor(options: SeatTransportOptions) {
    this.o = options;
    this.schedule = new BackoffSchedule(options.random);
  }

  connect(): void {
    this.stopped = false;
    this.fatal = false;
    const create = this.o.createSocket ?? ((url) => new WebSocket(url));
    const socket = create(this.o.url);
    this.socket = socket;

    socket.onopen = () => {
      if (socket !== this.socket) return;
      this.openedAt = Date.now();
      socket.send(
        encode({
          type: "hello",
          protocolVersion: PROTOCOL_VERSION,
          seat: this.o.token,
        }),
      );
      this.heartbeat = setInterval(
        () => this.send({ type: "heartbeat" }),
        HEARTBEAT_MS,
      );
    };

    socket.onmessage = (event: MessageEvent) => {
      if (socket !== this.socket) return;
      let raw: unknown;
      try {
        raw = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const decoded = decodeSeatServerMessage(raw);
      if (!decoded.ok) {
        // Unknown notice types are ignored (PROTOCOL.md §3). The frame is never logged: a seat's
        // stream is the room's, and the detail says enough.
        console.warn(`crossy: tv dropped a frame (${decoded.error.detail})`);
        return;
      }
      const m = decoded.value;
      if (m.type === "welcome") {
        if (this.idle) {
          this.idle = false;
          this.o.onIdle?.(false);
        }
        this.o.onMessage({ type: "sync", board: m.board });
        return;
      }
      if (m.type === "error" && m.fatal) this.fatal = true;
      this.o.onMessage(m);
    };

    socket.onclose = (event: CloseEvent) => {
      if (socket !== this.socket) return;
      this.stopHeartbeat();
      this.socket = null;
      console.info(`crossy: tv socket closed code=${event.code}`);
      if (this.stopped) return;
      if (this.fatal || event.code === FATAL_CLOSE) {
        this.stopped = true;
        this.o.onEnded("forget");
        return;
      }
      if (event.code === SEAT_EVICTED_CLOSE_CODE) {
        this.stopped = true;
        this.o.onEnded("elsewhere");
        return;
      }
      this.o.onConnectionLost();
      if (event.code === SEAT_IDLE_CLOSE_CODE) {
        if (!this.idle) {
          this.idle = true;
          this.o.onIdle?.(true);
        }
        this.openedAt = 0;
        this.retry = setTimeout(() => this.connect(), SEAT_IDLE_RETRY_MS);
        return;
      }
      if (this.openedAt > 0) {
        this.schedule.connectionSurvived(Date.now() - this.openedAt);
        this.openedAt = 0;
      }
      this.retry = setTimeout(
        () => this.connect(),
        this.schedule.nextDelayMs(),
      );
    };
  }

  /** Best effort, as a member's: with no open socket the frame drops. The TV sends only cues,
   * heartbeats and the store's own `requestSync`. */
  send(message: ClientMessage): void {
    if (this.socket === null || this.socket.readyState !== OPEN) return;
    this.socket.send(encode(message));
  }

  /** Deliberate teardown: no reconnect. */
  close(): void {
    this.stopped = true;
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
    this.stopHeartbeat();
    const s = this.socket;
    this.socket = null;
    s?.close(1000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeat !== null) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }
}
