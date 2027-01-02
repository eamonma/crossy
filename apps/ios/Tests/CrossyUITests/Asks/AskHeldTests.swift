// Being asked in a whole room, where AskRoomTests has not already held it: what is spoken and felt, what is over the
// bar, and how a room is left (design/solve/ASKING.md A9, A11, A13 to A15, A25 to A27).

#if canImport(AppKit)
    import AppKit
    import CrossyCopy
    import CrossyProtocol
    import CrossyStore
    import XCTest

    @testable import CrossyUI

    @MainActor
    extension AskRoomRig {
        func asks(_ who: String, about clue: ClueEntry, at second: Int = 1, isFilled: Bool = false) {
            store.receive(
                .asked(AskedNotice(by: who, clue: clue.ref, askedAt: AskSample.time(second), wasFilled: isFilled)))
        }

        func opensList() async {
            chrome.presentBrowser()
            _ = await settled()
        }

        func closesList() async {
            chrome.settleMelt(open: false, animated: false)
            _ = await settled()
        }
    }

    @MainActor
    final class AskHeldTests: XCTestCase {
        private func room(
            waits: [ClueAsk] = []
        ) async -> (rig: AskRoomRig, clue: ClueEntry, before: NSBitmapImageRep) {
            let rig = await AskRoomRig(waits: waits).settled()
            // Near the top of the list, with a square to fill, and not the reader's own.
            return (rig, rig.clues.across[3], rig.pixels(scale: 1))
        }

        func test_anAskIsSpokenOnce_andIsInTheBar_andInTheList_A11_A14() async {
            let (rig, clue, before) = await room()
            await rig.opensList()
            let list = rig.pixels(scale: 1)
            await rig.closesList()
            rig.asks("leon", about: clue)
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
            XCTAssertEqual(
                rig.senses.heard,
                [Copy.asking.askedClue(names: "Leon Fischer", label: clue.spokenName, clue: clue.text)])
            XCTAssertEqual(rig.senses.felt, [])
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.gridViewport), "no square is marked")
            await rig.opensList()
            XCTAssertTrue(rig.isDrawn(as: list, in: rig.wordsPlace), "the list is headed by the reader's clue")
            XCTAssertFalse(rig.isDrawn(as: list, in: rig.layout.deck), "and has who asked on the other")
        }

        /// A call under the list is missed. An ask waits for its reader.
        func test_underTheClueList_itWaits_whole_A14_A15() async {
            let (rig, clue, before) = await room()
            await rig.opensList()
            rig.asks("leon", about: clue)
            _ = await rig.settled()
            XCTAssertFalse(rig.asks.line.isSeen)
            await rig.closesList()
            XCTAssertTrue(rig.asks.line.isSeen && rig.asks.line.isWhole)
            XCTAssertFalse(rig.isDrawn(as: before, in: rig.wordsPlace))
            XCTAssertEqual(rig.senses.heard.count, 1)
        }

        func test_oneThatWaitedAsTheRoomOpened_isInTheList_andSaysNothing_A15_A25() async {
            let (plain, clue, before) = await room()
            await plain.opensList()
            let list = plain.pixels(scale: 1)
            let (rig, _, _) = await room(
                waits: [AskSample.ask(clue.number, .across, by: "leon", name: "Leon Fischer")])
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.clueSlot))
            XCTAssertEqual(rig.senses.heard, [])
            await rig.opensList()
            XCTAssertFalse(rig.isDrawn(as: list, in: rig.layout.deck))
        }

        func test_aMessageIsReadFirst_andTheAskIsBackAsItWas_A14() async {
            let (rig, clue, before) = await room()
            rig.asks("leon", about: clue)
            await rig.until("said") { rig.asks.line.isSeen && !rig.isDrawn(as: before, in: rig.wordsPlace) }
            let asked = await rig.settled().pixels(scale: 1)
            rig.notice.post(.linkCopied)
            await rig.until("the message") { !rig.asks.line.isSeen && !rig.isDrawn(as: asked, in: rig.wordsPlace) }
            await rig.until("the ask") { rig.isDrawn(as: asked, in: rig.layout.clueSlot) }
            XCTAssertTrue(rig.asks.line.isWhole)
        }

        /// What a vote came to has the words until the first press, which makes the ask small too.
        func test_underWhatAVoteCameTo_itWaits_A14_A27() async {
            let (rig, clue, before) = await room()
            let vote = rig.opensVote()
            await rig.frame()
            rig.closesVote(vote, .failed, .rejected)
            let result = await rig.settled().pixels(scale: 1)
            rig.asks("leon", about: clue)
            _ = await rig.settled()
            XCTAssertTrue(rig.isDrawn(as: result, in: rig.layout.clueSlot))
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await rig.until("the clue, and who asked at its end") {
                rig.isDrawn(as: before, in: rig.wordsPlace) && !rig.isDrawn(as: before, in: rig.pairPlace)
            }
        }

        /// About the clue they are on already: there is nowhere to go, and the next key is the end of the line.
        func test_aboutTheReadersOwnClue_A14_A25() async {
            let (rig, _, before) = await room()
            rig.asks("leon", about: rig.clues.across[0])
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await rig.until("gone") { rig.asks.line.showing == nil && rig.isDrawn(as: before, in: rig.wordsPlace) }
            XCTAssertEqual(rig.asks.book.asks.count, 1, "the mark is where the clue is")
        }

        func test_whoeverIsAskedFromTheMenu_isFeltAndSaid_A9() async {
            let (rig, clue, _) = await room()
            rig.hold(clue, choosing: .person("leon"))
            await rig.until("said") { rig.notice.said?.text == RoomNotice.asked(name: "Leon Fischer", label: clue.spokenName).text }
            XCTAssertEqual(rig.senses.felt, [.asked])
            XCTAssertEqual(rig.port.asked.map(\.userId), ["leon"])
        }

        func test_theEndOfTheGame_takesEveryMarkAndLine_andWhatCouldBeUndone_A13_A26() async {
            func end(_ rig: AskRoomRig) {
                rig.store.receive(
                    .gameAbandoned(GameAbandonedMessage(seq: rig.store.seq + 1, at: AskRoomRig.time(), by: "ana")))
            }
            let (plain, clue, _) = await room()
            end(plain)
            let over = await plain.settled().pixels(scale: 1)
            let (rig, _, _) = await room()
            rig.asks("leon", about: clue)
            rig.asks("leon", about: rig.clues.across[9], at: 2)
            await rig.until("asked") { rig.asks.line.isSeen && rig.asks.book.asks.count == 2 }
            rig.asks.dismiss(rig.clues.across[9].ref)
            end(rig)
            await rig.until("the server is told") { rig.port.dismissed.map(\.clue) == [rig.clues.across[9].ref] }
            await rig.until("nothing of it") { rig.asks.line.showing == nil && rig.isDrawn(as: over, in: rig.layout.clueSlot) }
            XCTAssertEqual(rig.asks.book.asks, [])
            let was = rig.selection.selection
            rig.hold(clue)
            _ = await rig.settled()
            XCTAssertEqual(rig.selection.selection, was, "no square has a menu (A4)")
        }

        func test_leavingTheRoom_isLeavingTheClue_A13() async {
            let (rig, clue, _) = await room()
            rig.selection.jump(to: GridSelection(cell: clue.cells[0], isAcross: true))
            _ = await rig.settled()
            rig.asks("leon", about: clue, isFilled: true)
            await rig.until("asked") { rig.asks.book.asks.count == 1 }
            _ = await rig.settled()
            XCTAssertEqual(rig.port.visited, [])
            rig.leave()
            await rig.until("the server is told") { rig.port.visited.map(\.clue) == [clue.ref] }
        }

        func test_aDroppedConnection_leavesTheLine_andReadsWhatWaitsAgain_A15() async {
            let (rig, clue, _) = await room()
            rig.port.waits = RoomAsks(muted: false, asks: [AskSample.ask(clue.number, .across, by: "leon", at: 1)])
            rig.asks("leon", about: clue)
            await rig.until("asked") { rig.asks.line.isSeen }
            let asked = await rig.settled().pixels(scale: 1)
            let reads = rig.port.reads
            rig.store.connectionLost()
            rig.comesBack(to: nil)
            await rig.until("read again") { rig.port.reads == reads + 1 }
            _ = await rig.settled()
            XCTAssertTrue(rig.isDrawn(as: asked, in: rig.layout.clueSlot))
            XCTAssertEqual(rig.senses.heard.count, 1)
        }
    }
#endif
