import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// Being asked, on home, and the way in (design/solve/ASKING.md A18 to A21; PROTOCOL.md section 12h, "When to
// read").

@MainActor
final class AskHomeTests: XCTestCase {
    private var now: TimeInterval = 1000
    private var waits: [Double] = []
    private var release: [CheckedContinuation<Void, Never>] = []
    private var opened: [String] = []
    private var said: [String] = []
    private lazy var places = Places(announce: { [unowned self] in said.append($0) })

    private func home(_ port: AskHomeStandIn) -> AskHomeModel {
        let model = AskHomeModel(
            port: port, places: places, clock: { self.now },
            sleep: { seconds in
                self.waits.append(seconds)
                await withCheckedContinuation { self.release.append($0) }
                try Task.checkCancellation()
            })
        model.onOpen = { self.opened.append("\($0) \($1.number) \($1.direction.rawValue)") }
        return model
    }

    private func answer(_ rooms: AskedRoom...) -> AsksAnswer { .asks(Asks(rooms: rooms), tag: "t") }
    private func until(_ isSo: () -> Bool) async { while !isSo() { await Task.yield() } }
    private func wake() { release.removeFirst().resume() }

    private let one = AskSample.room("g1", asks: [AskSample.ask(36, .down, by: "greg").saying("Sharp turn")])
    private let two = AskSample.room(
        "g2", inRoom: false,
        asks: [AskSample.ask(6, .across, by: "ana", name: "Ana", at: 5), AskSample.ask(36, .down, by: "greg")])

    // MARK: - When it reads

    func test_A20_readsAsHomeComesToTheFront_andEveryThirtySeconds_andNeverFromTheBackground() async {
        let port = AskHomeStandIn()
        port.answer = answer(one)
        let model = home(port)
        model.stand(atHome: true)
        model.inFront(true)
        XCTAssertEqual(port.tags.count, 0, "nobody is signed in")
        model.account(isSignedIn: true)
        await until { waits.count == 1 }
        XCTAssertEqual(waits, [30])
        XCTAssertEqual(model.rooms, [one])
        wake()
        await until { waits.count == 2 }
        XCTAssertEqual(port.tags, [nil, "t"])
        model.inFront(false)
        wake()
        for _ in 0..<50 { await Task.yield() }
        XCTAssertEqual(port.tags.count, 2)
        model.inFront(true)
        await until { port.tags.count == 3 }
    }

    // MARK: - A20

    func test_A20_aCardThatArrives_doesNotMoveThePageUnderAFinger() async {
        let port = AskHomeStandIn()
        let model = home(port)
        model.account(isSignedIn: true)
        model.stand(atHome: true)
        model.inFront(true)
        await until { waits.count == 1 }
        port.answer = answer(one)
        model.isAtTop = false
        await model.read()
        XCTAssertEqual(model.rooms, [])
        model.isAtTop = true
        XCTAssertEqual(model.rooms, [one])
        model.pressed()
        port.answer = answer(two, one)
        await model.read()
        XCTAssertEqual(model.rooms, [one])
        now += 1.5
        await until { waits.last == 1 }
        release.removeLast().resume()
        await until { model.rooms.count == 2 }
    }

    func test_A20_theWords_andWhoComesFirst() {
        XCTAssertEqual(one.line, "Greg Olsen asked you about 36 Down")
        XCTAssertEqual(one.words, "Sharp turn")
        XCTAssertEqual(two.line, "Ana and Greg Olsen asked you about 2 clues")
        XCTAssertNil(two.words)
        XCTAssertEqual(two.people.map(\.displayName), ["Ana", "Greg Olsen"])
    }

    func test_A20_aRoomsOwnCardSaysIt_andNoSecondOneDoes() {
        let shown = AskedOnHome([one, two], shelf: ["g1", "g9"])
        XCTAssertEqual(Array(shown.onCards.keys), ["g1"])
        XCTAssertEqual(shown.own.map(\.face.gameId), ["g2"])
        let far = AskedOnHome([one, two], shelf: [])
        XCTAssertEqual(far.own.map(\.face.gameId), ["g1", "g2"], "a room too far down to be on the page")
        let unread = AskedOnHome([one, two], shelf: nil)
        XCTAssertEqual(unread.own.map(\.face.gameId), ["g2"], "its own card may be about to land")
    }

