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
            await rig.until("the ask waits") { rig.asks.line.showing != nil && !rig.asks.line.isSeen }
            await rig.until("its turn has come") { rig.asks.line.isSeen }
            XCTAssertTrue(rig.asks.line.isWhole)
        }

        // MARK: - A25

        /// A room with an ask about another clue whose line is whole.
        private func seen(_ rig: AskRoomRig, _ asked: ClueEntry) async {
            rig.store.receive(notice(asked))
            await rig.until("the line is up") { rig.asks.line.showing != nil && rig.asks.line.isSeen }
        }

        func test_A25_aKeyMakesTheLineSmall_andTypesAsIfTheLineWereNotThere() async {
            let rig = await AskRoomRig().settled()
            let was = rig.selection.selection
            await seen(rig, empty(rig, after: 3))
            _ = await rig.settled()
            XCTAssertTrue(rig.asks.line.isWhole, "it stays for as long as nobody touches the room")
            rig.chrome.scriptDeckTouch(.letter("Q"), down: true)
            await rig.until("small") { !rig.asks.line.isWhole }
            XCTAssertEqual(rig.store.renderValue(was.cell), "Q")
            XCTAssertNotNil(rig.asks.line.showing)
        }

        func test_A25_A14_goneOnceTheReaderIsOnTheClue_andTheMarkIsThere() async {
            let rig = await AskRoomRig().settled()
            let clue = empty(rig, after: 3)
            await seen(rig, clue)
            rig.selection.jump(to: GridSelection(cell: clue.cells[1], isAcross: true))
            await rig.until("gone") { rig.asks.line.showing == nil }
            XCTAssertEqual(rig.asks.book.asks.count, 1)
        }

        func test_A13_A25_theLineGoesWithItsAsk_whenTheClueIsFilledIn() async {
            let rig = await AskRoomRig().settled()
            let clue = empty(rig, after: 3)
            await seen(rig, clue)
            fill(clue, in: rig)
            await rig.until("gone") { rig.asks.line.showing == nil }
        }

        /// Small, it covers no letter and no key, a finger can press it, and the clue's words end before it.
        func test_A25_theSmallOne_coversNothing_onEveryPhone_atEveryTextSize() {
            let people = ["a", "b", "c", "d", "e"].map { AskSample.member($0) }
            let long = ClueEntry(number: 128, text: "", cells: [0], isAcross: false)
            for (width, height, top, bottom) in [(375.0, 667.0, 64.0, 0.0), (393, 852, 103, 34), (440, 956, 106, 34)] {
                for text in SlotTextSize.allCases {
                    let layout = SolveLayout.make(
                        screen: CGSize(width: width, height: height),
                        safeArea: SolveSafeArea(top: top, bottom: bottom), textSize: text)
                    for (count, more) in [(1, 0), (2, 1), (5, 12)] {
                        let tile = BarTile(
                            .people(Array(people.prefix(count))), tag: long.tag, more: more, label: "",
                            slot: layout.clueSlot, type: layout.slotType)
                        XCTAssertTrue(layout.clueSlot.contains(tile.frame), "in the bar, so over no letter and no key")
                        XCTAssertGreaterThanOrEqual(tile.frame.height, 44)
                        XCTAssertGreaterThanOrEqual(tile.frame.width, 44)
                        let words = layout.clueSlot.maxX - tile.reserve - ClueSlotContent.horizontalPadding
                        XCTAssertLessThanOrEqual(words, tile.frame.minX - BarTile.gap)
                        XCTAssertGreaterThan(words - layout.clueSlot.minX, layout.clueSlot.width / 2)
                    }
                }
            }
        }

        // MARK: - A26

        func test_A26_dismissedInTheRoom_theClueBarHasUndo_andNothingElseMoves() async {
            let rig = await AskRoomRig().settled()
            let was = rig.selection.selection
            let clue = empty(rig, after: 3)
            await seen(rig, clue)
            rig.asks.dismiss(clue.ref)
            XCTAssertEqual(rig.notice.said?.text, RoomNotice.askDismissed(label: clue.spokenName).text)
            _ = await rig.settled()
            XCTAssertEqual(rig.selection.selection, was)
            rig.notice.pressUndo()
            XCTAssertEqual(rig.asks.line.showing?.clue.id, clue.id)
            XCTAssertEqual(rig.port.dismissed, [])
        }

        /// Asked, they go, and then they press the ×: to read the clue.
        private func wentAndDismissed(_ rig: AskRoomRig, _ clue: ClueEntry) async {
            await seen(rig, clue)
            guard let there = rig.asks.pressLine(selection: rig.selection.selection, filled: []) else {
                return XCTFail("the line leads nowhere")
            }
            rig.selection.jump(to: there)
            _ = await rig.settled()
            rig.asks.dismiss(clue.ref)
            _ = await rig.settled()
        }

        // MARK: - A27, FLARE F10: the clue comes first

        /// What can have the clue's place.
        private enum Guest: String, CaseIterable { case ask, call, message }

        private func bring(_ guest: Guest, to rig: AskRoomRig) async {
            let words = clueWords(rig)
            switch guest {
            case .ask: rig.store.receive(notice(empty(rig, after: 5)))
            case .call: rig.store.receive(.flare(FlareNotice(userId: "ana", cell: empty(rig, after: 5).cells[0], direction: .across)))
            case .message: rig.notice.post(.endGameFailed)
            }
            await rig.until("\(guest) has the clue's place") { clueWords(rig) != words }
        }

        /// The clue's first words, as they are drawn.
        private func clueWords(_ rig: AskRoomRig) -> Data? {
            let slot = rig.layout.clueSlot
            return rig.ink(in: CGRect(x: slot.minX + 8, y: slot.minY + 4, width: slot.width * 0.5, height: slot.height - 8))
        }

        /// By everything there is to press: a letter, the keys under them, a square.
        func test_A27_F10_theFirstPress_givesTheClueItsPlaceBack_andDoesWhatItDoes() async throws {
            let presses: [(String, @MainActor (AskRoomRig) -> Void)] = [
                ("letter", { $0.chrome.scriptDeckTouch(.letter("Q"), down: true) }),
                ("arrow", { $0.chrome.scriptRoom(.verb(.nextClue)) }),
                ("square", { $0.chrome.scriptRoom(.square($0.clues.across[6].cells[1])) }),
                ("held square", { $0.hold($0.clues.across[6]) }),
            ]
            for (name, press) in presses {
                let plain = await AskRoomRig().settled()
                let was = plain.selection.selection
                press(plain)
                _ = await plain.settled()
                XCTAssertTrue(
                    plain.selection.selection != was || plain.store.renderValue(was.cell) == "Q", "\(name) does something")
                for guest in Guest.allCases {
                    let rig = await AskRoomRig().settled()
                    await bring(guest, to: rig)
                    press(rig)
                    await rig.until("the clue is back from a \(guest) by a \(name)") { clueWords(rig) == clueWords(plain) }
                    XCTAssertEqual(rig.selection.selection, plain.selection.selection, "\(guest) \(name)")
                }
            }
        }

        /// Whoever goes to a clue goes to read it. What is left is the way back, small.
        func test_A27_F12_goingToTheClue_isReadingIt() async throws {
            let clue = empty(await AskRoomRig().settled(), after: 5)
            let plain = await AskRoomRig().settled()
            plain.selection.jump(to: ClueBrowserList.rowTapTarget(clue, filled: []))
            _ = await plain.settled()
            let asked = await AskRoomRig().settled()
            await bring(.ask, to: asked)
            let there = try XCTUnwrap(asked.asks.pressLine(selection: asked.selection.selection, filled: []))
            asked.selection.jump(to: there)
            let called = await AskRoomRig().settled()
            await bring(.call, to: called)
            called.chrome.scriptRoom(.flareGo)
            for (name, rig) in [("asked", asked), ("called", called)] {
                await rig.until("the clue can be read, \(name)") { clueWords(rig) == clueWords(plain) }
                XCTAssertEqual(rig.selection.selection.cell, clue.cells[0], name)
                try rig.save("went-\(name)")
            }
            called.chrome.scriptRoom(.flareBack)
            await called.until("back where they were") { called.selection.selection.cell != clue.cells[0] }
        }

        /// A call is over the Undo, whose time waits for it.
        func test_A27_undoHasItsWholeTime_afterWhatStoodOverIt() async throws {
            let rig = await AskRoomRig().settled()
            let clue = empty(rig, after: 3)
            await seen(rig, clue)
            rig.asks.dismiss(clue.ref)
            _ = await rig.settled()
            await bring(.call, to: rig)
            XCTAssertTrue(rig.notice.places.isHeld(.room(rig.notice.gameId)))
            rig.chrome.scriptDeckTouch(.letter("Q"), down: true)
            await rig.until("the time goes on") { !rig.notice.places.isHeld(.room(rig.notice.gameId)) }
            XCTAssertEqual(rig.notice.said?.hasUndo, true)
        }

        private struct Room {
            let name: String
            var phone = AskRoomRig.Phone.proMax
            var type = DynamicTypeSize.large
            var wide: WideLayout?
        }

        private static let rooms = [
            Room(name: "phone"), Room(name: "small", phone: .se), Room(name: "largest", type: .accessibility5),
            Room(name: "pad-lists", phone: .pad, wide: .lists), Room(name: "pad-ways", phone: .pad, wide: .ways),
            Room(name: "pad-upright-lists", phone: .padUpright, wide: .lists),
            Room(name: "pad-upright-ways", phone: .padUpright, wide: .ways),
        ]

        /// The first half of the clue is as it is in a room where nobody asked anything.
        func test_A26_theClueCanBeReadAtOnceAfterIt_inEveryRoom_andUndoIsStillThere() async throws {
            for room in Self.rooms {
                let plain = await AskRoomRig(on: room.phone, type: room.type, wide: room.wide).settled()
                let clue = try XCTUnwrap(plain.clues.across.first { $0.text == "Not at home" })
                let there = ClueBrowserList.rowTapTarget(clue, filled: [])
                plain.selection.jump(to: there)
                _ = await plain.settled()
                let rig = await AskRoomRig(on: room.phone, type: room.type, wide: room.wide).settled()
                await wentAndDismissed(rig, clue)
                try rig.save("dismissed-\(room.name)")
                let words = plain.layout.clueSlot.insetBy(dx: 8, dy: 4).divided(
                    atDistance: plain.layout.clueSlot.width * 0.5, from: .minXEdge).slice
                XCTAssertEqual(rig.ink(in: words), plain.ink(in: words), room.name)
                XCTAssertEqual(rig.notice.said?.hasUndo, true, room.name)
                rig.notice.pressUndo()
                XCTAssertEqual(rig.asks.book.asks.count, 1, room.name)
            }
        }

        // MARK: - A1, A4

        func test_A1_aHeldSquare_movesTheCursorThere_directionUnchanged_andTheMoveGoesOut() async {
            let rig = await AskRoomRig().settled()
            let clue = empty(rig, after: 3)
            rig.hold(clue)
            await rig.until("the cursor is there") { rig.selection.selection.cell == clue.cells[0] }
            XCTAssertTrue(rig.selection.selection.isAcross)
            await rig.until("it has gone out") {
                rig.store.outbox.contains(.moveCursor(.init(cell: clue.cells[0], direction: .across)))
            }
            XCTAssertFalse(rig.selection.isRebusActive, "a held square is no rebus")
        }

        func test_A1_aHeldSquareOfAFilledWord_isAboutThatWord_andTheAskSaysSo() async throws {
            let rig = await AskRoomRig().settled()
            let filled = Set((0..<rig.puzzle.cellCount).filter { rig.store.renderValue($0) != nil })
            let across = try XCTUnwrap(rig.clues.across.first { ClueBrowserList.isFilled($0, filled: filled) })
            rig.hold(across, choosing: .person("leon"))
            await rig.until("asked") { !rig.port.asked.isEmpty }
            XCTAssertEqual(rig.port.asked, [AskRequest(userId: "leon", clue: across.ref, filled: true)])
            XCTAssertEqual(rig.selection.selection, GridSelection(cell: across.cells[0], isAcross: true))
        }

        // MARK: - A13

        func test_A13_theMarkOnAFilledClue_goesWhenTheCursorLeaves_andTheServerIsTold() async throws {
            let plain = await AskRoomRig().settled()
            let filled = Set((0..<plain.puzzle.cellCount).filter { plain.store.renderValue($0) != nil })
            let clue = try XCTUnwrap(plain.clues.across.last { ClueBrowserList.isFilled($0, filled: filled) })
            let name = clue.ref
            let waits = AskSample.ask(name.number, .across, by: "greg", at: 1, wasFilled: true)
            let rig = await AskRoomRig(waits: [waits], landing: name).settled()
            await rig.until("on the clue") { rig.selection.selection.cell == clue.cells[0] }
            await rig.until("the asks are in") { rig.asks.book.waitsFilled(name) }
            _ = await rig.settled()
            XCTAssertNil(rig.notice.said, "it was filled in when it was asked about (A19)")
            XCTAssertEqual(rig.port.visited, [])
            rig.selection.jump(to: GridSelection(cell: rig.clues.across[3].cells[0], isAcross: true))
            await rig.until("told") { !rig.port.visited.isEmpty }
            XCTAssertEqual(rig.port.visited, [EndAsksRequest(clue: name, askedAt: waits.askedAt)])
            XCTAssertFalse(rig.asks.book.waitsFilled(name))
        }

        func test_A4_aSpectatorAndAFinishedRoom_haveNoMenu() async throws {
            for rig in [AskRoomRig(role: .spectator), AskRoomRig(status: .completed)] {
                _ = await rig.settled()
                let was = rig.selection.selection
                rig.chrome.holdSquare(try XCTUnwrap(rig.clues.across.last?.cells[0]), choosing: .person("leon"))
                _ = await rig.settled()
                XCTAssertEqual(rig.selection.selection, was)
                XCTAssertEqual(rig.port.asked, [])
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
            XCTAssertNil(rig.notice.said)
        }

        func test_A19_aClueFilledInMeanwhile_isSaidOnce_andHasNoMark() async throws {
            let plain = await AskRoomRig().settled()
            let filled = Set((0..<plain.puzzle.cellCount).filter { plain.store.renderValue($0) != nil })
            let clue = try XCTUnwrap(
                (plain.clues.across + plain.clues.down).first { ClueBrowserList.isFilled($0, filled: filled) })
            let rig = await AskRoomRig(landing: clue.ref).settled()
            await rig.until("said") { rig.notice.said?.text == RoomNotice.clueFilledIn(label: clue.spokenName).text }
            XCTAssertEqual(rig.selection.selection.cell, clue.cells.first)
        }

        func test_A19_aFinishedRoom_opensAsOne_withNoLine() async {
            let rig = await AskRoomRig(
                status: .completed, landing: ClueName(number: 1, direction: .across)
            ).settled()
            await rig.until("nothing waits to land") { rig.asks.landing == nil }
            XCTAssertNil(rig.notice.said)
        }

        // MARK: - A7, A8

        func test_A7_everyone_callsTheHeldClue_andTheCallButtonRestsWithIt() async {
            let rig = await AskRoomRig().settled()
            let clue = empty(rig, after: 4)
            rig.hold(clue, choosing: .everyone)
            let flare = ClientMessage.flare(FlareMessage(cell: clue.cells[0], direction: .across))
            await rig.until("called") { rig.store.outbox.contains(flare) }
            XCTAssertEqual(rig.notice.said?.text, RoomNotice.flareSent(label: clue.spokenName).text)
            let away = rig.notice.said?.away
            XCTAssertEqual(away?.clue, clue.ref)
            XCTAssertEqual(
                Set(away?.people.map(\.userId) ?? []), ["leon", "mara", "greg", "guest"],
                "somebody is away, so their faces stand with the words")
            rig.hold(clue, choosing: .everyone)
            _ = await rig.settled()
            XCTAssertEqual(rig.store.outbox.filter { $0 == flare }.count, 1, "at rest (F5)")
        }

        func test_A8_withNobodyAway_theLineIsTheCallsOwn() async {
            let rig = await AskRoomRig(roster: AskRoomRig.roster(here: Set(AskRoomRig.people.map(\.id)))).settled()
            rig.hold(empty(rig), choosing: .everyone)
            await rig.until("said") { rig.notice.said != nil }
            XCTAssertEqual(rig.notice.said?.text, RoomNotice.flareSent(label: empty(rig).spokenName).text)
            XCTAssertNil(rig.notice.said?.away)
        }

        // MARK: - A6, A9

        func test_A6_aName_asksOnce_andTheMenuCloses() async {
            let rig = await AskRoomRig().settled()
            let clue = empty(rig)
            rig.hold(clue, choosing: .person("leon"))
            await rig.until("said") { rig.said == ["Asked Leon Fischer about \(clue.spokenName)"] }
            XCTAssertEqual(rig.port.asked, [AskRequest(userId: "leon", clue: clue.ref, filled: false)])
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
