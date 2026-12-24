// Which account this phone is sent notifications for (PROTOCOL.md section 12d, "Notifications"). The app says
// who is signed in and what token Apple gave, and this brings the server round to it: one call at a time,
// each kept until it has been answered, across launches.
//
// Two things it has to get right. A phone signed out with the network away must be forgotten later, though
// there is no session left by then. And a phone signed in again before that must not then be forgotten: what
// the last account owed is settled by the phone moving, and only once it has moved.

import CrossyProtocol
import Foundation

/// What became of telling the server something about this phone.
public enum DeviceOutcome: Sendable, Equatable {
    case done
    /// It will say the same next time.
    case refused
    /// Nothing is known, or not now. Worth sending again.
    case later
}

@available(iOS 17.0, macOS 14.0, *)
@MainActor
public final class PushRegistrar {
    /// Where the ledger is kept, beside the session and readable when that is: with the phone locked.
    public static let storeAccount = "push-device"

    public typealias Call = @MainActor (PushToken) async -> DeviceOutcome

    /// What the server may believe about this phone. Written down before each call, since one that was cut
    /// off may have landed.
    private struct Ledger: Codable, Equatable {
        /// It may send this phone an account's notifications by this token.
        var registered: PushToken?
        /// Tokens it has still to be told to forget.
        var owed: [PushToken] = []
    }

    private enum Step: Equatable {
        case register(PushToken)
        case forget(PushToken)
    }

    private let store: any KeychainStoring
    private let register: Call
    private let forget: Call
    private var ledger: Ledger {
        didSet { if ledger != oldValue { save() } }
    }
    /// The token to register for whoever is signed in. Nil once it is, and when nobody is.
    private var wanted: PushToken?
    /// Changes with who is signed in, so an answer to an earlier call is known for one.
    private var turn = 0
    private var work: Task<Void, Never>?
    /// Something changed while a call was out.
    private var isStale = false

    public init(store: any KeychainStoring, register: @escaping Call, forget: @escaping Call) {
        self.store = store
        self.register = register
        self.forget = forget
        let kept = try? store.read(account: Self.storeAccount)
        ledger = kept.flatMap { try? JSONDecoder().decode(Ledger.self, from: $0) } ?? Ledger()
    }

    private func save() {
        guard let data = try? JSONEncoder().encode(ledger) else { return }
        try? store.write(data, account: Self.storeAccount)
    }

    // MARK: - What the app says

    /// Somebody is signed in and has allowed notifications, and Apple gave this token. Said again on every
    /// launch.
    public func signedIn(token: PushToken) {
        turn += 1
        if let old = ledger.registered, old != token { owe(old) }
        wanted = token
        go()
    }

    /// Nobody is signed in, or whoever is does not want notifications. Safe to say again.
    public func signedOut() {
        turn += 1
        wanted = nil
        if let token = ledger.registered { owe(token) }
        go()
    }

    /// Send what is still to be sent: the app is in front again.
    public func again() { go() }

    /// Resolves when no call is out. For tests, and for the moment before the app is put to sleep.
    public func settled() async {
        while let work { await work.value }
    }

    private func owe(_ token: PushToken) {
        var next = ledger
        next.registered = nil
        if !next.owed.contains(token) { next.owed.append(token) }
        ledger = next
    }

    // MARK: - One call at a time

    private var next: Step? {
        // Registering first: it settles what is owed for the same phone.
        if let wanted { return .register(wanted) }
        return ledger.owed.first.map(Step.forget)
    }

    private func go() {
        isStale = true
        guard work == nil else { return }
        work = Task { [weak self] in
            while let self, self.isStale {
                self.isStale = false
                await self.sendAll()
            }
            self?.work = nil
        }
    }

    /// Until there is nothing to send, or a call says later.
    private func sendAll() async {
        while let step = next {
            let turn = turn
            switch step {
            case .register(let token):
                ledger.registered = token
                let outcome = await register(token)
                // Somebody signed out or in while it was out. What it settled is not theirs.
                guard turn == self.turn else { continue }
                switch outcome {
                case .done:
                    wanted = nil
                    ledger.owed.removeAll { $0 == token }
                case .refused:
                    // Whoever had this phone before still has it, for all that is known.
                    wanted = nil
                    owe(token)
                case .later: return
                }
            case .forget(let token):
                if await forget(token) == .later { return }
                ledger.owed.removeAll { $0 == token }
            }
        }
    }
}

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension CrossyAPIClient {
    /// `POST /devices`. The token is in the body: an address is written down on the way.
    public func registerDevice(
        _ token: PushToken, environment: LiveActivityEnvironment
    ) async -> DeviceOutcome {
        let body = RegisterDeviceRequest(token: token, environment: environment)
        return await tell(["devices"], body, signedIn: true)
    }

    /// `POST /devices/forget`. It asks as nobody: a phone is often signed out because it has no session.
    public func forgetDevice(_ token: PushToken) async -> DeviceOutcome {
        await tell(["devices", "forget"], ForgetDeviceRequest(token: token), signedIn: false)
    }

    private func tell(
        _ path: [String], _ body: some Encodable, signedIn: Bool
    ) async -> DeviceOutcome {
        do {
            let endpoint = Endpoint(
                method: "POST", path: path, body: try encode(body), signedIn: signedIn)
            try await sendNoContent(endpoint)
            return .done
        } catch CrossyAPIError.api(let status, _) where status == 400 || status == 403 {
            return .refused
        } catch {
            return .later
        }
    }
}
