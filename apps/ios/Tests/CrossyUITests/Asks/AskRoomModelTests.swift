import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// Asking and being asked in one room (design/solve/ASKING.md A6, A9, A10, A14, A15, A18, A19, A21, A22).

@MainActor
final class AskRoomModelTests: XCTestCase {
    private let leon = AskSample.member("leon", "Leon Fischer")
    private let clue = ClueName(number: 4, direction: .across)
    private var now: TimeInterval = 1000
    private var said: [RoomNotice] = []

    private func room(_ port: AskStandIn) -> AskRoomModel {
        let model = AskRoomModel(port: port, clock: { self.now })
        model.say = { self.said.append($0) }
        return model
    }

    private func context(filled: Set<Int> = [], isOngoing: Bool = true) -> AskContext {
        AskContext(clues: AskSample.clues, filled: filled, roster: [leon], isOngoing: isOngoing)
    }

    // MARK: - A6, A9, A22

    func test_A9_onePress_isOneRequest_andOneLine_onceTheServerHasAnswered() async {
        let port = AskStandIn()
        await room(port).ask(leon, about: clue)
        XCTAssertEqual(port.asked, [AskRequest(userId: "leon", clue: clue)])
        XCTAssertEqual(said, [.asked(name: "Leon Fischer", label: "4 Across")])
        XCTAssertEqual(said[0].text, "Asked Leon Fischer about 4 Across")
        XCTAssertEqual(said[0].seconds, 2.5)
    }

    func test_A22_every204_leavesTheAskersRoomTheSame() async {
        let port = AskStandIn()
        let model = room(port)
        await model.ask(leon, about: clue)
        await model.ask(AskSample.member("ana", "Ana", connected: true), about: clue)
        XCTAssertEqual(said.map(\.seconds), [2.5, 2.5])
        XCTAssertTrue(model.book.asks.isEmpty, "no mark on the asker's own clue")
        XCTAssertNil(model.line.showing)
        XCTAssertNil(model.isMuted)
    }

    // MARK: - A10

    func test_A10_eachRefusalHasItsOwnLine_andNothingIsSentAgain() async {
        let port = AskStandIn()
        let model = room(port)
        func say(_ code: String?) async -> String? {
            port.answer = .failure(ArrivalFailure(code: code))
            await model.ask(leon, about: clue)
            return said.last?.text
        }
        let often = await say("RATE_LIMITED")
        XCTAssertEqual(often, Copy.asking.failed.often, "nobody was asked by this app")
        let person = await say("CANNOT_ASK")
        XCTAssertEqual(person, Copy.asking.failed.person(name: "Leon Fischer"))
        let offline = await say(nil)
        XCTAssertEqual(offline, Copy.common.errors.network)
        let other = await say("GAME_ENDED")
        XCTAssertEqual(other, Copy.common.errors.unknown)
        XCTAssertEqual(port.asked.count, 4)
    }

    func test_A10_theSamePersonWithinAMinute_isJustAsked_andOverAMinuteIsNot() async {
        let port = AskStandIn()
        let model = room(port)
        await model.ask(leon, about: clue)
        port.answer = .failure(ArrivalFailure(code: "RATE_LIMITED"))
        now += 30
        await model.ask(leon, about: clue)
        XCTAssertEqual(said.last?.text, Copy.asking.failed.soon(name: "Leon Fischer"))
        now += 31
        await model.ask(leon, about: clue)
        XCTAssertEqual(said.last?.text, Copy.asking.failed.often, "a refusal is no ask")
    }

    // MARK: - A14, A15

    func test_A14_aNoticeAddsTheMark_andOneLine_andIsSpoken() {
        let model = room(AskStandIn())
        let notice = AskedNotice(by: "leon", clue: clue, askedAt: AskSample.time(1))
        let spoken = model.receive(notice, in: context())
        XCTAssertEqual(spoken, "Leon Fischer asked you about 4 Across: Cat's cry")
        XCTAssertEqual(model.line.showing?.clue.id, "4A")
        XCTAssertEqual(model.book.asks.count, 1)
        XCTAssertEqual(said, [], "the asker's line is not the reader's")
    }

    func test_A14_aClueThatIsFilledIn_orThatThePuzzleLacks_saysNothing() {
        let model = room(AskStandIn())
        let filled = AskedNotice(by: "leon", clue: clue, askedAt: AskSample.time(1))
        XCTAssertNil(model.receive(filled, in: context(filled: [3, 4, 5])))
        XCTAssertEqual(model.book.asks.count, 1, "back if a square is cleared")
        let unknown = AskedNotice(
            by: "leon", clue: ClueName(number: 99, direction: .down), askedAt: AskSample.time(1))
        XCTAssertNil(model.receive(unknown, in: context()))
        XCTAssertNil(model.line.showing)
    }