    // MARK: - A18, A19

    func test_A18_pressing_joinsAndOpensOnTheNewestClue() async {
        let port = AskHomeStandIn()
        await home(port).press(two)
        XCTAssertEqual(port.joined, ["g2"])
        XCTAssertEqual(opened, ["g2 6 across"])
        XCTAssertEqual(said, [])
    }

    func test_A19_eachRefusal_staysWhereItIs_andSaysSo() async {
        let port = AskHomeStandIn()
        let model = home(port)
        let clue = ClueName(number: 36, direction: .down)
        for code in ["ASK_ENDED", "DENIED", "RATE_LIMITED", nil] {
            port.joins = .failure(ArrivalFailure(code: code))
            await model.open("g1", on: clue)
        }
        XCTAssertEqual(opened, [])
        XCTAssertEqual(
            said,
            [
                Copy.asking.ended, Copy.common.removedByHost, Copy.common.errors.unknown, Copy.common.errors.network,
            ])
        XCTAssertNotNil(places.said[.heading], "a notification is not on the page")
        await model.press(one)
        XCTAssertEqual(places.said[.note("g1")]?.isFailure, true, "a note is")
    }

    // MARK: - A17, A21

    func test_A21_muting_turnsTheSwitchAndNothingElse_andSaysSoOnce() async {
        let port = AskHomeStandIn()
        port.answer = answer(one)
        let model = home(port)
        model.account(isSignedIn: true)
        await model.read()
        await model.mute(true, in: "g1")
        XCTAssertEqual(port.muted, ["g1 true"])
        XCTAssertEqual(model.rooms, [one.muted(true)])
        XCTAssertEqual(said, ["Room muted"])
        await model.mute(false, in: "g1")
        XCTAssertEqual(model.rooms, [one])
        XCTAssertEqual(said.count, 1)
    }

    func test_A17_everyRead_namesTheRoomsThatStillWait_soTheRestLeaveTheLockScreen() async {
        let port = AskHomeStandIn()
        port.answer = answer(one, two)
        let model = home(port)
        var rooms: [Set<String>] = []
        model.onRead = { rooms.append($0) }
        model.account(isSignedIn: true)
        await model.read()
        port.answer = answer()
        await model.read()
        XCTAssertEqual(rooms, [["g1", "g2"], []])
    }

    func test_A13_aClueTheyHaveBeenOn_leavesHome_whateverAReadThatWasOutStillHas() async {
        let port = AskHomeStandIn()
        let filled = AskSample.ask(36, .down, by: "greg", at: 1, wasFilled: true)
        let open = AskSample.ask(6, .across, by: "ana")
        port.answer = answer(AskSample.room("g1", asks: [filled]), AskSample.room("g2", asks: [filled, open]))
        let model = home(port)
        model.account(isSignedIn: true)
        await model.read()
        for room in ["g1", "g2"] { model.visited(filled.clue, askedAt: filled.askedAt, in: room) }
        XCTAssertEqual(model.rooms.map(\.face.gameId), ["g2"])
        await model.read()
        XCTAssertEqual(model.rooms, [AskSample.room("g2", asks: [open])])
        port.answer = answer(
            AskSample.room("g1", asks: [AskSample.ask(36, .down, by: "greg", at: 2, wasFilled: true)]))
        await model.read()
        XCTAssertEqual(model.rooms.map(\.face.gameId), ["g1"], "asked again since")
    }

    // MARK: - A26

    /// Home as it is looked at, with these rooms on it.
    private func looking(_ port: AskHomeStandIn, _ rooms: AskedRoom...) async -> AskHomeModel {
        port.answer = .asks(Asks(rooms: rooms), tag: "t")
        let model = home(port)
        model.account(isSignedIn: true)
        await model.read()
        model.stand(atHome: true)
        model.inFront(true)
        await until { waits.contains(30) }
        return model
    }

