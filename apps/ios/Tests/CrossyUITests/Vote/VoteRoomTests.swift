// A check vote in a whole room, on the store's own events and snapshots (PROTOCOL.md sections 4, 6 and 10).
// VOTE_PICTURES names a folder to draw it into, for a person to look at.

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
    final class VoteRoomTests: XCTestCase {
        private var seq = 0

        /// The room, full, with a square or two wrong, and so many people in it.
        private func room(
            _ count: Int = 3, on phone: AskRoomRig.Phone = .proMax, ground: GridGround = .studio,
            type: DynamicTypeSize = .large, role: Role = .host, isStill: Bool = true
        ) async -> AskRoomRig {
            seq = 0
            let rig = AskRoomRig(on: phone, ground: ground, roster: Self.people(count), role: role, type: type, isStill: isStill)
            return await rig.settled()
        }

        private static func people(_ count: Int) -> [Participant] {
            VoteSample.people.prefix(count).enumerated().map { i, one in
                Participant(
                    userId: one.id, displayName: one.name, avatarUrl: nil, color: IdentityRoster.wire(slot: i % 12),
                    role: i == 0 ? .host : .solver, connected: true)
            }
        }

        private static func time(_ seconds: Double) -> String {
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            return formatter.string(from: Date(timeIntervalSinceNow: seconds))
        }

        private func next() -> Int { seq += 1; return seq }

        @discardableResult
        private func open(_ rig: AskRoomRig, by: String = "mara", _ electorate: [String], seconds: Double = 30) -> Int {
            let vote = next()
            rig.store.receive(
                .checkVoteOpened(
                    CheckVoteOpenedMessage(
                        seq: vote, by: by, electorate: electorate.sorted(), needed: electorate.count / 2 + 1,
                        expiresAt: Self.time(seconds), commandId: "o", at: Self.time(0))))
            return vote
        }

        private func cast(_ rig: AskRoomRig, _ vote: Int, _ by: String, _ approve: Bool) {
            rig.store.receive(
                .checkVoteCast(
                    CheckVoteCastMessage(
                        seq: next(), voteSeq: vote, by: by, approve: approve, commandId: "b", at: Self.time(0))))
        }

        private func close(_ rig: AskRoomRig, _ vote: Int, _ outcome: CheckVoteOutcome, _ reason: CheckVoteCloseReason?) {
            rig.store.receive(
                .checkVoteClosed(
                    CheckVoteClosedMessage(seq: next(), voteSeq: vote, outcome: outcome, reason: reason, at: Self.time(0))))
        }

        private func ballots(_ rig: AskRoomRig) -> [String] {
            rig.store.outbox.compactMap {
                if case .castCheckVote(let one) = $0 { return "\(one.voteSeq) \(one.approve)" }
                return nil
            }
        }

        private func save(_ rig: AskRoomRig, _ name: String) throws {
            guard let folder = ProcessInfo.processInfo.environment["VOTE_PICTURES"] else { return }
            try XCTUnwrap(rig.pixels().representation(using: .png, properties: [:]))
                .write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(name).png"))
        }

        private func wait(_ seconds: Double, _ rig: AskRoomRig) async {
            let until = Date().addingTimeInterval(seconds)
            while Date() < until { await rig.frame() }
        }

        /// Whether anything in this part of the picture is not as it was. Two drawings of one thing can be a level
        /// apart.
        private func changed(_ rig: AskRoomRig, from before: NSBitmapImageRep, in area: CGRect) -> Bool {
            let now = rig.pixels(scale: 1)
            for x in stride(from: Int(area.minX) + 4, to: Int(area.maxX) - 4, by: 7) {
                for y in stride(from: Int(area.minY) + 4, to: Int(area.maxY) - 4, by: 7)
                where Self.far(now.colorAt(x: x, y: y), before.colorAt(x: x, y: y)) { return true }
            }
            return false
        }

        private static func far(_ a: NSColor?, _ b: NSColor?) -> Bool {
            guard let a, let b else { return true }
            return max(
                abs(a.redComponent - b.redComponent), abs(a.greenComponent - b.greenComponent),
                abs(a.blueComponent - b.blueComponent)) > 0.03
        }

        // MARK: - The turn

        func testTheKeyboardTurns_andNothingAboveItMoves_andTheLettersComeBack() async throws {
            let rig = await room()
            let before = rig.pixels(scale: 1)
            let (deck, board) = (rig.layout.deck, rig.layout.gridViewport)
            let vote = open(rig, ["me", "mara", "leon"])
            await wait(0.8, rig)
            XCTAssertTrue(changed(rig, from: before, in: deck))
            XCTAssertFalse(changed(rig, from: before, in: board), "the board is to be read")
            XCTAssertFalse(changed(rig, from: before, in: rig.layout.clueSlot), "and so is the clue")
            try save(rig, "keys-asked")
            close(rig, vote, .cancelled, .terminal)
            await wait(2, rig)
            XCTAssertFalse(changed(rig, from: before, in: deck))
            XCTAssertFalse(changed(rig, from: before, in: rig.layout.clueSlot), "completion has its own words")
        }

        func testWhoeverIsTypingKeepsTheirLetters_andHasTheSmallPair() async throws {
            let rig = await room()
            let before = rig.pixels(scale: 1)
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await rig.frame()
            open(rig, ["me", "mara", "leon"])
            await wait(0.3, rig)
            let end = CGRect(
                x: rig.layout.clueSlot.maxX - 70, y: rig.layout.clueSlot.minY, width: 66, height: rig.layout.clueSlot.height)
            XCTAssertTrue(changed(rig, from: before, in: end), "the pair is there at once")
            try save(rig, "keys-typing")
            await wait(1.2, rig)
            XCTAssertTrue(changed(rig, from: before, in: rig.layout.deck), "and the keyboard turns once they rest")
        }

        func testWhatItCameTo_isInTheClueBar_untilThePersonDoesSomething() async throws {
            let rig = await room()
            let before = rig.pixels(scale: 1)
            let vote = open(rig, ["me", "mara", "leon"])
            await wait(0.5, rig)
            cast(rig, vote, "me", false)
            cast(rig, vote, "leon", false)
            close(rig, vote, .failed, .rejected)
            await wait(3.2, rig)
            XCTAssertTrue(changed(rig, from: before, in: rig.layout.clueSlot), "for whoever looks back")
            XCTAssertFalse(changed(rig, from: before, in: rig.layout.deck))
            try save(rig, "keys-not-yet")
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await wait(0.8, rig)
            XCTAssertFalse(changed(rig, from: before, in: CGRect(
                x: rig.layout.clueSlot.midX, y: rig.layout.clueSlot.minY, width: rig.layout.clueSlot.width / 2,
                height: rig.layout.clueSlot.height)))
        }

        // MARK: - A real room

        /// The electorate is of the vote's opening, so whoever comes or goes changes no key and no count.
        func testSomebodyJoinsAndLeavesInTheVote() async throws {
            let rig = await room()
            let vote = open(rig, ["me", "mara", "leon"])
            await wait(0.8, rig)
            let before = rig.pixels(scale: 1)
            rig.store.receive(.playerDisconnected(PlayerDisconnectedMessage(userId: "leon")))
            rig.store.receive(
                .playerConnected(
                    PlayerConnectedMessage(userId: "ana", displayName: "Ana", avatarUrl: nil, color: "", role: .solver)))
            await wait(0.4, rig)
            XCTAssertFalse(changed(rig, from: before, in: rig.layout.deck))
            cast(rig, vote, "leon", true)
            close(rig, vote, .passed, nil)
            await wait(0.6, rig)
            try save(rig, "keys-checking")
        }

        /// The snapshot has the vote, and what was answered in it (PROTOCOL.md section 4).
        func testTheConnectionDropsAndComesBackInTheVote() async throws {
            let rig = await room()
            let before = rig.pixels(scale: 1)
            let vote = open(rig, ["me", "mara", "leon"])
            await wait(0.8, rig)
            rig.store.connectionLost()
            await wait(0.4, rig)
            XCTAssertTrue(changed(rig, from: before, in: rig.layout.deck), "the question stands")
            welcome(rig, vote: BoardCheckVote(
                openedSeq: vote, by: "mara", electorate: ["leon", "mara", "me"], approvals: ["mara"], rejections: ["leon"],
                needed: 2, expiresAt: Self.time(20)))
            await wait(0.4, rig)
            XCTAssertEqual(ballots(rig), [])
            XCTAssertTrue(changed(rig, from: before, in: rig.layout.deck))
            // And once more, with the vote over.
            rig.store.connectionLost()
            welcome(rig, vote: nil)
            await wait(0.8, rig)
            XCTAssertFalse(changed(rig, from: before, in: rig.layout.deck))
        }

        private func welcome(_ rig: AskRoomRig, vote: BoardCheckVote?) {
            let was = rig.last.board
            rig.store.receive(
                .welcome(
                    WelcomeMessage(
                        protocolVersion: 1, selfIdentity: rig.last.selfIdentity,
                        board: Board(
                            seq: next(), status: was.status, firstFillAt: was.firstFillAt, completedAt: nil, abandonedAt: nil,
                            cells: was.cells, checkVote: vote, participants: was.participants, cursors: [],
                            recentCommandIds: [], stats: nil))))
        }

        func testARoomOfTwelve_andOneWhoOnlyWatches() async throws {
            let twelve = VoteSample.people.map(\.id)
            let rig = await room(12)
            let vote = open(rig, by: "will", twelve)
            await wait(0.8, rig)
            try save(rig, "keys-twelve")
            for (i, id) in twelve.enumerated() where id != "me" && id != "will" && i < 8 { cast(rig, vote, id, i % 2 == 0) }
            cast(rig, vote, "me", true)
            await wait(0.7, rig)
            try save(rig, "keys-twelve-answered")
            XCTAssertEqual(ballots(rig), [])

            let watching = await room(4)
            let before = watching.pixels(scale: 1)
            open(watching, ["mara", "leon", "ana"])
            await wait(1, watching)
            XCTAssertFalse(changed(watching, from: before, in: watching.layout.deck), "nothing takes their letters")
            try save(watching, "keys-watching")
        }

        /// A message, somebody's ask and the vote want the bar at once: the message has the words and the pair its end.
        func testAMessageInTheVote_leavesThePairItsEnd() async throws {
            let rig = await room(4)
            open(rig, ["mara", "leon", "ana"])
            await wait(0.6, rig)
            let pair = CGRect(
                x: rig.layout.clueSlot.maxX - 70, y: rig.layout.clueSlot.minY, width: 66, height: rig.layout.clueSlot.height)
            let before = rig.pixels(scale: 1)
            rig.notice.post(.askDismissed(label: "36 Down"), undo: {}, gone: {})
            await wait(0.6, rig)
            XCTAssertFalse(changed(rig, from: before, in: pair))
            XCTAssertTrue(changed(rig, from: before, in: rig.layout.clueSlot))
            try save(rig, "keys-message")
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await wait(0.6, rig)
            XCTAssertFalse(changed(rig, from: before, in: pair))
            try save(rig, "keys-message-small")
        }

        /// Inviting a crew can be undone for eight seconds, and a vote opens in them. The question has the keyboard and
        /// the invitation keeps the bar and its time; what the vote comes to is newer, and has the words.
        func testAVoteOpensWhileAnInvitationCanBeUndone() async throws {
            let rig = await room()
            let slot = rig.layout.clueSlot
            let (words, end) = (
                CGRect(x: slot.minX, y: slot.minY, width: slot.width / 2, height: slot.height),
                CGRect(x: slot.maxX - 80, y: slot.minY, width: 76, height: slot.height)
            )
            var (undone, held, away) = (0, [Bool](), 0)
            rig.notice.keep(
                Copy.crews.invite.inviting(crew: "Sunday crew"), onUndo: { undone += 1 }, onHeld: { held.append($0) },
                onAway: { away += 1 })
            _ = await rig.settled()
            let inviting = rig.pixels(scale: 1)
            let vote = open(rig, ["me", "mara", "leon"])
            await wait(0.8, rig)
            XCTAssertFalse(changed(rig, from: inviting, in: slot), "said, with Undo whole")
            XCTAssertTrue(changed(rig, from: inviting, in: rig.layout.deck), "over the two keys")
            try save(rig, "keys-inviting")
            cast(rig, vote, "me", false)
            cast(rig, vote, "leon", false)
            close(rig, vote, .failed, .rejected)
            await wait(1, rig)
            XCTAssertTrue(changed(rig, from: inviting, in: words), "Not yet")
            XCTAssertTrue(changed(rig, from: inviting, in: end), "Undo is small")
            try save(rig, "keys-inviting-not-yet")
            XCTAssertEqual(held, [], "Undo was never out of sight, so its time never stopped")
            rig.notice.places.pressUndo(.inviting("rig"))
            XCTAssertEqual([undone, away], [1, 0])
            await wait(0.6, rig)
            // Something newer than the result has the words in its turn, and the result is there after it.
            let result = rig.pixels(scale: 1)
            rig.notice.post(.linkCopied)
            await wait(0.6, rig)
            XCTAssertTrue(changed(rig, from: result, in: words))
            await wait(2, rig)
            XCTAssertFalse(changed(rig, from: result, in: words))
        }

        func testPictures() async throws {
            try XCTSkipUnless(ProcessInfo.processInfo.environment["VOTE_PICTURES"] != nil)
            for (phone, ground, type, name) in [
                (AskRoomRig.Phone.proMax, GridGround.observatory, DynamicTypeSize.large, "dark"), (.se, .studio, .large, "se"),
                (.proMax, .studio, .accessibility5, "largest"), (.se, .observatory, .accessibility5, "se-largest"),
            ] {
                let rig = await room(6, on: phone, ground: ground, type: type)
                let people = VoteSample.people.prefix(6).map(\.id)
                let vote = open(rig, people)
                await wait(0.8, rig)
                try save(rig, "keys-\(name)")
                cast(rig, vote, "leon", true)
                cast(rig, vote, "me", false)
                await wait(0.6, rig)
                try save(rig, "keys-\(name)-answered")
                await wait(1.8, rig)
                try save(rig, "keys-\(name)-letters")
            }
            let asker = await room(5)
            let vote = open(asker, by: "me", VoteSample.people.prefix(5).map(\.id))
            await wait(0.8, asker)
            try save(asker, "keys-you-asked")
            for id in ["leon", "ana", "greg"] { cast(asker, vote, id, false) }
            close(asker, vote, .failed, .rejected)
            await wait(1, asker)
            try save(asker, "keys-you-asked-not-yet")
            // The turn itself, half way.
            let turning = await room(3, isStill: false)
            open(turning, ["me", "mara", "leon"])
            for i in 1...6 {
                await wait(0.06, turning)
                try save(turning, "keys-turning-\(i)")
            }
        }
    }
#endif
