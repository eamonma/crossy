// The whole solve screen, asking and being asked (design/solve/ASKING.md). What no unit can say: that the
// pieces are joined, and that nothing else in the solve moves.

#if canImport(AppKit)
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class AskRoomTests: XCTestCase {
        private func empty(_ rig: AskRoomRig, after skipped: Int = 0) -> ClueEntry {
            let filled = Set((0..<rig.puzzle.cellCount).filter { rig.store.renderValue($0) != nil })
            return rig.clues.across.filter { !ClueBrowserList.isFilled($0, filled: filled) }[skipped]
        }

        private func notice(_ clue: ClueEntry, by: String = "leon") -> ServerMessage {
            .asked(AskedNotice(by: by, clue: clue.ref, askedAt: AskSample.time(1)))
        }

        private func fill(_ clue: ClueEntry, in rig: AskRoomRig) {
            for (i, cell) in clue.cells.enumerated() where rig.store.renderValue(cell) == nil {
                rig.store.placeLetter(cell: cell, value: "A", commandId: "fill-\(i)")
            }
        }

        // MARK: - A14

        func test_A14_anAskMovesNoCursor_andAKeyStillGoesInTheReadersOwnSquare() async {
            let rig = await AskRoomRig().settled()
            let was = rig.selection.selection
            let sent = rig.store.outbox.count
            rig.store.receive(notice(empty(rig, after: 3)))
            await rig.until("the line is up") { rig.asks.line.showing != nil }
            XCTAssertEqual(rig.selection.selection, was)
            XCTAssertEqual(rig.store.outbox.count, sent, "nothing goes out")
            rig.selection.press(.letter("Q"))
            XCTAssertEqual(rig.store.renderValue(was.cell), "Q")
        }

        func test_A14_anAskAndACallTakeTurns_theCallFirst() async {
            let rig = await AskRoomRig().settled()
            rig.store.receive(.flare(FlareNotice(userId: "ana", cell: 30, direction: .across)))
            rig.store.receive(notice(empty(rig, after: 3)))
            await rig.until("the ask waits") { rig.asks.line.waiting != nil }
            XCTAssertNil(rig.asks.line.showing)
            await rig.until("its turn has come") { rig.asks.line.showing != nil }
        }

        // MARK: - A4

        func test_A4_anOpenMenuCloses_asTheClueIsFilledIn() async {
            let rig = await AskRoomRig().settled()
            let clue = empty(rig)
            rig.hold(clue)
            await rig.until("the menu is up") { !rig.menu.frames.isEmpty }
            fill(clue, in: rig)
            await rig.until("the menu has gone") { rig.menu.showing == nil }
        }

        func test_A4_anOpenMenuCloses_asTheGameEnds() async {
            let rig = await AskRoomRig().settled()
            rig.hold(empty(rig))
            await rig.until("the menu is up") { !rig.menu.frames.isEmpty }
            rig.store.receive(.gameAbandoned(.init(seq: 1, at: AskSample.time(2), by: "me")))
            await rig.until("the menu has gone") { rig.menu.showing == nil }
        }

        // MARK: - A1, A3

        func test_A1_openingTheMenu_movesNoCursor_andStandsEverythingThatCanBePressedOnTheScreen() async {
            for phone in [FinishedRoomRig.Phone.proMax, .se] {
                let rig = await AskRoomRig(on: phone).settled()
                let was = rig.selection.selection
                rig.hold(empty(rig, after: 3))
                await rig.until("the menu is up") { rig.menu.frames.count == 6 }
                XCTAssertEqual(rig.selection.selection, was)
                let screen = CGRect(origin: .zero, size: phone.size)
                for (item, frame) in rig.menu.frames {
                    XCTAssertTrue(screen.contains(frame), "\(phone.name): \(item) at \(frame)")
                    XCTAssertGreaterThanOrEqual(frame.height, 44)
                }
            }
        }

        // MARK: - A18, A19

        func test_A18_theRoomOpensOnTheClue_andItsCursorGoesOut() async throws {
            let clue = empty(await AskRoomRig().settled(), after: 4)
            let rig = await AskRoomRig(landing: clue.ref).settled()
            await rig.until("the cursor is there") { rig.asks.landing == nil }
            let first = try XCTUnwrap(clue.cells.first { rig.store.renderValue($0) == nil })
            XCTAssertEqual(rig.selection.selection, GridSelection(cell: first, isAcross: true))
            await rig.until("it has gone out") {
                rig.store.outbox.contains(.moveCursor(MoveCursorMessage(cell: first, direction: .across)))
            }
            XCTAssertNil(rig.notice.current)
        }

        func test_A19_aClueFilledInMeanwhile_isSaidOnce_andHasNoMark() async throws {
            let plain = await AskRoomRig().settled()
            let filled = Set((0..<plain.puzzle.cellCount).filter { plain.store.renderValue($0) != nil })
            let clue = try XCTUnwrap(
                (plain.clues.across + plain.clues.down).first { ClueBrowserList.isFilled($0, filled: filled) })
            let rig = await AskRoomRig(landing: clue.ref).settled()
            await rig.until("said") { rig.notice.current == .clueFilledIn(label: clue.spokenName) }
            XCTAssertEqual(rig.selection.selection.cell, clue.cells.first)
        }

        func test_A19_aFinishedRoom_opensAsOne_withNoLine() async {
            let rig = await AskRoomRig(
                status: .completed, landing: ClueName(number: 1, direction: .across)
            ).settled()
            await rig.until("nothing waits to land") { rig.asks.landing == nil }
            XCTAssertNil(rig.notice.current)
        }

        // MARK: - A7, A8

        func test_A7_everyone_callsTheHeldClue_andTheCursorStays_andTheCallButtonRestsWithIt() async throws {
            let rig = await AskRoomRig().settled()
            let was = rig.selection.selection
            let clue = empty(rig, after: 4)
            let first = try XCTUnwrap(clue.cells.first { rig.store.renderValue($0) == nil })
            rig.chrome.askFromMenu(.everyone, about: clue)
            let flare = ClientMessage.flare(FlareMessage(cell: first, direction: .across))
            await rig.until("called") { rig.store.outbox.contains(flare) }
            XCTAssertEqual(rig.selection.selection, was)
            guard case .roomCalled(let label, let named, let away)? = rig.notice.current else {
                return XCTFail("somebody is away, so their faces stand with the line")
            }
            XCTAssertEqual(label, clue.spokenName)
            XCTAssertEqual(named, clue.ref)
            XCTAssertEqual(Set(away.map(\.userId)), ["leon", "mara", "greg", "guest"])
            rig.chrome.askFromMenu(.everyone, about: clue)
            _ = await rig.settled()
            XCTAssertEqual(rig.store.outbox.filter { $0 == flare }.count, 1, "at rest (F5)")
        }

        func test_A8_withNobodyAway_theLineIsTheCallsOwn() async {
            let rig = await AskRoomRig(roster: AskRoomRig.roster(here: Set(AskRoomRig.people.map(\.id)))).settled()
            rig.chrome.askFromMenu(.everyone, about: empty(rig))
            await rig.until("said") { rig.notice.current != nil }
            XCTAssertEqual(rig.notice.current, .flareSent(label: empty(rig).spokenName))
            XCTAssertEqual(rig.notice.current?.seconds, 2.5)
        }

        // MARK: - A6, A9

        func test_A6_aName_asksOnce_andTheMenuCloses() async {
            let rig = await AskRoomRig().settled()
            let clue = empty(rig)
            rig.chrome.askFromMenu(.person("leon"), about: clue)
            await rig.until("said") { rig.said == ["Asked Leon Fischer about \(clue.spokenName)"] }
            XCTAssertEqual(rig.port.asked, [AskRequest(userId: "leon", clue: clue.ref)])
            XCTAssertNil(rig.menu.showing)
        }

        // MARK: - A15

        func test_A15_whatWaitsIsReadAfterEveryWelcome() async {
            let rig = await AskRoomRig().settled()
            let reads = rig.port.reads
            rig.store.receive(.welcome(rig.last))
            await rig.until("read again") { rig.port.reads == reads + 1 }
        }
    }
#endif