    func test_A15_aNoticeThatLandsWhileTheReadIsOut_isKept() async {
        let port = AskStandIn()
        let model = room(port)
        let notice = AskedNotice(by: "leon", clue: clue, askedAt: AskSample.time(9))
        port.whileReading = { _ = model.receive(notice, in: self.context()) }
        port.waits = RoomAsks(muted: true, asks: [AskSample.ask(1, .down, by: "greg")])
        await model.refresh()
        XCTAssertEqual(model.book.asks.map(\.clue.number), [4, 1])
        XCTAssertEqual(model.isMuted, true)
    }

    func test_A15_aReadThatFails_leavesWhatThereWas() async {
        let port = AskStandIn()
        let model = room(port)
        port.waits = RoomAsks(muted: false, asks: [AskSample.ask(1, .down, by: "greg")])
        await model.refresh()
        port.waits = nil
        await model.refresh()
        XCTAssertEqual(model.book.asks.count, 1)
    }

    func test_A13_goesWithTheGame() async {
        let port = AskStandIn()
        let model = room(port)
        _ = model.receive(AskedNotice(by: "leon", clue: clue, askedAt: AskSample.time(1)), in: context())
        model.end()
        XCTAssertTrue(model.book.asks.isEmpty)
        XCTAssertNil(model.line.showing)
    }

    // MARK: - A18, A19

    func test_A18_theCursorGoesToTheFirstEmptySquare_once() {
        let model = room(AskStandIn())
        model.land(on: clue)
        let landing = model.takeLanding(clues: AskSample.clues, filled: [3])
        XCTAssertEqual(landing?.at, GridSelection(cell: 4, isAcross: true))
        XCTAssertNil(landing?.filled)
        XCTAssertNil(model.takeLanding(clues: AskSample.clues, filled: []))
    }

    func test_A19_aClueFilledInMeanwhile_isOpenedOnItsFirstSquare_andSaid() {
        let model = room(AskStandIn())
        model.land(on: clue)
        let landing = model.takeLanding(clues: AskSample.clues, filled: [3, 4, 5])
        XCTAssertEqual(landing?.at, GridSelection(cell: 3, isAcross: true))
        XCTAssertEqual(landing?.filled?.id, "4A")
        XCTAssertEqual(RoomNotice.clueFilledIn(label: "4 Across").text, "4 Across is filled in now.")
    }

    func test_A19_isSaidOfOneFilledInSince_andNeverOfOneThatWasWhenItWasAskedAbout() async {
        for wasFilled in [false, true] {
            let port = AskStandIn()
            let model = room(port)
            port.waits = RoomAsks(
                muted: false, asks: [AskSample.ask(4, .across, by: "leon", wasFilled: wasFilled)])
            said = []
            model.arrived(onFilled: clue, label: "4 Across")
            XCTAssertEqual(said, [], "unknown until the room's asks are read")
            await model.refresh()
            XCTAssertEqual(said, wasFilled ? [] : [.clueFilledIn(label: "4 Across")])
        }
    }

    // MARK: - A13: been on the clue

    private func marked(_ port: AskStandIn, at second: Int = 1) -> RoomAsks {
        let one = AskSample.ask(4, .across, by: "leon", at: second, wasFilled: true)
        port.waits = RoomAsks(muted: false, asks: [one])
        return port.waits!
    }

    func test_A13_goingFromTheClue_endsTheAsk_andTellsTheServerOnce() async {
        let port = AskStandIn()
        let model = room(port)
        _ = marked(port)
        await model.refresh()
        var home: [String] = []
        model.onVisited = { home.append("\($0.number) \($1)") }
        model.stand(on: ClueName(number: 1, direction: .down))
        model.stand(on: clue)
        XCTAssertEqual(model.book.asks.count, 1, "being on the clue is not having been")
        model.stand(on: ClueName(number: 1, direction: .down))
        XCTAssertEqual(model.book.asks.count, 0)
        while port.visited.isEmpty { await Task.yield() }
        XCTAssertEqual(port.visited, [EndAsksRequest(clue: clue, askedAt: AskSample.time(1))])
        XCTAssertEqual(home, ["4 \(AskSample.time(1))"])
        // A read that was out has the ask still, and a later ask is another.
        await model.refresh()
        XCTAssertEqual(model.book.asks.count, 0)
        _ = marked(port, at: 5)
        await model.refresh()
        XCTAssertEqual(model.book.asks.count, 1)
        XCTAssertEqual(port.visited.count, 1)
        XCTAssertEqual(said, [], "nobody is told")
    }

