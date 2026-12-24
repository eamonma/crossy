import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyAPI

// Which account this phone is sent notifications for (PROTOCOL.md section 12d, "Notifications"). A phone
// that is signed out must go quiet though the network was away when it signed out, and a phone that has
// been signed in again must not be made quiet by what the last account still owed.

@available(iOS 17.0, macOS 14.0, *)
@MainActor
final class PushRegistrarTests: XCTestCase {
    private let one = PushToken(Data(repeating: 1, count: 32))
    private let two = PushToken(Data(repeating: 2, count: 32))

    /// The server, by whose session each call is made. It remembers what a phone was last told.
    @MainActor
    private final class Server {
        var account = "maya"
        var isAway = false
        var refuses = false
        var calls: [String] = []
        /// Whose notifications each phone is sent.
        var phones: [PushToken: String] = [:]
        /// Holds the next call until it is let go.
        var hold: CheckedContinuation<Void, Never>?
        var holdsNext = false

        private func wait() async {
            guard holdsNext else { return }
            holdsNext = false
            await withCheckedContinuation { hold = $0 }
        }
        func letGo() {
            hold?.resume()
            hold = nil
        }
        func register(_ token: PushToken) async -> DeviceOutcome {
            let who = account
            calls.append("register \(token.hex.prefix(2)) \(who)")
            await wait()
            if isAway { return .later }
            if refuses { return .refused }
            phones[token] = who
            return .done
        }
        func forget(_ token: PushToken) async -> DeviceOutcome {
            calls.append("forget \(token.hex.prefix(2))")
            await wait()
            if isAway { return .later }
            phones[token] = nil
            return .done
        }
    }

    private let server = Server()
    private let store = InMemoryKeychain()

    /// The app, or the app again after it was closed: only the store is the same.
    private func launch() -> PushRegistrar {
        PushRegistrar(
            store: store, register: { [server] in await server.register($0) },
            forget: { [server] in await server.forget($0) })
    }

    func test_signedInWithAToken_theAccountHasThisPhone_onEveryLaunch() async {
        for _ in 0..<2 {
            let push = launch()
            push.signedIn(token: one)
            await push.settled()
        }
        XCTAssertEqual(server.calls, ["register 01 maya", "register 01 maya"])
        XCTAssertEqual(server.phones, [one: "maya"])
    }

    func test_signedOut_thePhoneIsForgotten() async {
        let push = launch()
        push.signedIn(token: one)
        await push.settled()
        push.signedOut()
        await push.settled()
        XCTAssertEqual(server.phones, [:])
        XCTAssertEqual(server.calls, ["register 01 maya", "forget 01"])
        push.signedOut()
        await push.settled()
        XCTAssertEqual(server.calls.count, 2, "there is nothing left to forget")
    }

    // MARK: - The network was away

    func test_aForgetThatCouldNotBeSent_isSentLater_andByTheNextLaunch() async {
        var push = launch()
        push.signedIn(token: one)
        await push.settled()
        server.isAway = true
        push.signedOut()
        await push.settled()
        XCTAssertEqual(server.phones, [one: "maya"], "the server still believes it")

        // In front again, and still away.
        push.again()
        await push.settled()
        XCTAssertEqual(server.phones, [one: "maya"])

        server.isAway = false
        push = launch()
        push.signedOut()
        await push.settled()
        XCTAssertEqual(server.phones, [:])
        XCTAssertEqual(server.calls.last, "forget 01")
    }

    func test_signedInAgainBeforeTheForgetWentOut_thePhoneIsTheNewAccounts_andNothingTakesItAway()
        async
    {
        var push = launch()
        push.signedIn(token: one)
        await push.settled()
        server.isAway = true
        push.signedOut()
        await push.settled()

        server.isAway = false
        server.account = "theo"
        server.calls = []
        push.signedIn(token: one)
        await push.settled()
        XCTAssertEqual(server.phones, [one: "theo"])
        XCTAssertEqual(server.calls, ["register 01 theo"], "what Maya owed is settled by moving it")

        // And not by a later launch either.
        push = launch()
        push.signedIn(token: one)
        await push.settled()
        push.again()
        await push.settled()
        XCTAssertEqual(server.phones, [one: "theo"])
        XCTAssertFalse(server.calls.contains("forget 01"))
    }

    func test_signedInAgainWhileStillAway_theForgetIsKeptUntilThePhoneHasMoved() async {
        let push = launch()
        push.signedIn(token: one)
        await push.settled()
        server.isAway = true
        push.signedOut()
        server.account = "theo"
        push.signedIn(token: one)
        await push.settled()
        XCTAssertEqual(server.phones, [one: "maya"])
        // Theo turns notifications off before the phone ever moved, so it is still owed.
        push.signedOut()
        server.isAway = false
        push.again()
        await push.settled()
        XCTAssertEqual(server.phones, [:])
    }

    // MARK: - Calls that are out when something changes

    func test_signingOutWhileRegistering_endsForgotten() async {
        let push = launch()
        server.holdsNext = true
        push.signedIn(token: one)
        await held()
        push.signedOut()
        server.letGo()
        await push.settled()
        XCTAssertEqual(server.phones, [:])
        XCTAssertEqual(server.calls, ["register 01 maya", "forget 01"])
    }

    func test_signingInWhileForgetting_endsRegistered() async {
        let push = launch()
        push.signedIn(token: one)
        await push.settled()
        server.holdsNext = true
        push.signedOut()
        await held()
        server.account = "theo"
        push.signedIn(token: one)
        server.letGo()
        await push.settled()
        XCTAssertEqual(server.phones, [one: "theo"])
        XCTAssertEqual(server.calls.last, "register 01 theo")
    }

    /// Nothing says whether a registration that was cut off landed, so it is forgotten all the same.
    func test_anAppClosedInTheMiddleOfRegistering_stillKnowsWhatToForget() async {
        let first = launch()
        server.holdsNext = true
        first.signedIn(token: one)
        await held()
        let next = launch()
        next.signedOut()
        await next.settled()
        XCTAssertEqual(server.calls.last, "forget 01")
        server.letGo()
        await first.settled()
    }

    // MARK: - Tokens

    func test_anotherTokenFromApple_isRegistered_andTheOldOneForgotten() async {
        let push = launch()
        push.signedIn(token: one)
        await push.settled()
        push.signedIn(token: two)
        await push.settled()
        XCTAssertEqual(server.phones, [two: "maya"])
    }

    func test_anAccountThatMayNotHaveNotifications_isNotAskedForAgain_andOwesNothingElse() async {
        server.refuses = true
        let push = launch()
        push.signedIn(token: one)
        await push.settled()
        push.again()
        await push.settled()
        XCTAssertEqual(server.calls.filter { $0.hasPrefix("register") }.count, 1)
    }

    func test_whatIsKeptOnThePhoneIsUnreadable_withoutBreakingAnything() async {
        try? store.write(Data("not a ledger".utf8), account: PushRegistrar.storeAccount)
        let push = launch()
        push.signedIn(token: one)
        await push.settled()
        XCTAssertEqual(server.phones, [one: "maya"])
    }

    /// Until the call that is to be held is.
    private func held() async {
        for _ in 0..<10_000 where server.hold == nil { await Task.yield() }
        XCTAssertNotNil(server.hold, "nothing was sent")
    }
}
