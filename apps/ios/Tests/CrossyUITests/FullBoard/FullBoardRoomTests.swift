// A full board that is wrong, in a whole room on the store's own events (design/check-vote/UX.md U12).
// FULL_BOARD_PICTURES names a folder to draw it into, for a person to look at.

#if canImport(AppKit)
    import AppKit
    import CrossyCopy
    import CrossyDesign
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class FullBoardRoomTests: XCTestCase {
        private func letter(_ rig: AskRoomRig, _ cell: Int, _ value: String?, by: String = "ana", isWrong: Bool = false) {
            rig.store.receive(
                .cellSet(
                    CellSetMessage(
                        seq: rig.store.seq + 1, cell: cell, value: value, by: by, commandId: "theirs",
                        at: "2026-12-27T19:20:11Z", fullButWrong: isWrong)))
        }

        private func openSquares(_ rig: AskRoomRig) -> [Int] {
            (0..<rig.puzzle.cellCount).filter { !rig.puzzle.blocks.contains($0) && rig.store.renderValue($0) == nil }
        }

        /// The room with a letter in every square but one.
        private func nearlyFull(
            on phone: AskRoomRig.Phone = .proMax, ground: GridGround = .studio, type: DynamicTypeSize = .large,
            role: Role = .host, roster: [Participant]? = nil, wide: WideLayout? = nil
        ) async -> (rig: AskRoomRig, last: Int) {
            let rig = await AskRoomRig(on: phone, ground: ground, roster: roster, role: role, type: type, wide: wide)
                .settled()
            let open = openSquares(rig)
            for cell in open.dropLast() { letter(rig, cell, ["A", "E", "R", "S", "T"][cell % 5]) }
            await rig.frame()
            return (rig, open.last!)
        }

        private func said(_ rig: AskRoomRig) -> PlaceMessage? { rig.notice.places.said[.fullBoard("rig")] }
        private func proposals(_ rig: AskRoomRig) -> Int {
            rig.store.outbox.count { if case .checkPuzzle = $0 { true } else { false } }
        }
        private func opened(_ rig: AskRoomRig, by: String, _ electorate: [String]) {
            rig.store.receive(
                .checkVoteOpened(
                    CheckVoteOpenedMessage(
                        seq: rig.store.seq + 1, by: by, electorate: electorate, needed: electorate.count / 2 + 1,
                        expiresAt: "2099-01-01T00:00:00Z", commandId: "o", at: "2026-12-27T19:20:11Z")))
        }

        func testTheLastLetterSaysSo_andCheckPuzzleAsksTheRoom_andAVoteTakesItsPlace() async throws {
            let (rig, last) = await nearlyFull()
            XCTAssertNil(said(rig))
            letter(rig, last, "Q", isWrong: true)
            await rig.until("it is said") { said(rig) != nil }
            XCTAssertEqual(said(rig)?.text, Copy.check.full.notRight)
            XCTAssertEqual(said(rig)?.way, Copy.check.action)
            XCTAssertEqual(said(rig)?.isHeld, true, "there is somebody to ask")
            XCTAssertNil(said(rig)?.text.rangeOfCharacter(from: .decimalDigits), "INV-6: neither which squares nor how many")
            rig.notice.places.press(.fullBoard("rig"))
            XCTAssertEqual(proposals(rig), 1)
            XCTAssertNil(said(rig))
            opened(rig, by: "me", ["ana", "me"])
            for _ in 0..<3 { await rig.frame() }
            XCTAssertNil(said(rig))
        }

        /// Where Check puzzle is in the bar.
        private func button(_ rig: AskRoomRig) -> CGPoint {
            CGPoint(x: rig.layout.clueSlot.maxX - 50, y: rig.layout.clueSlot.midY)
        }

        func testAShortPressAsksNobody_andAHoldAsksTheRoomOnce() async throws {
            let (rig, last) = await nearlyFull()
            letter(rig, last, "Q", isWrong: true)
            await rig.until("it is said") { said(rig) != nil }
            _ = await rig.settled()
            let rests = rig.ink(in: rig.layout.clueSlot)
            rig.finger(.leftMouseDown, at: button(rig))
            await rig.until("the fill has begun") { rig.ink(in: rig.layout.clueSlot) != rests }
            rig.finger(.leftMouseUp, at: button(rig))
            await rig.until("the fill has gone") { rig.ink(in: rig.layout.clueSlot) == rests }
            XCTAssertEqual(proposals(rig), 0)
            XCTAssertNotNil(said(rig), "the words stay, whole")

            rig.finger(.leftMouseDown, at: button(rig))
            await rig.until("the room is asked") { proposals(rig) == 1 }
            rig.finger(.leftMouseUp, at: button(rig))
            for _ in 0..<3 { await rig.frame() }
            XCTAssertEqual(proposals(rig), 1)
            XCTAssertNil(said(rig))
        }

        func testTheButtonIsHeldOnlyWhileThereIsSomebodyToAsk() async {
            let (rig, last) = await nearlyFull(roster: AskRoomRig.roster(here: ["me", "ana"]))
            letter(rig, last, "Q", isWrong: true)
            await rig.until("it is said") { said(rig) != nil }
            let id = said(rig)?.id
            rig.store.receive(.playerDisconnected(PlayerDisconnectedMessage(userId: "ana")))
            await rig.until("it is pressed") { said(rig)?.isHeld == false }
            XCTAssertEqual(said(rig)?.id, id, "the same words, and not said again")
        }

        func testARightBoardSaysNothing_howeverLongTheFinishTakes() async {
            let (rig, last) = await nearlyFull()
            letter(rig, last, "Q")
            for _ in 0..<20 { await rig.frame() }
            XCTAssertNil(said(rig))
        }

        func testAKeyGivesTheClueBack_andTheSmallOneOpensTheWords_andAsksNothing() async throws {
            let (rig, last) = await nearlyFull()
            let clue = rig.ink(in: words(rig))
            letter(rig, last, "Q", isWrong: true)
            await rig.until("the words have the bar") { rig.ink(in: words(rig)) != clue }
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await rig.until("the clue has the bar") { rig.ink(in: words(rig)) == clue }
            XCTAssertNotNil(said(rig), "small at the end")
            XCTAssertEqual(said(rig)?.opensFirst, true)
            XCTAssertEqual(proposals(rig), 0)
        }

        func testASquareClearedHereTakesItAway_beforeTheRoomHasSaidSo_andTheNextFullBoardSaysItAgain() async {
            let (rig, last) = await nearlyFull()
            letter(rig, last, "Q", isWrong: true)
            await rig.until("it is said") { said(rig) != nil }
            rig.store.clearCell(cell: last, commandId: "mine")
            await rig.until("it is gone") { said(rig) == nil }
            letter(rig, last, nil)
            letter(rig, last, "Z", isWrong: true)
            for _ in 0..<3 { await rig.frame() }
            XCTAssertNil(said(rig), "the clear is still on its way, and would empty the square")
        }

        func testWhoeverOnlyWatchesIsNotTold_andLeavingTheRoomTakesItAway() async {
            let (watching, last) = await nearlyFull(role: .spectator)
            letter(watching, last, "Q", isWrong: true)
            for _ in 0..<5 { await watching.frame() }
            XCTAssertNil(said(watching))

            let (rig, square) = await nearlyFull()
            letter(rig, square, "Q", isWrong: true)
            await rig.until("it is said") { said(rig) != nil }
            rig.leave()
            await rig.until("it is gone") { said(rig) == nil }
        }

        /// Somebody alone is asked first, so the press sends nothing.
        func testSomebodyAloneIsAskedFirst() async {
            let alone = AskRoomRig.roster(here: ["me"])
            let (rig, last) = await nearlyFull(roster: alone)
            letter(rig, last, "Q", isWrong: true)
            await rig.until("it is said") { said(rig) != nil }
            XCTAssertEqual(said(rig)?.isHeld, false)
            rig.notice.places.press(.fullBoard("rig"))
            for _ in 0..<3 { await rig.frame() }
            XCTAssertEqual(proposals(rig), 0)
        }

        /// Where the clue's own words are, and its message's.
        private func words(_ rig: AskRoomRig) -> CGRect {
            let slot = rig.layout.clueSlot
            return CGRect(x: slot.minX, y: slot.minY, width: slot.width / 2, height: slot.height)
        }

        func testPictures() async throws {
            guard let folder = ProcessInfo.processInfo.environment["FULL_BOARD_PICTURES"] else {
                throw XCTSkip("FULL_BOARD_PICTURES names no folder")
            }
            func save(_ rig: AskRoomRig, _ name: String) throws {
                try XCTUnwrap(rig.pixels().representation(using: .png, properties: [:]))
                    .write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
            }
            for (phone, ground, type, name) in [
                (AskRoomRig.Phone.proMax, GridGround.studio, DynamicTypeSize.large, "large-day"),
                (.proMax, .observatory, .large, "large-night"), (.se, .studio, .large, "small-day"),
                (.se, .observatory, .large, "small-night"), (.proMax, .studio, .accessibility5, "large-largest"),
                (.se, .studio, .accessibility5, "small-largest"),
            ] {
                let (rig, last) = await nearlyFull(on: phone, ground: ground, type: type)
                _ = await rig.settled()
                try save(rig, "\(name)-before")
                letter(rig, last, "Q", isWrong: true)
                await rig.until("it is said") { said(rig) != nil }
                _ = await rig.settled()
                try save(rig, "\(name)-says")
                rig.finger(.leftMouseDown, at: button(rig))
                for _ in 0..<12 { await rig.frame() }
                try save(rig, "\(name)-held")
                rig.finger(.leftMouseUp, at: button(rig))
                rig.chrome.scriptDeckTouch(.letter("K"), down: true)
                _ = await rig.settled()
                try save(rig, "\(name)-small")
            }
            // A tablet whole, on its side and upright, and its halves and a third with another app beside it.
            func split(_ width: CGFloat) -> AskRoomRig.Phone {
                AskRoomRig.Phone(name: "split", size: CGSize(width: width, height: 834), safe: AskRoomRig.Phone.pad.safe)
            }
            for (pad, wide, name) in [
                (AskRoomRig.Phone.pad, WideLayout.lists, "pad-lists"), (.pad, .ways, "pad-ways"),
                (.padUpright, .lists, "pad-upright-lists"), (.padUpright, .ways, "pad-upright-ways"),
                (split(600), .lists, "pad-half"), (split(375), .lists, "pad-third"),
            ] {
                let (rig, last) = await nearlyFull(on: pad, wide: wide)
                letter(rig, last, "Q", isWrong: true)
                await rig.until("it is said") { said(rig) != nil }
                _ = await rig.settled()
                try save(rig, "\(name)-says")
                rig.chrome.scriptDeckTouch(.letter("K"), down: true)
                _ = await rig.settled()
                try save(rig, "\(name)-small")
            }
        }
    }
#endif
