// Reacting in a whole room: what the fan does, and what is sent, felt and drawn (PROTOCOL.md section 9;
// design/solve/UX.md, the reaction key).

#if canImport(AppKit)
    import AppKit
    import CrossyProtocol
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    extension AskRoomRig {
        func reacts(_ who: String, _ emoji: String, at cell: Int) {
            store.receive(.reaction(ReactionMessage(userId: who, emoji: emoji, cell: cell)))
        }

        var reacted: [ReactMessage] {
            store.outbox.compactMap { if case .react(let one) = $0 { one } else { nil } }
        }

        func fan(_ steps: ReactionFanScriptStep...) async {
            for step in steps {
                chrome.scriptReactionFan(step)
                await frame()
            }
        }
    }

    @MainActor
    final class ReactHeldTests: XCTestCase {
        private let five = ReactionPolicy.defaultSet

        private func room(
            role: Role = .host, isStill: Bool = true, five: ReactionSetStore? = nil
        ) async -> (AskRoomRig, NSBitmapImageRep) {
            let rig = await AskRoomRig(
                roster: AskRoomRig.roster(here: ["me", "ana", "leon"], as: role), role: role, isStill: isStill, five: five
            ).settled()
            return (rig, rig.pixels(scale: 1))
        }

        private func isClosed(_ rig: AskRoomRig, _ before: NSBitmapImageRep) -> Bool {
            rig.isDrawn(as: before, in: rig.layout.deck)
        }

        // MARK: - Sending

        func test_aSlide_sendsWhereTheReaderStands_felt_andStandsThereFiveSeconds() async {
            for isStill in [true, false] {
                let (rig, before) = await room(isStill: isStill)
                rig.selection.jump(to: GridSelection(cell: 20, isAcross: true))
                let there = await rig.settled().pixels(scale: 1)
                await rig.fan(.slide(1))
                await rig.until("the fan is up") { !isClosed(rig, before) }
                let from = Date()
                await rig.fan(.release(over: 1, onKey: false))
                XCTAssertEqual(rig.reacted, [ReactMessage(emoji: five[1], cell: 20)])
                XCTAssertEqual(rig.senses.felt, [.reactionSent])
                await rig.until("on the board") { !rig.isDrawn(as: there, in: rig.square(20)) }
                await rig.until("the fan is closed") { isClosed(rig, before) }
                await rig.until("gone") { rig.isDrawn(as: there, in: rig.layout.gridViewport) }
                XCTAssertGreaterThan(Date().timeIntervalSince(from), ReactionPolicy.decaySeconds - 0.5)
            }
        }

        func test_aSlideThatLetsGoElsewhere_sendsNothing() async {
            let (rig, before) = await room()
            await rig.fan(.slide(1), .slide(nil), .release(over: nil, onKey: false))
            await rig.until("closed") { isClosed(rig, before) }
            XCTAssertEqual(rig.reacted, [])
            XCTAssertEqual(rig.senses.felt, [])
        }

        func test_sixInASecond_areFive() async {
            let (rig, _) = await room()
            for _ in 0..<6 { await rig.fan(.slide(0), .release(over: 0, onKey: false)) }
            XCTAssertEqual(rig.reacted.count, ReactionPolicy.maxSendsPerSecond)
            XCTAssertEqual(rig.senses.felt.count, ReactionPolicy.maxSendsPerSecond)
        }

        /// Whoever watches reacts as anybody does, and so does a room that was ended.
        func test_whoeverWatches_andAnEndedRoom_react() async {
            let (rig, _) = await room(role: .spectator)
            await rig.fan(.slide(2), .release(over: 2, onKey: false))
            XCTAssertEqual(rig.reacted.map(\.emoji), [five[2]])
            rig.store.receive(.gameAbandoned(GameAbandonedMessage(seq: rig.store.seq + 1, at: AskRoomRig.time(), by: "ana")))
            _ = await rig.settled()
            await rig.fan(.slide(3), .release(over: 3, onKey: false))
            XCTAssertEqual(rig.reacted.map(\.emoji), [five[2], five[3]])
        }

        // MARK: - The fan that stands

        func test_aTapStandsTheFan_untilThreeSecondsOfNothing() async {
            let (rig, before) = await room()
            await rig.fan(.hold, .release(over: nil, onKey: true))
            await rig.until("it stands") { !isClosed(rig, before) }
            let from = Date()
            await rig.until("it closes") { isClosed(rig, before) }
            XCTAssertGreaterThan(Date().timeIntervalSince(from), ReactionFanModel.tapOpenIdleSeconds - 0.5)
            await rig.fan(.hold, .release(over: nil, onKey: true), .tapEmoji(4))
            XCTAssertEqual(rig.reacted.map(\.emoji), [five[4]])
            await rig.until("sent, so closed") { isClosed(rig, before) }
        }

        func test_aKeyClosesIt_andIsALetter() async {
            let (rig, before) = await room()
            await rig.fan(.hold, .release(over: nil, onKey: true))
            await rig.until("it stands") { !isClosed(rig, before) }
            let from = Date()
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await rig.until("typed") { rig.letters == ["K"] }
            rig.chrome.scriptDeckTouch(.letter("K"), down: false)
            await rig.until("closed") { isClosed(rig, before) }
            XCTAssertLessThan(Date().timeIntervalSince(from), ReactionFanModel.tapOpenIdleSeconds - 0.5)
            XCTAssertEqual(rig.reacted, [])
        }

        /// A vote waits for the fan, and has the keyboard after it.
        func test_aVoteWaitsForTheFan() async {
            let (rig, before) = await room()
            await rig.fan(.slide(0))
            let open = await rig.settled().pixels(scale: 1)
            _ = rig.opensVote()
            await rig.until("the small pair") { !rig.isDrawn(as: before, in: rig.pairPlace) }
            XCTAssertTrue(rig.isDrawn(as: open, in: rig.layout.deck))
            XCTAssertFalse(rig.vote.footprint.hasKeyboard)
            await rig.fan(.release(over: nil, onKey: false))
            await rig.until("two keys") { rig.vote.footprint.hasKeyboard }
        }

        // MARK: - The person's own five

        func test_anotherFive_closesTheFan_andIsWhatIsSent_D25() async throws {
            let suite = "react.held"
            let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
            defer { defaults.removePersistentDomain(forName: suite) }
            let sets = ReactionSetStore(defaults: defaults)
            let (rig, before) = await room(five: sets)
            await rig.fan(.hold, .release(over: nil, onKey: true))
            await rig.until("it stands") { !isClosed(rig, before) }
            let own = ["🎉", "🤔", "🐐", "💀", "😭"]
            sets.mirror(fromServer: own)
            await rig.until("closed") { isClosed(rig, before) }
            await rig.fan(.slide(0), .release(over: 0, onKey: false))
            XCTAssertEqual(rig.reacted.map(\.emoji), [own[0]])
        }

        // MARK: - Somebody else's

        func test_anybodysIsDrawn_andFeltOnlyNearTheReadersWord() async throws {
            let (rig, before) = await room()
            let far = rig.clues.across[9].cells[1]
            rig.reacts("ana", "🦩", at: far)
            await rig.until("drawn") { !rig.isDrawn(as: before, in: rig.square(far)) }
            XCTAssertEqual(rig.senses.felt, [], "seen across the board, and not felt")
            rig.reacts("ana", "🦩", at: 1)
            await rig.until("drawn") { !rig.isDrawn(as: before, in: rig.square(1)) }
            XCTAssertEqual(rig.senses.felt, [.reactionLanded])
            XCTAssertEqual(rig.reacted, [])
        }

        func test_onNoSquare_itIsNothing() async throws {
            let (rig, before) = await room()
            for cell in [-1, rig.puzzle.cellCount, try XCTUnwrap(rig.puzzle.blocks.min())] { rig.reacts("ana", "🔥", at: cell) }
            _ = await rig.settled()
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.gridViewport))
            XCTAssertEqual(rig.senses.felt, [])
        }

        /// For a person to look at, and to hold against the same ones from before a change.
        func testPictures() async throws {
            try XCTSkipUnless(ProcessInfo.processInfo.environment["ROOM_PICTURES"] != nil)
            for (phone, ground, name) in [
                (AskRoomRig.Phone.proMax, GridGround.studio, "phone"), (.se, .observatory, "se-dark"), (.pad, .studio, "pad"),
            ] {
                let rig = await AskRoomRig(on: phone, ground: ground).settled()
                await rig.fan(.slide(1))
                try await rig.settled().save("react-\(name)-slide")
                await rig.fan(.release(over: 1, onKey: false))
                rig.reacts("ana", "🦩", at: rig.clues.across[6].cells[1])
                try await rig.settled().save("react-\(name)-sent")
                await rig.fan(.hold, .release(over: nil, onKey: true))
                try await rig.settled().save("react-\(name)-stands")
            }
        }
    }
#endif
