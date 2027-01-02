// What a check vote does in a whole room, held beat by beat: what is sent, felt, said and drawn (PROTOCOL.md
// sections 4, 6 and 10; design/check-vote/UX.md U1, U5 to U10). Everything arrives as the server sends it.

#if canImport(AppKit)
    import AppKit
    import CrossyCopy
    import CrossyProtocol
    import CrossyStore
    import XCTest

    @testable import CrossyUI

    /// The room's side of a vote, as the server has it.
    @MainActor
    extension AskRoomRig {
        static let crew = ["leon", "mara", "me"]

        static func time(_ seconds: Double = 0) -> String {
            Date(timeIntervalSinceNow: seconds).ISO8601Format(.init(includingFractionalSeconds: true))
        }

        private var next: Int { store.seq + 1 }

        func opensVote(by: String = "mara", _ electorate: [String] = crew, for seconds: Double = 30) -> Int {
            let vote = next
            store.receive(
                .checkVoteOpened(
                    CheckVoteOpenedMessage(
                        seq: vote, by: by, electorate: electorate, needed: electorate.count / 2 + 1,
                        expiresAt: Self.time(seconds), commandId: "o", at: Self.time())))
            return vote
        }

        func answers(_ vote: Int, _ by: String, _ approve: Bool) {
            store.receive(
                .checkVoteCast(
                    CheckVoteCastMessage(
                        seq: next, voteSeq: vote, by: by, approve: approve, commandId: "b", at: Self.time())))
        }

        func closesVote(_ vote: Int, _ outcome: CheckVoteOutcome, _ reason: CheckVoteCloseReason? = nil) {
            store.receive(
                .checkVoteClosed(
                    CheckVoteClosedMessage(seq: next, voteSeq: vote, outcome: outcome, reason: reason, at: Self.time())))
        }

        func checks(wrong: [Int], by: String? = "mara") {
            store.receive(
                .puzzleChecked(
                    PuzzleCheckedMessage(
                        seq: next, wrongCells: wrong, checkCount: 1, by: by, commandId: "o", at: Self.time())))
        }

        /// A snapshot, with a vote open in it or none. `isFull`: every square has a letter.
        func comesBack(to vote: BoardCheckVote?, isFull: Bool = false, status: GameStatus? = nil) {
            let was = last.board
            store.receive(
                .welcome(
                    WelcomeMessage(
                        protocolVersion: 1, selfIdentity: last.selfIdentity,
                        board: Board(
                            seq: next, status: status ?? was.status, firstFillAt: was.firstFillAt, completedAt: nil, abandonedAt: nil,
                            cells: was.cells.enumerated().map { i, cell in
                                isFull && !puzzle.blocks.contains(i) && cell.v == nil ? Cell(v: "E", by: "leon") : cell
                            },
                            checkVote: vote, participants: was.participants, cursors: [], recentCommandIds: [],
                            stats: nil))))
        }

        func standing(_ vote: Int, approvals: [String] = ["mara"], rejections: [String] = []) -> BoardCheckVote {
            BoardCheckVote(
                openedSeq: vote, by: "mara", electorate: Self.crew, approvals: approvals, rejections: rejections, needed: 2,
                expiresAt: Self.time(20))
        }

        var ballots: [CastCheckVoteMessage] {
            store.outbox.compactMap { if case .castCheckVote(let one) = $0 { one } else { nil } }
        }

        var letters: [String] {
            store.outbox.compactMap { if case .placeLetter(let one) = $0 { one.value } else { nil } }
        }

        var cleared: Int { store.outbox.count { if case .clearCell = $0 { true } else { false } } }

        /// Whether this part of the room is drawn as it was. Two drawings of one thing can be a level apart.
        func isDrawn(as before: NSBitmapImageRep, in area: CGRect) -> Bool {
            let now = pixels(scale: 1)
            for x in stride(from: Int(area.minX) + 4, to: Int(area.maxX) - 4, by: 7) {
                for y in stride(from: Int(area.minY) + 4, to: Int(area.maxY) - 4, by: 7) {
                    guard let a = now.colorAt(x: x, y: y), let b = before.colorAt(x: x, y: y) else { return false }
                    let far = max(
                        abs(a.redComponent - b.redComponent), abs(a.greenComponent - b.greenComponent),
                        abs(a.blueComponent - b.blueComponent))
                    if far > 0.03 { return false }
                }
            }
            return true
        }

        /// The end of the clue bar, where the small pair of keys stands.
        var pairPlace: CGRect {
            CGRect(x: layout.clueSlot.maxX - 70, y: layout.clueSlot.minY, width: 66, height: layout.clueSlot.height)
        }

        /// The clue's own words.
        var wordsPlace: CGRect {
            CGRect(
                x: layout.clueSlot.minX, y: layout.clueSlot.minY, width: layout.clueSlot.width / 2,
                height: layout.clueSlot.height)
        }
    }

    @MainActor
    final class VoteHeldTests: XCTestCase {
        private typealias Say = Copy.check.vote.announce

        private static let mara = "Mara Lindqvist-Hughes"

        private func room(isStill: Bool = true) async -> (AskRoomRig, NSBitmapImageRep) {
            let rig = await AskRoomRig(roster: AskRoomRig.roster(here: ["me", "mara", "leon", "ana"]), isStill: isStill)
                .settled()
            return (rig, rig.pixels(scale: 1))
        }

        // MARK: - Answering

        func testAnAnswerIsSent_feltOnce_andTheLettersComeBack() async {
            let (rig, before) = await room()
            let vote = rig.opensVote()
            XCTAssertEqual(rig.senses.felt, [.checkVoteOpened])
            XCTAssertEqual(rig.senses.heard, [Say.elector(name: Self.mara)])
            await rig.until("two keys") { !rig.isDrawn(as: before, in: rig.layout.deck) }
            rig.voteKeys.give(true)
            XCTAssertEqual(rig.ballots.map(\.voteSeq), [vote])
            XCTAssertEqual(rig.ballots.map(\.approve), [true])
            rig.answers(vote, "me", true)
            XCTAssertEqual(rig.senses.felt, [.checkVoteOpened, .checkVoteBallot], "felt as it was given")
            rig.answers(vote, "leon", false)
            XCTAssertEqual(rig.senses.felt, [.checkVoteOpened, .checkVoteBallot, .checkVoteBallot])
            await rig.until("the letters are back") { rig.isDrawn(as: before, in: rig.layout.deck) }
            XCTAssertFalse(rig.isDrawn(as: before, in: rig.pairPlace), "who is where stays at the end of the bar")
            XCTAssertEqual(rig.senses.heard.count, 1)
        }

        func testARefusedAnswer_isSaid_andCanBeGivenAgain() async throws {
            let (rig, _) = await room()
            _ = rig.opensVote()
            rig.voteKeys.give(false)
            let id = try XCTUnwrap(rig.ballots.first?.commandId)
            rig.store.receive(.error(ErrorMessage(code: .rateLimited, message: "", fatal: false, commandId: id)))
            await rig.until("said") { rig.senses.heard.last == Copy.check.vote.notSent }
            rig.voteKeys.give(true)
            XCTAssertEqual(rig.ballots.map(\.approve), [false, true])
        }

        func testTenSecondsBeforeTheEnd_whoeverOwesAnAnswerHearsSo() async {
            let (rig, _) = await room()
            _ = rig.opensVote(for: 10.6)
            await rig.until("ten seconds") { rig.senses.heard.last == Say.tenSeconds }
            let (answered, _) = await room()
            _ = answered.opensVote(by: "me", for: 10.6)
            await answered.until("their letters are back") { !answered.voteKeys.lingers }
            XCTAssertEqual(answered.senses.heard, [Say.proposed])
        }

        // MARK: - How it ends

        func testAPass_isChecking_thenABreath_theWash_andTheCountLast_U6() async {
            let (rig, before) = await room(isStill: false)
            let vote = rig.opensVote()
            rig.answers(vote, "leon", true)
            await rig.frame()
            rig.closesVote(vote, .passed)
            await rig.frame()
            // Not in the reader's own word, which has a colour of its own.
            let wrong = rig.last.board.cells.indices.filter { $0 >= rig.puzzle.cols && rig.last.board.cells[$0].v != nil }
                .prefix(3)
            rig.checks(wrong: Array(wrong))
            XCTAssertEqual(rig.senses.heard.last, Copy.check.vote.checking)
            XCTAssertEqual(rig.senses.felt, [.checkVoteOpened, .checkVoteBallot])
            await rig.frame()
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.gridViewport), "nothing is marked in the breath")
            await rig.until("the wash") { rig.senses.felt.last == .checkVotePassed }
            XCTAssertEqual(rig.senses.heard.last, Copy.check.vote.checking, "the count is last")
            await rig.until("the count") { rig.senses.heard.last == Say.toFix(count: 3) }
            XCTAssertFalse(rig.isDrawn(as: before, in: rig.layout.gridViewport))
            await rig.until("said in the bar") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
        }

        func testAPassWithLessMotion_isThereAtOnce_U6() async {
            let (rig, before) = await room()
            let vote = rig.opensVote()
            rig.answers(vote, "leon", true)
            await rig.frame()
            rig.closesVote(vote, .passed)
            rig.checks(wrong: [])
            XCTAssertEqual(rig.senses.felt.last, .checkVotePassed)
            XCTAssertEqual(rig.senses.heard.last, Say.toFix(count: 0))
            await rig.until("said in the bar") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
        }

        func testACheckAlone_isOneThud_andNothingElse_D32() async {
            let (rig, before) = await room(isStill: false)
            let vote = rig.opensVote(by: "me", ["me"])
            rig.closesVote(vote, .passed)
            rig.checks(wrong: [], by: "me")
            XCTAssertEqual(rig.senses.felt, [.checkLanded])
            _ = await rig.settled()
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.deck))
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.clueSlot))
            XCTAssertEqual(rig.senses.heard, [])
        }

        func testEveryOtherEnd_isSaidOnce_andCompletionSaysItself_U1_U7() async {
            for (outcome, reason, said) in [
                (CheckVoteOutcome.failed, CheckVoteCloseReason.rejected, "rejected"), (.failed, .expired, "expired"),
                (.cancelled, .gridBroken, "gridBroken"), (.cancelled, .terminal, nil),
            ] {
                let (rig, before) = await room()
                let vote = rig.opensVote()
                await rig.frame()
                rig.closesVote(vote, outcome, reason)
                XCTAssertEqual(rig.senses.felt, said == nil ? [.checkVoteOpened] : [.checkVoteOpened, .checkVoteFailed])
                XCTAssertEqual(rig.senses.heard.dropFirst(), said.map { [Say.closed(reason: $0)] } ?? [])
                if said != nil { await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) } }
                await rig.until("the letters are back") { rig.isDrawn(as: before, in: rig.layout.deck) }
                XCTAssertEqual(rig.isDrawn(as: before, in: rig.wordsPlace), said == nil)
            }
        }

        func testWhoeverAsked_hearsHowManySaidCheck_U5() async {
            let (rig, _) = await room()
            let vote = rig.opensVote(by: "me", ["ana", "leon", "mara", "me"])
            XCTAssertEqual(rig.senses.heard, [Say.proposed])
            for (who, how) in [("ana", true), ("leon", false), ("mara", false)] { rig.answers(vote, who, how) }
            await rig.frame()
            rig.closesVote(vote, .failed, .rejected)
            XCTAssertEqual(rig.senses.heard.last, Say.closedTally(reason: "rejected", approvals: 2, needed: 3))
        }

        /// The server sends the last answer and the end together, and a phone that has been busy reads a whole vote at
        /// once.
        func testTheLastAnswerCounts_whenTheEndComesWithIt_U5() async {
            let (rig, _) = await room()
            let vote = rig.opensVote(by: "me", ["ana", "leon", "mara", "me"])
            for (who, how) in [("leon", false), ("ana", true), ("mara", false)] { rig.answers(vote, who, how) }
            rig.closesVote(vote, .failed, .rejected)
            XCTAssertEqual(rig.senses.heard.last, Say.closedTally(reason: "rejected", approvals: 2, needed: 3))
        }

        // MARK: - What the hands are on

        func testALetterTypedInAVote_isALetter() async {
            let (rig, before) = await room()
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await rig.until("typed") { rig.letters == ["K"] }
            _ = rig.opensVote()
            await rig.until("the small pair") { !rig.isDrawn(as: before, in: rig.pairPlace) }
            rig.chrome.scriptDeckTouch(.letter("L"), down: true)
            await rig.until("typed") { rig.letters == ["K", "L"] }
            await rig.until("they rest") { rig.voteKeys.hasAnswerToGive && !rig.isDrawn(as: before, in: rig.layout.deck) }
        }

        func testAHeldBackspace_stopsAsTheKeyboardTurns() async throws {
            let (rig, _) = await room()
            rig.comesBack(to: nil, isFull: true)
            _ = await rig.settled()
            // The end of the longest word, so that there is more to take out than the turn takes.
            let word = try XCTUnwrap((rig.clues.across + rig.clues.down).max { $0.cells.count < $1.cells.count })
            rig.selection.jump(to: GridSelection(cell: try XCTUnwrap(word.cells.last), isAcross: word.isAcross))
            _ = await rig.settled()
            rig.chrome.scriptDeckTouch(.backspace, down: true)
            await rig.until("it repeats") { rig.cleared > 1 }
            _ = rig.opensVote()
            await rig.until("the keyboard turns") { rig.vote.footprint.hasKeyboard }
            await rig.frame()
            let gone = rig.cleared
            for _ in 0..<60 { await rig.frame() }
            XCTAssertEqual(rig.cleared, gone)
            XCTAssertLessThan(gone, word.cells.count, "there was more to take")
        }

        func testTheClueListStays_andTheKeyboardTurnsAfterIt_andTheResultWaitsUnderIt() async {
            let (rig, before) = await room()
            rig.chrome.presentBrowser()
            let list = await rig.settled().pixels(scale: 1)
            let vote = rig.opensVote()
            _ = await rig.settled()
            XCTAssertTrue(rig.isDrawn(as: list, in: rig.layout.deck), "nothing is taken out of the hands")
            rig.chrome.settleMelt(open: false, animated: false)
            await rig.until("two keys") { rig.isDrawn(as: before, in: rig.wordsPlace) && !rig.isDrawn(as: before, in: rig.layout.deck) }
            rig.chrome.presentBrowser()
            _ = await rig.settled()
            rig.closesVote(vote, .failed, .expired)
            _ = await rig.settled()
            XCTAssertTrue(rig.isDrawn(as: list, in: rig.wordsPlace), "the list is headed by the clue")
            rig.chrome.settleMelt(open: false, animated: false)
            await rig.until("said") { !rig.isDrawn(as: before, in: rig.wordsPlace) }
        }

        func testOnAFullBoard_theKeyboardTurns_andALetterStillGoesOut() async {
            let (rig, _) = await room()
            rig.comesBack(to: nil, isFull: true)
            let before = await rig.settled().pixels(scale: 1)
            XCTAssertEqual(rig.store.filledCount, rig.puzzle.playableCellCount)
            _ = rig.opensVote()
            await rig.until("two keys") { !rig.isDrawn(as: before, in: rig.layout.deck) }
            XCTAssertTrue(rig.isDrawn(as: before, in: rig.layout.gridViewport))
            rig.chrome.scriptDeckTouch(.letter("K"), down: true)
            await rig.until("typed") { rig.letters == ["K"] }
        }

        // MARK: - The connection

        func testArrivingInTheMiddle_isAsked_withNoBeat_andHearsHowItEnds_PROTOCOL4() async {
            let (_, before) = await room()
            let rig = AskRoomRig(roster: AskRoomRig.roster(here: ["me", "mara", "leon", "ana"]))
            rig.comesBack(to: rig.standing(7))
            await rig.until("two keys") { rig.voteKeys.isOpen && !rig.isDrawn(as: before, in: rig.layout.deck) }
            XCTAssertEqual(rig.senses.felt, [])
            XCTAssertEqual(rig.senses.heard, [])
            rig.closesVote(7, .failed, .expired)
            XCTAssertEqual(rig.senses.heard, [Say.closed(reason: "expired")])
            await rig.until("the letters are back") { rig.isDrawn(as: before, in: rig.layout.deck) }
        }

        func testTheAnswerThatTheConnectionTook_isSentAgain_andNoneThatArrived_PROTOCOL10() async {
            let (rig, before) = await room()
            let vote = rig.opensVote()
            rig.voteKeys.give(true)
            rig.store.connectionLost()
            await rig.frame()
            let sent = rig.ballots.count
            rig.comesBack(to: rig.standing(vote))
            await rig.until("sent again") { rig.ballots.count == sent + 1 }
            XCTAssertEqual(rig.ballots.last?.approve, true)
            rig.store.connectionLost()
            await rig.frame()
            let again = rig.ballots.count
            rig.comesBack(to: rig.standing(vote, approvals: ["mara", "me"]))
            _ = await rig.settled()
            XCTAssertEqual(rig.ballots.count, again)
            XCTAssertEqual(rig.senses.felt, [.checkVoteOpened, .checkVoteBallot], "a snapshot has no beat")
            // It ended while they were away, which nobody says.
            rig.store.connectionLost()
            rig.comesBack(to: nil)
            await rig.until("nothing of it") {
                rig.isDrawn(as: before, in: rig.layout.deck) && rig.isDrawn(as: before, in: rig.layout.clueSlot)
            }
            XCTAssertEqual(rig.senses.heard, [Say.elector(name: Self.mara)])
        }
    }
#endif