    func test_A13_leavingTheRoomIsLeavingTheClue_andAnOpenCluesAskIsLeftAlone() async {
        let port = AskStandIn()
        let model = room(port)
        port.waits = RoomAsks(
            muted: false,
            asks: [
                AskSample.ask(4, .across, by: "leon", wasFilled: true), AskSample.ask(4, .across, by: "ana", at: 2),
            ])
        await model.refresh()
        model.stand(on: clue)
        model.stand(on: nil)
        XCTAssertEqual(model.book.asks.map(\.by.userId), ["ana"])
        while port.visited.isEmpty { await Task.yield() }
        XCTAssertEqual(port.visited.first?.askedAt, AskSample.time(0))
    }

    func test_A13_oneThatDidNotArrive_isSentAgainAfterTheNextWelcome() async {
        let port = AskStandIn()
        let model = room(port)
        _ = marked(port)
        await model.refresh()
        port.takesVisits = false
        model.stand(on: clue)
        model.stand(on: nil)
        while port.visited.isEmpty { await Task.yield() }
        port.takesVisits = true
        await model.refresh()
        XCTAssertEqual(port.visited.count, 2)
        XCTAssertEqual(model.book.asks.count, 0)
        await model.refresh()
        XCTAssertEqual(port.visited.count, 2)
    }

    func test_A14_anAskAboutAFilledClue_isSaidAsAnyOther() {
        let model = room(AskStandIn())
        let notice = AskedNotice(by: "leon", clue: clue, askedAt: AskSample.time(1), wasFilled: true)
        XCTAssertNotNil(model.receive(notice, in: context(filled: [3, 4, 5])))
        XCTAssertEqual(model.line.showing?.clue.id, "4A")
    }

    func test_A6_anAskSaysWhetherTheClueIsFilledIn_byTheLiveBoard() async {
        let port = AskStandIn()
        let model = room(port)
        model.isFilled = { $0 == self.clue }
        await model.ask(leon, about: clue)
        await model.ask(leon, about: ClueName(number: 1, direction: .down))
        XCTAssertEqual(port.asked.map(\.filled), [true, false])
    }

    // MARK: - A26

    /// A room with an ask of Leon's about 4 Across, whose line is up, and whatever the room says.
    private func asked(_ port: AskStandIn) async -> (AskRoomModel, RoomNoticeModel) {
        port.waits = RoomAsks(muted: false, asks: [AskSample.ask(4, .across, by: "leon", at: 1)])
        let model = room(port)
        let notice = RoomNoticeModel(places: Places(announce: { _ in }), gameId: "g")
        model.stand(in: notice)
        await model.refresh()
        model.freeLine(true)
        _ = model.receive(AskedNotice(by: "leon", clue: clue, askedAt: AskSample.time(1)), in: context())
        return (model, notice)
    }

    func test_A26_dismissing_isAtOnceEverywhere_andTheServerHearsWhenTheLineHasGone() async {
        let port = AskStandIn()
        let (model, notice) = await asked(port)
        var home: [String] = []
        model.onDismissed = { home.append("\($0.number) \($1 ?? "back")") }
        model.dismiss(clue)
        XCTAssertEqual(model.book.asks.count, 0)
        XCTAssertNil(model.line.showing)
        XCTAssertEqual(home, ["4 \(AskSample.time(1))"])
        XCTAssertEqual(notice.said?.text, "Dismissed 4 Across")
        XCTAssertEqual(notice.said?.hasUndo, true)
        await model.refresh()
        XCTAssertEqual(model.book.asks.count, 0, "a read has it still")
        XCTAssertEqual(port.dismissed, [])
        notice.dismiss()
        while port.dismissed.isEmpty { await Task.yield() }
        XCTAssertEqual(port.dismissed, [EndAsksRequest(clue: clue, askedAt: AskSample.time(1))])
        await model.refresh()
        XCTAssertEqual(model.book.asks.count, 0)
    }

    func test_A26_undo_isAsItWas_andTheServerHearsNothing() async {
        let port = AskStandIn()
        let (model, notice) = await asked(port)
        let (book, line) = (model.book, model.line)
        model.dismiss(clue)
        notice.pressUndo()
        XCTAssertNil(notice.said)
        XCTAssertEqual(model.book, book)
        XCTAssertEqual(model.line, line)
        for _ in 0..<50 { await Task.yield() }
        XCTAssertEqual(port.dismissed, [])
    }

    func test_A26_theAppGoingOutOfSight_orThePuzzlesEnd_sendsAtOnce_andThereIsNoUndoLeft() async {
        for leave in [{ $0.end() }, { $0.sendDismissed() }] as [(AskRoomModel) -> Void] {
            let port = AskStandIn()
            let (model, notice) = await asked(port)
            model.dismiss(clue)
            leave(model)
            while port.dismissed.isEmpty { await Task.yield() }
            XCTAssertNil(notice.said)
            notice.pressUndo()
            XCTAssertEqual(model.book.asks.count, 0)
            XCTAssertEqual(port.dismissed.count, 1)
        }
    }