    func test_A26_dismissing_takesEverythingThatWaitsInTheRoom_atOnce_andTheServerHearsWhenTheLineHasGone() async {
        let port = AskHomeStandIn()
        let model = await looking(port, two, one)
        model.dismiss(two)
        XCTAssertEqual(model.rooms, [one])
        XCTAssertEqual(said, ["Dismissed 2 clues"])
        await model.read()
        XCTAssertEqual(model.rooms, [one], "a read has it still")
        XCTAssertEqual(port.dismissed, [])
        XCTAssertTrue(places.isKept(.note("g2")))
        places.finish(.note("g2"))
        await until { port.dismissed.count == 2 }
        XCTAssertEqual(
            Set(port.dismissed), ["g2 6 \(AskSample.time(5))", "g2 36 \(AskSample.time(0))"])
        model.dismiss(one)
        XCTAssertEqual(said.last, "Dismissed 36 Down")
    }

    func test_A26_undo_bringsEverythingBack_andTheServerHearsNothing() async {
        let port = AskHomeStandIn()
        let model = await looking(port, two, one)
        model.dismiss(two)
        places.pressUndo(.note("g2"))
        places.finish(.note("g2"))
        XCTAssertEqual(model.rooms, [two, one])
        for _ in 0..<50 { await Task.yield() }
        XCTAssertEqual(port.dismissed, [])
    }

    func test_A26_oneThatComesMeanwhile_isThere_andStaysThere() async {
        let port = AskHomeStandIn()
        let model = await looking(port, one)
        model.dismiss(one)
        let later = AskSample.room("g1", asks: [AskSample.ask(36, .down, by: "ana", at: 9)] + one.asks)
        port.answer = answer(later)
        await model.read()
        XCTAssertEqual(model.rooms.first?.asks.map(\.by.userId), ["ana"])
        places.finish(.note("g1"))
        await until { port.dismissed.count == 1 }
        XCTAssertEqual(port.dismissed, ["g1 36 \(AskSample.time(0))"])
    }

    /// Undo is on the note, and there for whoever comes back to it in time.
    func test_A26_leavingHome_leavesUndo_andTheAppGoingOutOfSightSendsAtOnce() async {
        let port = AskHomeStandIn()
        let model = await looking(port, two, one)
        model.dismiss(one)
        model.stand(atHome: false)
        for _ in 0..<50 { await Task.yield() }
        XCTAssertEqual(port.dismissed, [])
        XCTAssertNotNil(places.said[.note("g1")])
        places.pressUndo(.note("g1"))
        XCTAssertEqual(model.rooms, [two, one])
        model.dismiss(one)
        model.inFront(false)
        await until { port.dismissed.count == 1 }
        XCTAssertNil(places.said[.note("g1")])
    }

    func test_A26_severalNotes_eachHaveAnUndoOfTheirOwn() async {
        let port = AskHomeStandIn()
        let model = await looking(port, two, one)
        model.dismiss(two)
        model.dismiss(one)
        XCTAssertEqual(model.rooms, [])
        places.pressUndo(.note("g2"))
        XCTAssertEqual(model.rooms, [two])
        for _ in 0..<50 { await Task.yield() }
        XCTAssertEqual(port.dismissed, [])
        places.finish(.note("g1"))
        await until { port.dismissed.count == 1 }
        XCTAssertEqual(port.dismissed, ["g1 36 \(AskSample.time(0))"])
    }

    func test_A26_aSendThatFails_saysNothing_andTheAskIsSimplyThere() async {
        let port = AskHomeStandIn()
        port.takesDismissals = false
        let model = await looking(port, one)
        model.dismiss(one)
        places.finish(.note("g1"))
        await until { model.dismissals(in: "g1").isEmpty }
        await model.read()
        XCTAssertEqual(model.rooms, [one])
        XCTAssertEqual(said, ["Dismissed 36 Down"])
    }

    func test_A26_whatTheRoomDismissed_isGoneFromHome_untilUndoOrUnheard() async {
        let port = AskHomeStandIn()
        let model = await looking(port, one)
        let ask = one.asks[0]
        model.holdDismissed(ask.clue, askedAt: ask.askedAt, in: "g1")
        XCTAssertEqual(model.rooms, [])
        XCTAssertEqual(model.dismissals(in: "g1"), [ask.clue: ask.askedAt])
        model.releaseDismissed(ask.clue, in: "g1")
        XCTAssertEqual(model.rooms, [one])
    }

    func test_signingOut_leavesNothing() async {
        let port = AskHomeStandIn()
        port.answer = answer(one)
        let model = home(port)
        model.account(isSignedIn: true)
        await model.read()
        model.account(isSignedIn: false)
        XCTAssertEqual(model.rooms, [])
    }
}
