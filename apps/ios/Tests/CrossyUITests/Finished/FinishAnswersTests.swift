// What a finished room asks for and is then drawn with, with no screen (Finish/FinishAnswers.swift).

#if canImport(AppKit)
    import CrossyProtocol
    import CrossyStore
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class FinishAnswersTests: XCTestCase {
        private let store = GameStore()
        private let fixture = EndgameFixtures.room("five")
        private lazy var answers = FinishAnswers(store: store)
        private let server = Server()

        /// It says everything at once, or once it is let go, and keeps what it was asked.
        @MainActor private final class Server {
            private(set) var asked: [String] = []
            private var isHeld = false
            private var waiting: [CheckedContinuation<Void, Never>] = []
            func hold() { isHeld = true }
            func letGo() {
                isHeld = false
                waiting.forEach { $0.resume() }
                waiting = []
            }
            func count(_ what: String) -> Int { asked.filter { $0 == what }.count }
            func ask(_ what: String) async {
                asked.append(what)
                if isHeld { await withCheckedContinuation { waiting.append($0) } }
            }
        }

        private func source(isLater: Bool = false) -> EndgameSource {
            let log = FinishedRoomRig.json(fixture.keystrokes)
            let picks = FinishedRoomRig.json(fixture.picks, titles: fixture.titles, people: fixture.personalities)
            return EndgameSource(
                keystrokes: { [server] in
                    await server.ask("log")
                    return isLater ? .forbidden : .ok(log)
                },
                picks: { [server] in
                    await server.ask("picks")
                    return .ok(picks)
                })
        }

        private func analysis(_ owners: [Int: String]) -> () async -> RoomAnalysis? {
            { [server] in
                await server.ask("analysis")
                return RoomAnalysis(owners: owners)
            }
        }

        private func welcome(isFinished: Bool) {
            store.receive(.welcome(FinishedRoomRig.welcome(fixture, here: .max, finished: isFinished)))
        }

        func test_INV6_aRoomBeingSolvedAsksForNothing() async {
            welcome(isFinished: false)
            answers.ask(source(), analysis: analysis([:]))
            for _ in 0..<20 { await Task.yield() }
            XCTAssertEqual(server.asked, [])
            XCTAssertTrue(answers.areOwnersToCome(by: analysis([:])))
            XCTAssertFalse(answers.areOwnersToCome(by: nil))
        }

        func test_aCompletedRoomAsksForEachOnce() async {
            welcome(isFinished: true)
            for _ in 0..<3 { answers.ask(source(), analysis: analysis([0: "ana"])) }
            await waitForUI("all of it") { self.answers.data != .loading && self.answers.owners != nil }
            answers.ask(source(), analysis: analysis([0: "leon"]))
            for _ in 0..<20 { await Task.yield() }
            XCTAssertEqual(server.asked.sorted(), ["analysis", "log", "picks"])
            guard case .play = answers.data else { return XCTFail("no play") }
            XCTAssertEqual(answers.titles.count, fixture.titles.count)
            XCTAssertEqual(answers.personalities.count, fixture.personalities.count)
            XCTAssertEqual(answers.owners, [0: "ana"])
            XCTAssertFalse(answers.areOwnersToCome(by: analysis([:])))
        }

        func test_aRoomSaidToBeOverThatIsNot_putsItsReadsBack_andAsksAgainAtItsFinish() async {
            store.seed(.completed(at: FinishedRoomRig.completedAt))
            server.hold()
            answers.ask(source(), analysis: nil)
            await waitForUI("asked") { self.server.count("log") == 1 }
            welcome(isFinished: false)
            answers.ask(source(), analysis: nil)
            server.letGo()
            // Asked after it, and as long on its way.
            _ = await source().loadTitled()
            XCTAssertEqual(answers.data, .loading)
            XCTAssertTrue(answers.titles.isEmpty)
            let asked = server.count("log")
            welcome(isFinished: true)
            answers.ask(source(), analysis: nil)
            await waitForUI("the second answer") { self.answers.data != .loading }
            XCTAssertEqual(server.count("log"), asked + 1)
        }

        /// Before the welcome there is only the log to draw the board from, and it is the same board.
        func test_theLettersAreTheLogsUntilTheWelcome_andTheSameOnesAfter() async {
            store.seed(.completed(at: FinishedRoomRig.completedAt))
            XCTAssertTrue(answers.letters(on: fixture.puzzle).isEmpty)
            answers.ask(source(), analysis: nil)
            await waitForUI("the log") { self.answers.data != .loading }
            XCTAssertEqual(answers.letters(on: fixture.puzzle), fixture.letters)
            welcome(isFinished: true)
            XCTAssertEqual(answers.letters(on: fixture.puzzle), fixture.letters)
        }

        /// Somebody who came later may not have the log, and their board is in the analysis's colours.
        func test_whoseASquareIs_isTheLogs_andWithoutItTheAnalysiss() async throws {
            welcome(isFinished: true)
            let first = try XCTUnwrap(fixture.keystrokes.events.first { $0.first })
            answers.ask(source(isLater: true), analysis: analysis([first.cell: "somebody"]))
            await waitForUI("the picks") { self.answers.data != .loading && self.answers.owners != nil }
            XCTAssertEqual(answers.squares(of: "somebody"), [first.cell])
            XCTAssertTrue(answers.squares(of: first.userId).isEmpty)

            let seen = FinishAnswers(store: store)
            XCTAssertTrue(seen.squares(of: first.userId).isEmpty)
            seen.ask(source(), analysis: analysis([first.cell: "somebody"]))
            await waitForUI("the log") { seen.data != .loading && seen.owners != nil }
            XCTAssertTrue(seen.squares(of: first.userId).contains(first.cell))
            XCTAssertTrue(seen.squares(of: "somebody").isEmpty)
        }

        func test_whoSolvedIt_isWhoeverWasRightFirst_onceThatIsKnown() async {
            welcome(isFinished: true)
            XCTAssertEqual(answers.company, .together)
            answers.ask(nil, analysis: analysis([0: "ana", 1: "ana"]))
            await waitForUI("the analysis") { self.answers.owners != nil }
            XCTAssertEqual(answers.company, .solo)
            XCTAssertEqual(answers.data, .loading)
        }
    }
#endif