    /// The message survives the room's screen: whoever comes back in time finds Undo, and the room as it is now
    /// has the ask again.
    func test_A26_leavingTheRoomAndComingBack_findsUndo_andTheAskIsThereAgain() async {
        let port = AskStandIn()
        let (left, notice) = await asked(port)
        left.dismiss(clue)
        left.leave()
        for _ in 0..<50 { await Task.yield() }
        XCTAssertEqual(port.dismissed, [])
        let back = room(port)
        back.hold(dismissed: [clue: AskSample.time(1)])
        let standing = RoomNoticeModel(places: notice.places, gameId: "g")
        back.stand(in: standing)
        await back.refresh()
        XCTAssertEqual(back.book.asks.count, 0)
        XCTAssertEqual(standing.said?.text, "Dismissed 4 Across")
        var undone: [(ClueName, String?)] = []
        left.onDismissed = { undone.append(($0, $1)) }
        standing.pressUndo()
        XCTAssertEqual(undone.count, 1)
        await back.follow(undone[0].0, dismissedAt: undone[0].1)
        XCTAssertEqual(back.book.asks.map(\.clue), [clue])
        XCTAssertEqual(port.dismissed, [])
    }

    func test_A26_anotherLineInItsPlace_putsItAway_andASecondDismissalHasAnUndoOfItsOwn() async {
        let port = AskStandIn()
        let (model, notice) = await asked(port)
        let other = ClueName(number: 3, direction: .down)
        _ = model.receive(AskedNotice(by: "leon", clue: other, askedAt: AskSample.time(2)), in: context())
        model.dismiss(clue)
        model.dismiss(other)
        while port.dismissed.isEmpty { await Task.yield() }
        XCTAssertEqual(port.dismissed.map(\.clue), [clue])
        notice.pressUndo()
        XCTAssertEqual(model.book.asks.map(\.clue), [other])
        model.dismiss(other)
        notice.post(.linkCopied)
        while port.dismissed.count < 2 { await Task.yield() }
    }

    func test_A26_oneThatComesMeanwhile_isAnAskOfItsOwn() async {
        let port = AskStandIn()
        let (model, notice) = await asked(port)
        model.dismiss(clue)
        _ = model.receive(AskedNotice(by: "leon", clue: clue, askedAt: AskSample.time(7)), in: context())
        XCTAssertEqual(model.line.showing?.clue.id, "4A")
        notice.dismiss()
        while port.dismissed.isEmpty { await Task.yield() }
        XCTAssertEqual(port.dismissed.first?.askedAt, AskSample.time(1))
        XCTAssertEqual(model.book.asks.count, 1)
    }

    func test_A26_aSendThatFails_saysNothing_andTheAskIsSimplyThere() async {
        let port = AskStandIn()
        port.takesDismissals = false
        let (model, notice) = await asked(port)
        var home: [String?] = []
        model.onDismissed = { home.append($1) }
        model.dismiss(clue)
        notice.dismiss()
        while home.count < 2 { await Task.yield() }
        XCTAssertEqual(home, [AskSample.time(1), nil])
        await model.refresh()
        XCTAssertEqual(model.book.asks.count, 1)
        XCTAssertNil(notice.said)
        XCTAssertEqual(said, [])
    }

    func test_A26_whatHomeDismissed_isGoneFromTheRoom_whateverItsReadStillHas() async {
        let port = AskStandIn()
        port.waits = RoomAsks(muted: false, asks: [AskSample.ask(4, .across, by: "leon", at: 1)])
        let model = room(port)
        model.hold(dismissed: [clue: AskSample.time(1)])
        await model.refresh()
        XCTAssertEqual(model.book.asks.count, 0)
    }

    func test_A25_anAskThatWaitedAsTheRoomOpened_hasItsMark_andNoLine() async {
        let port = AskStandIn()
        port.waits = RoomAsks(muted: false, asks: [AskSample.ask(4, .across, by: "leon", at: 1)])
        let model = room(port)
        model.freeLine(true)
        await model.refresh()
        XCTAssertEqual(model.book.asks.count, 1)
        XCTAssertNil(model.line.showing)
    }

    // MARK: - A21

    func test_A21_theSwitchMovesAtOnce_andBackIfItWasNotWritten() async {
        let port = AskStandIn()
        let model = room(port)
        await model.mute(true)
        XCTAssertEqual(port.muted, [], "unknown until it is read")
        await model.refresh()
        await model.mute(true)
        XCTAssertEqual(model.isMuted, true)
        port.mutes = false
        await model.mute(false)
        XCTAssertEqual(model.isMuted, true)
        XCTAssertEqual(port.muted, [true, false])
    }
}
