// The connection driver (AD-6): dial, run the store's mailbox over the socket, sleep
// the policy's delay, redial. Every number it acts on is the store's decision: delays
// come from `GameStore.nextReconnectDelaySeconds()` (the §7 walk with the policy's
// injected jitter), survival is reported back through `connectionSurvived(seconds:)`
// so the schedule resets, and the heartbeat interval is
// `ReconnectPolicy.heartbeatIntervalSeconds` (PROTOCOL.md §5, §9). The driver decides
// nothing the policy does not dictate; it only sleeps, jitters, and dials.

import CrossyProtocol
import CrossyStore
import Foundation

/// Why the driver stopped dialling. A lost connection is not among them: that is dialled for ever.
public enum SessionEnd: Equatable, Sendable {
    /// Torn down by its owner, or signed out.
    case stopped
    /// The room's host removed this person. Told as it happened (`kicked`), or by the first dial
    /// afterwards (`DENIED`) when the phone was asleep.
    case removed
    /// The server's answer to this account and this build, whenever it is asked (PROTOCOL.md §11).
    case refused(ErrorCode)
}

/// Owns the retry loop for one game connection. `@MainActor` because everything it
/// coordinates with (the store's policy and mailbox) is; the sleeps are suspensions,
/// never main-thread blocks, and the socket work happens inside the transport's own
/// actor (AD-3).
@available(iOS 17.0, macOS 14.0, *)
@MainActor
public final class SessionDriver {
    private let store: GameStore
    private let clock: any SessionClock
    private let makeTransport: () -> any Transport
    private let onReconnectScheduled: (@MainActor (Date) -> Void)?

    /// `makeTransport` mints one transport per attempt (Ports.swift: one value, one
    /// connection attempt), so every redial is a fresh dial with a fresh token.
    ///
    /// `onReconnectScheduled` fires as each backoff sleep begins, with the wall-clock
    /// instant the next dial is due (now plus the policy delay the store just decided).
    /// The composition root feeds it to `RoomChromeModel.reconnectRetryAt` for the
    /// quiet countdown (DESIGN.md §8). The store owns the delay (AD-6); the driver owns
    /// the clock, so the deadline is computed here and never in the store, which holds
    /// no clock. Nil by default: previews and vector tests want no deadline.
    public init(
        store: GameStore,
        clock: any SessionClock = ContinuousSessionClock(),
        onReconnectScheduled: (@MainActor (Date) -> Void)? = nil,
        makeTransport: @escaping () -> any Transport
    ) {
        self.store = store
        self.clock = clock
        self.onReconnectScheduled = onReconnectScheduled
        self.makeTransport = makeTransport
    }

    /// The loop: dial immediately, run the store's mailbox until the inbound stream
    /// finishes (the drop, PROTOCOL.md §7), report survival, sleep the policy's next
    /// delay, redial. Returns on task cancellation (deliberate teardown, closing the
    /// live socket with 1000), when the token provider says signed out (the web
    /// transport's stop-not-busy-loop posture, mirrored), or when the server's refusal is
    /// one that asking again cannot change.
    @discardableResult
    public func run() async -> SessionEnd {
        while !Task.isCancelled {
            let transport = makeTransport()
            do {
                try await transport.connect()
            } catch is CancellationError {
                return .stopped
            } catch WebSocketTransportError.signedOut {
                // Signed out: stop rather than hammer hellos the server would refuse
                // with UNAUTHORIZED. A fresh sign-in starts a new driver.
                return .stopped
            } catch {
                // The attempt never opened, so it never reports survival: a failed
                // dial must not reset the walk, or a long outage would busy-loop at
                // 0 s against a dead server (the web onclose guard, mirrored).
                guard await backoffSleep() else { return .stopped }
                continue
            }

            let openedAt = clock.now()
            let heartbeat = Task { await self.pumpHeartbeat() }
            // Returns when the inbound stream finishes: the drop signal (Ports.swift).
            await store.run(transport)
            heartbeat.cancel()
            // The duration arrives at the store as data; 30 s or more resets the
            // schedule there, never here (PROTOCOL.md §7; AD-6).
            store.connectionSurvived(seconds: clock.now() - openedAt)

            if Task.isCancelled {
                await transport.close()  // deliberate teardown: 1000 (PROTOCOL.md §2)
                return .stopped
            }
            switch store.parting {
            case .removed: return .removed
            case .refused(.denied): return .removed
            case .refused(let code) where code.isFinalRefusal: return .refused(code)
            case .refused, nil: break
            }
            guard await backoffSleep() else { return .stopped }
        }
        return .stopped
    }

    /// Consume one policy delay and sleep it. False means the sleep was cancelled:
    /// a deliberate stop, so the caller returns instead of redialing. The retry
    /// deadline is published as the sleep begins (now plus the delay), so the
    /// countdown chrome reads a stable instant, not a shrinking duration.
    private func backoffSleep() async -> Bool {
        let seconds = store.nextReconnectDelaySeconds()
        onReconnectScheduled?(Date.now.addingTimeInterval(seconds))
        do {
            try await clock.sleep(seconds: seconds)
            return true
        } catch {
            return false
        }
    }

    /// Heartbeat every 15 s while the socket is live (PROTOCOL.md §5, §9). The
    /// interval is the policy's number; the frame goes through the store so the one
    /// ordered outbound path holds. Cancelled with the connection.
    private func pumpHeartbeat() async {
        while !Task.isCancelled {
            do {
                try await clock.sleep(seconds: ReconnectPolicy.heartbeatIntervalSeconds)
            } catch {
                return
            }
            store.heartbeat()
        }
    }
}
