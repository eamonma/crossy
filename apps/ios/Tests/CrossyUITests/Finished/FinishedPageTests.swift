// The finished room's page as the room has it, with no screen (Finish/FinishedPage.swift): what it says of itself, what the
// room reads of that, and what is asked of it. What is drawn is FinishedRoomTests'.

#if canImport(AppKit)
    import CrossyProtocol
    import CrossyStore
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class FinishedPageTests: XCTestCase {
        private let store = GameStore()
        private let fixture = EndgameFixtures.room("five")
        private let hands = HandClock()
        private lazy var answers = FinishAnswers(store: store)
        private lazy var finish = RoomFinish(
            store: store, answers: answers, sound: FinishSound(player: nil), senses: RoomSenses(feel: { _ in }, say: { _ in }),
            sleep: hands.sleep)
        private lazy var page = FinishedPage(finish: finish, answers: answers)

        private func look(_ hasTitles: Bool = true) {
            let log = FinishedRoomRig.json(fixture.keystrokes)
            let picks = FinishedRoomRig.json(
                fixture.picks, titles: hasTitles ? fixture.titles : [], people: fixture.personalities)
            finish.look(
                RoomFinish.Room(
                    puzzle: fixture.puzzle, endgame: EndgameSource(keystrokes: { .ok(log) }, picks: { .ok(picks) })))
        }
        private func welcome(isFinished: Bool) {
            store.receive(.welcome(FinishedRoomRig.welcome(fixture, here: .max, finished: isFinished)))
        }
        private var opened: FinishedOpening {
            FinishedOpening(
                status: RoomStatus(store.status), sync: store.sync, sawSolve: finish.sawSolve,
                surface: PostGameSurface.choose(status: RoomStatus(store.status), endgameOn: true), data: answers.data,
                analysisIsComing: false)
        }
        private let credits = EndgameTitlesReveal.Credits(rows: [])

        /// A room that was opened finished, with its answers.
        private func openedFinished(hasTitles: Bool = true) async {
            welcome(isFinished: true)
            look(hasTitles)
            await waitForUI("its answers") { self.answers.data != .loading }
        }
        /// A room seen being solved, whose bloom is over.
        private func seenLive() async {
            welcome(isFinished: false)
            look()
            welcome(isFinished: true)
            look()
            await waitForUI("its answers") { self.answers.data != .loading }
        }

        func test_untilTheTitlesAreAtRestTheyAreStillToBeGiven() async {
            welcome(isFinished: true)
            XCTAssertTrue(page.isGiving(opened), "no answers yet")
            await openedFinished()
            XCTAssertTrue(page.isGiving(opened))
            page.said.credits = credits
            XCTAssertFalse(page.isGiving(opened))
            page.said.hasCeremony = true
            XCTAssertTrue(page.isGiving(opened))
            XCTAssertTrue(page.holdsRoom)
        }

        func test_aRoomWithNoTitlesHasNoneToGive() async {
            await openedFinished(hasTitles: false)
            XCTAssertFalse(page.isGiving(opened))
        }

        /// From the last letter the board is bisque, and nothing is over until it has fired.
        func test_aFinishSeenLiveIsNotOverUntilItsBoardHasFired() async {
            await seenLive()
            page.said.credits = credits
            page.said.isStill = true
            XCTAssertTrue(page.isGiving(opened), "it still blooms")
            XCTAssertTrue(page.bloomSaysNobody(opened))
            XCTAssertFalse(page.hasBoard(opened))
            await hands.pass(.seconds(MosaicEnvelope.duration + 0.1))
            XCTAssertTrue(page.hasBoard(opened))
            XCTAssertTrue(page.isGiving(opened))
            XCTAssertFalse(page.rests(opened))
            page.said.isFired = true
            XCTAssertFalse(page.isGiving(opened))
            XCTAssertTrue(page.rests(opened))
            XCTAssertFalse(page.bloomSaysNobody(opened))
        }

        func test_theBoardRestsWithNothingOnIt() async {
            await openedFinished()
            page.said.credits = credits
            XCTAssertFalse(page.rests(opened), "a replay, or a word")
            page.said.isStill = true
            XCTAssertTrue(page.rests(opened))
            page.said.credits = nil
            XCTAssertFalse(page.rests(opened), "the titles again")
        }

        /// The same thing may be asked twice, and is done twice.
        func test_whatIsAskedIsAskedEachTime() {
            page.ask(.playTitles)
            let first = page.command
            page.ask(.playTitles)
            XCTAssertNotEqual(page.command, first)
        }

        func test_aClueOfTheListOpensItsWord_andTakesTheCursorThere() throws {
            welcome(isFinished: true)
            let clue = try XCTUnwrap(OpeningRoomRig.clues(fixture).down.last)
            let selection = SelectionModel(store: store, puzzle: fixture.puzzle)
            page.choose(clue, selection, filled: store.filled(in: fixture.puzzle))
            XCTAssertEqual(page.command?.action, .openClue(EndgameClue(number: clue.number, direction: .down)))
            XCTAssertFalse(selection.selection.isAcross)
            XCTAssertTrue(clue.cells.contains(selection.selection.cell))
        }

        /// The first word that the room was over was wrong.
        func test_aRoomThatIsNotSolvedAfterAllKeepsNothingOfItsPage_INV3() async {
            await openedFinished()
            page.said = .init(hasCeremony: true, isStill: true, isFired: true, credits: credits, openWord: nil)
            page.replay.now = EndgameReplayClock(seconds: 1, placed: 1, total: 2)
            page.isListOpen = true
            page.ask(.playTitles)
            page.takeBack()
            XCTAssertEqual(page.said, FinishedPage.Said())
            XCTAssertNil(page.replay.now)
            XCTAssertFalse(page.isListOpen)
            XCTAssertNil(page.command)
        }
    }
#endif
