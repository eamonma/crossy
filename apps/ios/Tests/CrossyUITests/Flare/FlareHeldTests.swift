// What a call to the room does in a whole room, held rule by rule: what is sent, felt, said and drawn
// (PROTOCOL.md section 9; design/solve/FLARE.md, and ASKING.md A27 for the clue bar).

#if canImport(AppKit)
    import AppKit
    import CrossyCopy
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    extension AskRoomRig {
        func calls(_ who: String, at cell: Int, _ way: Direction = .across) {
            store.receive(.flare(FlareNotice(userId: who, cell: cell, direction: way)))
        }

        /// What this person called the room to.
        var called: [FlareMessage] {
            store.outbox.compactMap { if case .flare(let one) = $0 { one } else { nil } }
        }

        func square(_ cell: Int) -> CGRect {
            let viewport = layout.gridViewport
            let board = GridCamera.initial(
                viewport: viewport.size, rows: puzzle.rows, cols: puzzle.cols,
                occlusion: layout.gridOcclusion(rows: puzzle.rows, cols: puzzle.cols)
            ).frame(rows: puzzle.rows, cols: puzzle.cols)
            let side = board.width / CGFloat(puzzle.cols)
            return CGRect(
                x: viewport.minX + board.minX + CGFloat(cell % puzzle.cols) * side,
                y: viewport.minY + board.minY + CGFloat(cell / puzzle.cols) * side, width: side, height: side)
        }

        /// The fan up under a finger, as it slides to the call key.
        func slideToCall() {
            chrome.presentReactionFan()
        }
    }

    @MainActor
    final class FlareHeldTests: XCTestCase {
        /// A room with a word to call to, and how it is drawn with nobody calling.
        private func room(isStill: Bool = true) async -> (rig: AskRoomRig, clue: ClueEntry, before: NSBitmapImageRep) {
            let rig = await AskRoomRig(roster: AskRoomRig.roster(here: ["me", "ana", "leon"]), isStill: isStill).settled()
            return (rig, rig.clues.across[6], rig.pixels(scale: 1))
        }

        private func spoken(_ names: String, _ clue: ClueEntry, count: Int = 1) -> String {
            Copy.room.flare.announce(names: names, count: count, label: clue.spokenName, clue: clue.text)
        }

        private func isPlain(_ rig: AskRoomRig, _ before: NSBitmapImageRep) -> Bool {
            rig.isDrawn(as: before, in: rig.layout.gridViewport) && rig.isDrawn(as: before, in: rig.layout.clueSlot)
        }

        // MARK: - Coming, and going by itself

        func test_aCallIsMarked_said_andSpokenOnce_movesNothing_andLeavesByItself_F7_F8_F10_F11_F13_F18() async {
            let (rig, clue, before) = await room()
            let (was, sent) = (rig.selection.selection, rig.store.outbox.count)
            let from = Date()
            rig.calls("ana", at: clue.cells[1])
            await rig.until("marked and said") {
                !rig.isDrawn(as: before, in: rig.square(clue.cells[1])) && !rig.isDrawn(as: before, in: rig.square(clue.cells[0]))
                    && !rig.isDrawn(as: before, in: rig.wordsPlace)
            }
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.deck))
            await rig.until("gone") { isPlain(rig, before) }
            XCTAssertGreaterThan(Date().timeIntervalSince(from), FlareBook.holdSeconds)
            XCTAssertEqual(rig.senses.heard, [spoken("Ana", clue)])
            XCTAssertEqual(rig.senses.felt, [])
            XCTAssertEqual(rig.selection.selection, was)
            XCTAssertEqual(rig.store.outbox.count, sent)
        }

        /// The board steps back round it for a breath, and with less motion not at all.
        func test_theBoardStepsBack_andIsBackWhileTheMarksStand_F9_F17() async {
            for isStill in [false, true] {
                let (rig, clue, _) = await room(isStill: isStill)
                // Somebody's cursor is what steps back.
                let far = rig.clues.across[1]
                rig.store.receive(.cursor(CursorMessage(userId: "leon", cell: far.cells[1], direction: .across)))
                let before = await rig.settled().pixels(scale: 1)
                rig.calls("ana", at: clue.cells[1])
                await rig.until("marked") { !rig.isDrawn(as: before, in: rig.square(clue.cells[1])) }
                var steppedBack = false
                let from = Date()
                while Date().timeIntervalSince(from) < BoardDuck.Shape.standard.total + 0.3 {
                    if !rig.isDrawn(as: before, in: rig.square(far.cells[1])) { steppedBack = true }
                    await rig.frame()
                }
                XCTAssertEqual(steppedBack, !isStill)
                XCTAssertTrue(rig.isDrawn(as: before, in: rig.square(far.cells[1])), "and is back")
                XCTAssertFalse(rig.isDrawn(as: before, in: rig.square(clue.cells[1])))
            }
        }

        // MARK: - The line

        func test_goingThere_andBack_F12() async {
            let (rig, clue, before) = await room()
            let was = rig.selection.selection
            rig.calls("ana", at: clue.cells[1])
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
            rig.chrome.scriptRoom(.flareGo)
            let there = GridSelection(cell: clue.cells[1], isAcross: true)
            await rig.until("there") { rig.selection.selection == there }
            XCTAssertTrue(
                rig.store.outbox.contains(.moveCursor(MoveCursorMessage(cell: there.cell, direction: .across))),
                "as if they had put it there")
            rig.chrome.scriptRoom(.flareBack)
            await rig.until("back, and the call is over") { rig.selection.selection == was && isPlain(rig, before) }
            XCTAssertEqual(rig.senses.heard.count, 1)
        }

        func test_theWayBackCloses_F12() async {
            let (plain, clue, _) = await room()
            plain.selection.jump(to: GridSelection(cell: clue.cells[1], isAcross: true))
            let there = await plain.settled().pixels(scale: 1)
            let (rig, _, _) = await room()
            rig.calls("ana", at: clue.cells[1])
            await rig.until("spoken") { !rig.senses.heard.isEmpty }
            rig.chrome.scriptRoom(.flareGo)
            await rig.until("the clue, and the way back at its end") {
                rig.isDrawn(as: there, in: rig.wordsPlace) && !rig.isDrawn(as: there, in: rig.pairPlace)
            }
            await rig.until("nothing of it") { isPlain(rig, there) }
            rig.chrome.scriptRoom(.flareBack)
            _ = await rig.settled()
            XCTAssertEqual(rig.selection.selection.cell, clue.cells[1], "too late")
        }

        func test_dismissed_itIsGoneAtOnce_F10_F12() async {
            let (rig, clue, before) = await room()
            rig.calls("ana", at: clue.cells[1])
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
            let from = Date()
            rig.chrome.scriptRoom(.flareDismiss)
            await rig.until("gone") { isPlain(rig, before) }
            XCTAssertLessThan(Date().timeIntervalSince(from), FlareBook.holdSeconds - 1)
        }

        /// The clue is back at the first press, and a press on what is left still goes there.
        func test_small_itStillLeadsThere_A27() async {
            let (rig, clue, before) = await room()
            rig.calls("ana", at: clue.cells[1])
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await rig.until("small") {
                rig.isDrawn(as: before, in: rig.wordsPlace) && !rig.isDrawn(as: before, in: rig.pairPlace)
            }
            XCTAssertEqual(rig.letters, ["K"])
            XCTAssertFalse(rig.isDrawn(as: before, in: rig.square(clue.cells[1])))
            rig.chrome.scriptRoom(.flareGo)
            await rig.until("there") { rig.selection.selection == GridSelection(cell: clue.cells[1], isAcross: true) }
        }

        // MARK: - Who, and how many

        func test_theSameWordIsJoined_andAnotherReplaces_F14() async {
            let (rig, clue, before) = await room()
            rig.calls("ana", at: clue.cells[0])
            rig.calls("leon", at: clue.cells[1])
            rig.calls("ana", at: clue.cells[2])
            let other = rig.clues.across[9]
            await rig.until("all three") { !rig.isDrawn(as: before, in: rig.square(clue.cells[2])) }
            XCTAssertEqual(
                rig.senses.heard, [spoken("Ana", clue), spoken("Ana and Leon Fischer", clue, count: 2)], "spoken for a new name")
            rig.calls("leon", at: other.cells[0])
            await rig.until("the other") {
                rig.isDrawn(as: before, in: rig.square(clue.cells[1])) && !rig.isDrawn(as: before, in: rig.square(other.cells[0]))
            }
            XCTAssertEqual(rig.senses.heard.last, spoken("Leon Fischer", other))
        }

        func test_theirOwn_andNoSquare_areNothing_F15() async throws {
            let (rig, clue, before) = await room()
            rig.calls("me", at: clue.cells[1])
            rig.calls("ana", at: try XCTUnwrap(rig.puzzle.blocks.first))
            _ = await rig.settled()
            XCTAssertTrue(isPlain(rig, before))
            XCTAssertEqual(rig.senses.heard, [])
        }

        // MARK: - What is over the board

        func test_underTheClueList_nothingShowsAndNothingIsKept_andTheListEndsOne_F16() async {
            let (rig, clue, before) = await room()
            rig.chrome.presentBrowser()
            _ = await rig.settled()
            rig.calls("ana", at: clue.cells[1])
            _ = await rig.settled()
            rig.chrome.settleMelt(open: false, animated: false)
            _ = await rig.settled()
            XCTAssertTrue(isPlain(rig, before))
            XCTAssertEqual(rig.senses.heard, [])
            rig.calls("ana", at: clue.cells[1])
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
            rig.chrome.presentBrowser()
            _ = await rig.settled()
            rig.chrome.settleMelt(open: false, animated: false)
            _ = await rig.settled()
            XCTAssertTrue(isPlain(rig, before))
        }

        func test_theEndOfTheGame_takesTheCall_andTheHold_F2_F10() async {
            func end(_ rig: AskRoomRig) {
                rig.store.receive(
                    .gameAbandoned(GameAbandonedMessage(seq: rig.store.seq + 1, at: AskRoomRig.time(), by: "ana")))
            }
            let (plain, clue, _) = await room()
            end(plain)
            let over = await plain.settled().pixels(scale: 1)
            let (rig, _, before) = await room()
            rig.calls("ana", at: clue.cells[1])
            await rig.until("marked") { !rig.isDrawn(as: before, in: rig.square(clue.cells[1])) }
            rig.slideToCall()
            await rig.frame()
            rig.chrome.scriptReactionFan(.callDown)
            await rig.frame()
            end(rig)
            await rig.until("cleared") { isPlain(rig, over) }
            let held = Date()
            while Date().timeIntervalSince(held) < FlareCall.holdSeconds + 0.2 { await rig.frame() }
            XCTAssertEqual(rig.called, [])
        }

        func test_aDroppedConnection_leavesIt_andTheSnapshotBringsNone_F16() async {
            let (rig, clue, before) = await room()
            rig.calls("ana", at: clue.cells[1])
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
            rig.store.connectionLost()
            rig.comesBack(to: nil)
            _ = await rig.settled()
            XCTAssertFalse(rig.isDrawn(as: before, in: rig.square(clue.cells[1])))
            await rig.until("gone") { isPlain(rig, before) }
            XCTAssertEqual(rig.senses.heard.count, 1)
        }

        // MARK: - Calling

        func test_aHoldCallsOnce_feltAndSaid_closesTheFan_andTheKeyRests_F3_F4_F5() async {
            let (rig, _, before) = await room()
            rig.slideToCall()
            await rig.until("the fan is up") { !rig.isDrawn(as: before, in: rig.layout.deck) }
            rig.chrome.scriptReactionFan(.callDown)
            await rig.until("called") { !rig.called.isEmpty }
            XCTAssertEqual(rig.called, [FlareMessage(cell: 0, direction: .across)])
            XCTAssertEqual(rig.senses.felt, [.flareSent])
            XCTAssertEqual(rig.senses.heard, [], "the line in the bar speaks for itself")
            XCTAssertEqual(rig.notice.said?.text, RoomNotice.flareSent(label: rig.clues.across[0].spokenName).text)
            XCTAssertEqual(Set(rig.notice.said?.away?.people.map(\.userId) ?? []), ["mara", "greg", "guest"])
            await rig.until("the fan is closed") { rig.isDrawn(as: before, in: rig.layout.deck) }
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.gridViewport), "their own board has no marks")
            for way in [ReactionFanScriptStep.callDown, .callUp] { rig.chrome.scriptReactionFan(way); await rig.frame() }
            rig.hold(rig.clues.across[6], choosing: .everyone)
            _ = await rig.settled()
            XCTAssertEqual(rig.called.count, 1, "at rest, from the key and from a clue's menu")
        }

        func test_aShortHoldCallsNobody_andATapSaysHow_F3() async {
            let (rig, _, before) = await room()
            rig.slideToCall()
            await rig.frame()
            rig.chrome.scriptReactionFan(.callDown)
            await rig.frame()
            rig.chrome.scriptReactionFan(.callUp)
            _ = await rig.settled()
            XCTAssertNil(rig.notice.said, "a slide that goes on is no tap")
            rig.chrome.scriptReactionFan(.release(over: nil, onKey: true))
            await rig.until("the fan stands") { !rig.isDrawn(as: before, in: rig.layout.deck) }
            rig.chrome.scriptReactionFan(.callDown)
            await rig.frame()
            rig.chrome.scriptReactionFan(.callUp)
            await rig.until("how") { rig.notice.said?.text == RoomNotice.flareHoldHint.text }
            XCTAssertEqual(rig.called, [])
        }

        // MARK: - Two things in the bar

        func test_aCallComesBeforeAMessage_andAfterWhatAVoteCameTo() async {
            let (rig, clue, before) = await room()
            rig.notice.post(.endGameFailed)
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
            let message = rig.pixels(scale: 1)
            rig.calls("ana", at: clue.cells[1])
            await rig.until("the call") { !rig.isDrawn(as: message, in: rig.wordsPlace) }
            let (voted, _, _) = await room()
            let vote = voted.opensVote()
            await voted.frame()
            voted.closesVote(vote, .failed, .rejected)
            let result = await voted.settled().pixels(scale: 1)
            voted.calls("ana", at: clue.cells[1])
            await voted.until("marked") { !voted.isDrawn(as: result, in: voted.square(clue.cells[1])) }
            _ = await voted.settled()
            XCTAssertTrue(voted.isDrawn(as: result, in: voted.layout.clueSlot), "it stands until the first press")
            voted.chrome.scriptDeckTouch(.letter("K"), down: true)
            await voted.until("the clue, and the call small") {
                voted.isDrawn(as: before, in: voted.wordsPlace) && !voted.isDrawn(as: before, in: voted.pairPlace)
            }
        }

        /// For a person to look at, and to hold against the same ones from before a change.
        func testPictures() async throws {
            try XCTSkipUnless(ProcessInfo.processInfo.environment["ROOM_PICTURES"] != nil)
            for (phone, ground, type, name) in [
                (AskRoomRig.Phone.proMax, GridGround.studio, DynamicTypeSize.large, "phone"), (.se, .observatory, .large, "se-dark"),
                (.proMax, .observatory, .accessibility5, "largest-dark"), (.pad, .studio, .large, "pad"),
            ] {
                let rig = await AskRoomRig(
                    on: phone, ground: ground, roster: AskRoomRig.roster(here: ["me", "ana", "leon"]), type: type
                ).settled()
                let clue = rig.clues.across[6]
                rig.calls("ana", at: clue.cells[1])
                try await rig.settled().save("call-\(name)")
                rig.calls("leon", at: clue.cells[2])
                try await rig.settled().save("call-\(name)-joined")
                rig.chrome.scriptDeckTouch(.letter("K"), down: true)
                try await rig.settled().save("call-\(name)-small")
                rig.chrome.scriptRoom(.flareGo)
                try await rig.settled().save("call-\(name)-went")
                rig.chrome.scriptRoom(.flareDismiss)
                rig.slideToCall()
                await rig.frame()
                rig.chrome.scriptReactionFan(.callDown)
                await rig.until("called") { !rig.called.isEmpty }
                try await rig.settled().save("call-\(name)-sent")
            }
        }
    }
#endif
