// Store behaviors the client-store vectors deliberately leave to the client, mirrored
// from apps/web/src/store/gameStore.test.ts so the two stores cannot drift: the
// conflict-flash trigger (PROTOCOL.md §8: view animation, so the vectors exclude it;
// the store still owns detecting it), the terminal-state freeze, the transport-drop
// transition into reconnecting, the honest `connecting` initial state and its input
// gate, presence application (§9, render-only), and the store-owned reconnect
// decisions (AD-6). The mailbox loop (AD-1) is exercised against a scripted transport.

import CrossyProtocol
import CrossyStore
import XCTest

@available(iOS 17.0, macOS 14.0, *)
@MainActor
final class GameStoreTests: XCTestCase {
    // MARK: - Fixtures (the web suite's board/cellSet helpers, twinned)

    private func board(
        seq: Int = 0,
        status: GameStatus = .ongoing,
        firstFillAt: String? = nil,
        cells: [Cell]? = nil,
        checkedWrongCells: [Int] = [],
        checkCount: Int = 0,
        participants: [Participant] = [],
        cursors: [Cursor] = [],
        recentCommandIds: [String] = []
    ) -> Board {
        Board(
            seq: seq,
            status: status,
            firstFillAt: firstFillAt,
            completedAt: nil,
            abandonedAt: nil,
            cells: cells ?? Array(repeating: Cell(v: nil, by: nil), count: 20),
            checkedWrongCells: checkedWrongCells,
            checkCount: checkCount,
            participants: participants,
            cursors: cursors,
            recentCommandIds: recentCommandIds,
            stats: nil)
    }

    private func cellSet(
        seq: Int = 1,
        cell: Int = 0,
        value: String? = "A",
        by: String = "u-other",
        commandId: String = "c-other",
        firstFillAt: String? = nil
    ) -> ServerMessage {
        .cellSet(
            CellSetMessage(
                seq: seq, cell: cell, value: value, by: by, commandId: commandId,
                at: "2026-07-07T00:00:00Z", firstFillAt: firstFillAt))
    }

    private func welcome(_ board: Board, userId: String = "me") -> ServerMessage {
        .welcome(
            WelcomeMessage(
                protocolVersion: 1,
                selfIdentity: WelcomeMessage.SelfIdentity(userId: userId, role: .solver),
                board: board))
    }

    /// A store brought live via a welcome (self is "me"), with flashes recorded.
    private func makeLiveStore(_ welcomeBoard: Board? = nil) -> (GameStore, () -> [ConflictFlash]) {
        let store = GameStore()
        var flashes: [ConflictFlash] = []
        store.onConflictFlash = { flashes.append($0) }
        store.receive(welcome(welcomeBoard ?? board()))
        return (store, { flashes })
    }

    // MARK: - Honest initial connect and the pre-welcome input gate (PROTOCOL.md §7)

    func test_freshStoreStartsConnectingNotReconnecting_PROTOCOL7() {
        let store = GameStore()
        XCTAssertEqual(store.sync, .connecting, "no welcome yet: connecting, not a post-drop state")
    }

    func test_refusesLocalIntentsBeforeTheFirstWelcome_INV10() {
        let store = GameStore()
        store.placeLetter(cell: 0, value: "A")
        store.clearCell(cell: 0)
        store.moveCursor(cell: 0, direction: .across)
        store.heartbeat()
        XCTAssertTrue(store.overlay.isEmpty, "no overlay entry against a board that does not exist")
        XCTAssertTrue(store.outbox.isEmpty, "nothing reaches the wire before authoritative state")
    }

    func test_firstWelcomeUnlocksInputAndGoesLive_PROTOCOL7() {
        let (store, _) = makeLiveStore()
        XCTAssertEqual(store.sync, .live)
        XCTAssertEqual(store.selfUserId, "me")
        store.placeLetter(cell: 0, value: "A", commandId: "c1")
        XCTAssertEqual(store.overlay.count, 1)
        XCTAssertEqual(
            store.outbox,
            [.placeLetter(PlaceLetterMessage(commandId: "c1", cell: 0, value: "A"))])
    }

    // MARK: - Terminal states freeze mutation locally (INV-4 scope)

    func test_refusesPlaceLetterAfterCompleted_INV4() {
        let (store, _) = makeLiveStore(board(status: .completed))
        store.placeLetter(cell: 0, value: "A")
        XCTAssertTrue(store.overlay.isEmpty)
        XCTAssertTrue(store.outbox.isEmpty)
    }

    func test_refusesClearCellAfterAbandoned_INV4() {
        let (store, _) = makeLiveStore(board(status: .abandoned))
        store.clearCell(cell: 0)
        XCTAssertTrue(store.overlay.isEmpty)
        XCTAssertTrue(store.outbox.isEmpty)
    }

    func test_inOrderGameCompletedFreezesMutationAndAppliesStats_INV4() {
        let (store, _) = makeLiveStore(board(seq: 5))
        let stats = Stats(solveTimeSeconds: 2272, totalEvents: 5, participantCount: 2)
        store.receive(
            .gameCompleted(GameCompletedMessage(seq: 6, at: "2026-07-07T19:40:03Z", stats: stats)))
        XCTAssertEqual(store.status, .completed)
        XCTAssertEqual(store.seq, 6)
        XCTAssertEqual(store.completedAt, "2026-07-07T19:40:03Z")
        XCTAssertEqual(store.stats, stats)
        store.placeLetter(cell: 0, value: "A")
        XCTAssertTrue(store.overlay.isEmpty, "a terminal board refuses mutation locally")
    }

    // MARK: - The finishing square (the finish wake's input, the web store's finalCell)

    func test_finalCellIsTheSquareWhoseCellSetFinishedTheBoard_INV3() {
        let (store, _) = makeLiveStore(board(seq: 5))
        XCTAssertNil(store.finalCell)
        store.receive(cellSet(seq: 6, cell: 3))
        store.receive(cellSet(seq: 7, cell: 11))
        XCTAssertNil(store.finalCell, "no finish yet")
        store.receive(
            .gameCompleted(GameCompletedMessage(
                    seq: 8, at: "2026-07-07T19:40:03Z",
                    stats: Stats(solveTimeSeconds: 60, totalEvents: 2, participantCount: 1))))
        XCTAssertEqual(store.finalCell, 11)
    }

    func test_finalCellIsNilForAFinishLearnedFromASnapshot_INV3() {
        let (store, _) = makeLiveStore(board(seq: 5))
        store.receive(cellSet(seq: 6, cell: 3))
        store.receive(.sync(SyncMessage(board: board(seq: 9, status: .completed))))
        XCTAssertEqual(store.status, .completed)
        XCTAssertNil(store.finalCell, "a snapshot names no finishing square")
    }

    func test_finalCellIsNilWhenTheRoomOpensFinished_INV3() {
        let (store, _) = makeLiveStore(board(seq: 9, status: .completed))
        XCTAssertNil(store.finalCell)
    }

    func test_inOrderGameAbandonedFreezesMutation_INV4() {
        let (store, _) = makeLiveStore(board(seq: 5))
        store.receive(
            .gameAbandoned(GameAbandonedMessage(seq: 6, at: "2026-07-07T19:40:03Z", by: "host")))
        XCTAssertEqual(store.status, .abandoned)
        XCTAssertEqual(store.abandonedAt, "2026-07-07T19:40:03Z")
        store.clearCell(cell: 0)
        XCTAssertTrue(store.overlay.isEmpty)
    }

    // MARK: - The kicked notice surfaces to the composition root (PROTOCOL.md §6)

    func test_kickedNoticeSurfacesToTheRootAndTouchesNoSequencedState_PROTOCOL6() {
        let (store, _) = makeLiveStore(board(seq: 5))
        var kicks: [KickedMessage] = []
        store.onKicked = { kicks.append($0) }
        store.receive(.kicked(KickedMessage(reason: "removed by host")))
        // The notice carries no seq: it hands off to the root's terminal flag and
        // moves nothing sequenced (PROTOCOL.md §6, close 1008 follows).
        XCTAssertEqual(kicks, [KickedMessage(reason: "removed by host")])
        XCTAssertEqual(store.seq, 5)
        XCTAssertEqual(store.status, .ongoing)
    }

    // MARK: - Connection loss and store-owned reconnect decisions (PROTOCOL.md §7; AD-6)

    func test_transportDropGoesReconnectingAndPreservesOverlayForResend_PROTOCOL7_INV10() {
        let (store, _) = makeLiveStore()
        store.placeLetter(cell: 3, value: "K", commandId: "c-live")
        store.connectionLost()
        XCTAssertEqual(store.sync, .reconnecting)
        XCTAssertEqual(
            store.overlay, [PendingCommand(commandId: "c-live", cell: 3, value: "K")],
            "the overlay must survive the drop so snapshot reconciliation can re-send it")
    }

    func test_framesQueuedForASocketThatHasGoneGoWithIt_PROTOCOL7() {
        let (store, _) = makeLiveStore()
        store.placeLetter(cell: 3, value: "K", commandId: "c-live")
        store.react(emoji: "🎉", cell: 3)
        store.connectionLost()
        XCTAssertEqual(store.outbox, [], "the overlay carries the letter; the reaction is lost")
    }

    func test_framesQueuedForASocketThatRefusedGoWithIt_PROTOCOL7_PROTOCOL11() {
        let (store, _) = makeLiveStore()
        store.placeLetter(cell: 3, value: "K", commandId: "c-live")
        store.receive(
            .error(ErrorMessage(code: .internalError, message: "gone", fatal: true, commandId: nil)))
        XCTAssertEqual(store.outbox, [])
    }

    func test_storeOwnsTheReconnectWalkAdapterOnlySleepsAndDials_AD6_PROTOCOL7() {
        let store = GameStore(backoff: BackoffSchedule(random: { 1.0 }))
        XCTAssertEqual(store.nextReconnectDelaySeconds(), 0)
        XCTAssertEqual(store.nextReconnectDelaySeconds(), 1)
        XCTAssertEqual(store.nextReconnectDelaySeconds(), 2)
        store.connectionSurvived(seconds: 29)
        XCTAssertEqual(store.nextReconnectDelaySeconds(), 4, "a short life does not reset the walk")
        store.connectionSurvived(seconds: 31)
        XCTAssertEqual(store.nextReconnectDelaySeconds(), 0, "a 30 s survival resets the walk")
    }

    func test_resyncingIgnoresSequencedEventsUntilTheSnapshotLands_PROTOCOL7() {
        let (store, _) = makeLiveStore(board(seq: 12))
        store.receive(cellSet(seq: 15, cell: 1, value: "B"))  // gap
        XCTAssertEqual(store.sync, .resyncing)
        XCTAssertEqual(store.outbox, [.requestSync(RequestSyncMessage())])
        // Even a would-be in-order event is ignored while awaiting the snapshot.
        store.receive(cellSet(seq: 13, cell: 2, value: "C"))
        XCTAssertEqual(store.seq, 12)
        XCTAssertNil(store.renderValue(2))
        // The snapshot restores order and goes live.
        store.receive(.sync(SyncMessage(board: board(seq: 16))))
        XCTAssertEqual(store.sync, .live)
        XCTAssertEqual(store.seq, 16)
    }

    // MARK: - INV-1: ASCII-only normalization before sending

    func test_placeLetterUppercasesAsciiOnlyBeforeSending_INV1() {
        let (store, _) = makeLiveStore()
        store.placeLetter(cell: 0, value: "a", commandId: "c1")
        // Turkish dotless i is not ASCII a-z: it must pass through unchanged, never
        // locale-fold (the INV-1 trap).
        store.placeLetter(cell: 1, value: "\u{131}", commandId: "c2")
        XCTAssertEqual(
            store.outbox,
            [
                .placeLetter(PlaceLetterMessage(commandId: "c1", cell: 0, value: "A")),
                .placeLetter(PlaceLetterMessage(commandId: "c2", cell: 1, value: "\u{131}")),
            ])
        XCTAssertEqual(store.renderValue(0), "A", "the overlay renders the normalized value")
    }

    // MARK: - Conflict flash trigger (PROTOCOL.md §8, D02): store detects, view animates

    func test_flashesWhenAnotherUsersCellSetChangesANonNullValueYouRender_D02() {
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 20)
        cells[0] = Cell(v: "A", by: "me")
        let (store, flashes) = makeLiveStore(board(cells: cells))
        store.receive(cellSet(seq: 1, cell: 0, value: "B", by: "u-other"))
        XCTAssertEqual(flashes(), [ConflictFlash(cell: 0, by: "u-other")])
    }

    func test_flashesOnAnEraseOfYourRenderedLetterNeverSilent_D02() {
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 20)
        cells[0] = Cell(v: "A", by: "me")
        let (store, flashes) = makeLiveStore(board(cells: cells))
        store.receive(cellSet(seq: 1, cell: 0, value: nil, by: "u-other"))
        XCTAssertEqual(flashes(), [ConflictFlash(cell: 0, by: "u-other")])
        XCTAssertNil(store.renderValue(0), "the erase applied; it flashed instead of hiding")
    }

    func test_doesNotFlashWhenAnotherUserFillsACellYouRenderAsEmpty_D02() {
        let (store, flashes) = makeLiveStore()
        store.receive(cellSet(seq: 1, cell: 0, value: "Z", by: "u-other"))
        XCTAssertTrue(flashes().isEmpty)
    }

    func test_doesNotFlashOnYourOwnEcho_commandIdMatchClearsOverlayInstead_D02_INV10() {
        let (store, flashes) = makeLiveStore()
        store.placeLetter(cell: 0, value: "A", commandId: "c1")
        store.receive(cellSet(seq: 1, cell: 0, value: "A", by: "me", commandId: "c1"))
        XCTAssertTrue(flashes().isEmpty)
        XCTAssertTrue(store.overlay.isEmpty, "the echo cleared the overlay entry")
    }

    func test_doesNotFlashWhenAPendingOverlayEntryMasksTheChange_D02_INV10() {
        let (store, flashes) = makeLiveStore()
        store.placeLetter(cell: 0, value: "C", commandId: "c-mine")
        // Another user's event lands under my still-pending entry: the rendered
        // composite does not change, so no flash.
        store.receive(cellSet(seq: 1, cell: 0, value: "B", by: "u-other", commandId: "c-other"))
        XCTAssertTrue(flashes().isEmpty)
        XCTAssertEqual(store.renderValue(0), "C")
    }

    // MARK: - Presence: render-only, never sequenced (PROTOCOL.md §9)

    func test_playerConnectedUpsertsTheParticipant_PROTOCOL9() {
        let (store, _) = makeLiveStore()
        let joined = PlayerConnectedMessage(
            userId: "u2", displayName: "Ana", color: "#7F77DD", role: .solver)
        store.receive(.playerConnected(joined))
        store.receive(.playerConnected(joined))  // reconnect: upsert, not duplicate
        XCTAssertEqual(store.participants.count, 1)
        XCTAssertEqual(store.participants.first?.userId, "u2")
        XCTAssertEqual(store.participants.first?.connected, true)
        XCTAssertEqual(store.seq, 0, "presence is never sequenced")
    }

    func test_aColourChangedRepaintsThePersonInTheirPlace_awayOrHere_PROTOCOL12g() {
        let me = Participant(userId: "me", displayName: "Ada", color: "#000003", role: .host, connected: true)
        let ana = Participant(userId: "u2", displayName: "Ana", color: "#000004", role: .solver, connected: false)
        let (store, _) = makeLiveStore(board(participants: [me, ana]))
        store.receive(
            .playerConnected(
                PlayerConnectedMessage(userId: "me", displayName: "Ada", color: "#000009", role: .host)))
        XCTAssertEqual(store.participants.map(\.userId), ["me", "u2"], "nobody came in")
        XCTAssertEqual(store.participants[0].color, "#000009")
        // Somebody with nothing open: the change, and then that they are still away.
        store.receive(
            .playerConnected(
                PlayerConnectedMessage(userId: "u2", displayName: "Ana", color: "#000005", role: .solver)))
        store.receive(.playerDisconnected(PlayerDisconnectedMessage(userId: "u2")))
        XCTAssertEqual(store.participants[1].color, "#000005")
        XCTAssertFalse(store.participants[1].connected)
    }

    func test_recolourPaintsYourOwnChangeAheadOfTheRoom_andTouchesNothingElse_PROTOCOL12g() {
        let me = Participant(
            userId: "me", displayName: "Ada", avatarUrl: "https://a.test/a", color: "#000003", role: .host,
            connected: true)
        let (store, _) = makeLiveStore(board(participants: [me]))
        store.recolour(userId: "me", color: "#000009")
        XCTAssertEqual(
            store.participants.first,
            Participant(
                userId: "me", displayName: "Ada", avatarUrl: "https://a.test/a", color: "#000009", role: .host,
                connected: true))
        store.recolour(userId: "nobody", color: "#000001")
        XCTAssertEqual(store.participants.count, 1)
    }

    func test_playerDisconnectedMarksDisconnectedAndDropsTheCursor_PROTOCOL9() {
        let participant = Participant(
            userId: "u2", displayName: "Ana", color: "#7F77DD", role: .solver, connected: true)
        let cursor = Cursor(userId: "u2", cell: 7, direction: .down)
        let (store, _) = makeLiveStore(board(participants: [participant], cursors: [cursor]))
        XCTAssertEqual(store.cursors["u2"], cursor)
        store.receive(.playerDisconnected(PlayerDisconnectedMessage(userId: "u2")))
        XCTAssertEqual(store.participants.first?.connected, false)
        XCTAssertNil(store.cursors["u2"], "a departed player's cursor never lingers")
    }

    func test_removeParticipantDropsTheRosterRowAndCursorNotJustGreysIt_PROTOCOL12() {
        let host = Participant(
            userId: "u1", displayName: "Host", color: "#7F77DD", role: .host, connected: true)
        let target = Participant(
            userId: "u2", displayName: "Ana", color: "#77DD9A", role: .solver, connected: true)
        let cursor = Cursor(userId: "u2", cell: 7, direction: .down)
        let (store, _) = makeLiveStore(
            board(participants: [host, target], cursors: [cursor]))
        // A confirmed host kick removes the row outright, unlike a disconnect which
        // only greys it: the kicked member is no longer a member (PROTOCOL.md §12).
        store.removeParticipant(userId: "u2")
        XCTAssertEqual(store.participants.map(\.userId), ["u1"])
        XCTAssertNil(store.cursors["u2"], "the kicked member's cursor never lingers")
        XCTAssertEqual(store.seq, 0, "presence is never sequenced")
    }

    func test_removeParticipantIsIdempotentForAnUnknownUser_PROTOCOL12() {
        let host = Participant(
            userId: "u1", displayName: "Host", color: "#7F77DD", role: .host, connected: true)
        let (store, _) = makeLiveStore(board(participants: [host]))
        store.removeParticipant(userId: "ghost")
        XCTAssertEqual(store.participants.map(\.userId), ["u1"])
    }

    // MARK: - Join in (POST /games/{id}/role, PROTOCOL.md §12)

    // A spectator's Join in asks the server for a solver's seat. The session refreshes the
    // seat for this socket but broadcasts no roster change, so once the server confirms, the
    // store seats self as a solver at once (the web's setRole), and the room's spectator edge
    // gives way to the deck. Nothing rides the socket for it, and nothing is sequenced.
    func test_joinIn_seatsSelfAsASolverOnceTheServerConfirms_PROTOCOL12() async throws {
        let host = Participant(
            userId: "u1", displayName: "Host", color: "#7F77DD", role: .host, connected: true)
        let me = Participant(
            userId: "me", displayName: "Me", color: "#77DD9A", role: .spectator, connected: true)
        let (store, _) = makeLiveStore(board(participants: [host, me]))
        var asked = 0
        try await store.joinIn { asked += 1 }
        XCTAssertEqual(asked, 1, "one seat change asked of the server")
        XCTAssertEqual(store.participants.map(\.role), [.host, .solver])
        XCTAssertEqual(store.participants.map(\.connected), [true, true])
        XCTAssertTrue(store.outbox.isEmpty, "the seat change is REST, never a socket command")
        XCTAssertEqual(store.seq, 0, "a seat is never sequenced")
    }

    // A refusal (a guest's FULL_ACCOUNT_REQUIRED, a dropped request) leaves the seat as it was,
    // and the caller hears the failure.
    func test_joinIn_refused_leavesTheSeat_PROTOCOL12() async {
        struct Refused: Error {}
        let me = Participant(
            userId: "me", displayName: "Me", color: "#77DD9A", role: .spectator, connected: true)
        let (store, _) = makeLiveStore(board(participants: [me]))
        do {
            try await store.joinIn { throw Refused() }
            XCTFail("a refusal reaches the caller")
        } catch {
            XCTAssertTrue(error is Refused)
        }
        XCTAssertEqual(store.participants.map(\.role), [.spectator])
    }

    // Only a spectator joins in: a member already solving asks nothing.
    func test_joinIn_asAMemberAlreadySolving_asksNothing_PROTOCOL12() async throws {
        let me = Participant(
            userId: "me", displayName: "Me", color: "#77DD9A", role: .solver, connected: true)
        let (store, _) = makeLiveStore(board(participants: [me]))
        var asked = 0
        try await store.joinIn { asked += 1 }
        XCTAssertEqual(asked, 0)
        XCTAssertEqual(store.participants.map(\.role), [.solver])
    }

    // MARK: - Seeding the pre-welcome roster (the players pill's first frame; §4, §9)

    // The REST roster seeds the pill at its true count before the first frame, so the
    // players pill never renders a lone placeholder puck that snaps wide when the
    // welcome lands (owner device finding 2026-07-11). The seed is the ROSTER, not
    // presence: each member holds the not-yet-heard-from liveness the welcome already
    // speaks (connected: false), no new state invented (PROTOCOL.md §9).
    func test_seedRosterSetsTheRosterNotYetHeardFromBeforeTheWelcome_PROTOCOL9() {
        let store = GameStore()
        XCTAssertEqual(store.sync, .connecting)
        store.seedRoster([
            Participant(userId: "u1", displayName: "", color: "", role: .host, connected: false),
            Participant(userId: "u2", displayName: "", color: "", role: .solver, connected: false),
        ])
        XCTAssertEqual(store.participants.map(\.userId), ["u1", "u2"])
        XCTAssertEqual(
            store.participants.map(\.connected), [false, false],
            "REST members are the roster, not presence: liveness is the socket's to report")
    }

    // The welcome stays the authority: it rebuilds participants wholesale with the real
    // displayName, color, and true liveness, overwriting the blank seed (PROTOCOL.md §7).
    func test_welcomeRebuildsTheSeededRosterWholesale_PROTOCOL7() {
        let store = GameStore()
        store.seedRoster([
            Participant(userId: "u1", displayName: "", color: "", role: .host, connected: false)
        ])
        let live = Participant(
            userId: "u1", displayName: "Ada", color: "#7F77DD", role: .host, connected: true)
        store.receive(welcome(board(participants: [live])))
        XCTAssertEqual(store.participants, [live], "the welcome is the roster's authority")
    }

    // A tapped card seeds true names; the REST view then seeds the same members with no
    // name and no colour (its membership row carries neither). The second seed keeps what
    // the first knew, so a finished room's endgame never builds on blank names while the
    // welcome is on its way. The REST seed still decides who belongs, in its order, with
    // its roles; a field it does carry wins.
    func test_aLaterSeedKeepsTheNamesAndColoursTheStoreAlreadyHolds_PROTOCOL9() {
        let store = GameStore()
        store.seedRoster([
            Participant(
                userId: "u1", displayName: "Ada", avatarUrl: "https://a/1", color: "#7F77DD",
                role: .host, connected: false),
            Participant(userId: "u2", displayName: "Grace", color: "", role: .solver, connected: false),
            Participant(userId: "gone", displayName: "Left", color: "", role: .solver, connected: false),
        ])
        store.seedRoster([
            Participant(userId: "u2", displayName: "", color: "", role: .spectator, connected: false),
            Participant(userId: "u1", displayName: "", color: "", role: .host, connected: false),
            Participant(userId: "u3", displayName: "", color: "", role: .solver, connected: false),
        ])
        XCTAssertEqual(store.participants.map(\.userId), ["u2", "u1", "u3"], "the REST view decides who belongs")
        XCTAssertEqual(store.participants.map(\.displayName), ["Grace", "Ada", ""])
        XCTAssertEqual(store.participants.map(\.color), ["", "#7F77DD", ""])
        XCTAssertEqual(store.participants.map(\.avatarUrl), [nil, "https://a/1", nil])
        XCTAssertEqual(store.participants.map(\.role), [.spectator, .host, .solver])
        XCTAssertEqual(store.participants.map(\.connected), [false, false, false])

        // A name the later seed does carry replaces the one held.
        store.seedRoster([
            Participant(userId: "u1", displayName: "Ada L.", color: "#1D9E75", role: .host, connected: false)
        ])
        XCTAssertEqual(store.participants.map(\.displayName), ["Ada L."])
        XCTAssertEqual(store.participants.map(\.color), ["#1D9E75"])
    }

    // The seed is a pre-handshake courtesy only: once a live roster exists (past the
    // welcome), a stray re-seed can never overwrite real presence with connected:false.
    func test_seedRosterIsRefusedAfterTheWelcome_PROTOCOL7() {
        let live = Participant(
            userId: "u1", displayName: "Ada", color: "#7F77DD", role: .host, connected: true)
        let (store, _) = makeLiveStore(board(participants: [live]))
        store.seedRoster([
            Participant(userId: "u1", displayName: "", color: "", role: .host, connected: false)
        ])
        XCTAssertEqual(
            store.participants, [live],
            "a seed after the welcome cannot demote the live roster to not-yet-heard-from")
    }

    // A solved card seeds the store completed before the socket answers (the seeded-birth
    // rule, DESIGN.md §4, §12), so the key deck retires from the first frame rather than
    // flashing for the connect beat. INV-4: completion is terminal, so the seed can only
    // agree with the welcome that confirms it.
    func test_seedCompletedRetiresTheDeckBeforeTheWelcome_INV4() {
        let store = GameStore()
        XCTAssertEqual(store.sync, .connecting)
        XCTAssertEqual(store.status, .ongoing, "a fresh store is ongoing until seeded or told otherwise")
        store.seedCompleted(at: "2026-07-08T20:11:47.000Z")
        XCTAssertEqual(store.status, .completed, "a solved card retires the deck pre-welcome")
        XCTAssertEqual(store.completedAt, "2026-07-08T20:11:47.000Z", "the frozen clock reads the seed")
        // No live ongoing board was ever observed, so nothing here can arm a celebration
        // (CelebrationGate) or a pour-back (TerminalPourBackGate); those are the view's to
        // derive, and both require an ongoing-live observation a welcome-into-completed
        // never exposes. The store only carries the terminal status forward.
    }

    // The welcome stays the authority (PROTOCOL.md §7): a completed welcome confirms the
    // seed, and the snapshot's completedAt overwrites the seeded one wholesale.
    func test_welcomeConfirmsTheSeededCompletion_PROTOCOL7() {
        let store = GameStore()
        store.seedCompleted(at: "2026-07-08T20:11:47.000Z")
        store.receive(welcome(board(status: .completed)))
        XCTAssertEqual(store.status, .completed, "the welcome confirms the seed")
        XCTAssertEqual(store.sync, .live)
    }

    // The seed is a pre-handshake courtesy only, gated to connecting exactly like
    // seedRoster: a stray seedCompleted after the welcome can never freeze a live room.
    func test_seedCompletedIsRefusedAfterTheWelcome_PROTOCOL7() {
        let (store, _) = makeLiveStore()  // welcome lands ongoing
        XCTAssertEqual(store.status, .ongoing)
        store.seedCompleted(at: "2026-07-08T20:11:47.000Z")
        XCTAssertEqual(store.status, .ongoing, "a seed after the welcome cannot freeze a live room")
        XCTAssertNil(store.completedAt)
    }

    // A host-ended card seeds the store abandoned before the socket answers, the terminal
    // twin of seedCompleted (the seeded-birth rule, DESIGN.md §4, §12), so the key deck
    // retires from the first frame rather than flashing for the connect beat. INV-4:
    // abandonment is terminal, so the seed can only agree with the welcome that confirms it.
    func test_seedAbandonedRetiresTheDeckBeforeTheWelcome_INV4() {
        let store = GameStore()
        XCTAssertEqual(store.sync, .connecting)
        XCTAssertEqual(store.status, .ongoing, "a fresh store is ongoing until seeded or told otherwise")
        store.seedAbandoned(at: "2026-07-07T18:52:00.000Z")
        XCTAssertEqual(store.status, .abandoned, "a host-ended card retires the deck pre-welcome")
        XCTAssertEqual(store.abandonedAt, "2026-07-07T18:52:00.000Z", "the frozen clock reads the seed")
        XCTAssertNil(store.completedAt, "an abandoned seed never sets completion (the two are exclusive)")
    }

    // The welcome stays the authority (PROTOCOL.md §7): an abandoned welcome confirms the
    // seed, and the snapshot overwrites the seeded status wholesale.
    func test_welcomeConfirmsTheSeededAbandonment_PROTOCOL7() {
        let store = GameStore()
        store.seedAbandoned(at: "2026-07-07T18:52:00.000Z")
        store.receive(welcome(board(status: .abandoned)))
        XCTAssertEqual(store.status, .abandoned, "the welcome confirms the seed")
        XCTAssertEqual(store.sync, .live)
    }

    // The seed is a pre-handshake courtesy only, gated to connecting exactly like
    // seedCompleted: a stray seedAbandoned after the welcome can never freeze a live room.
    func test_seedAbandonedIsRefusedAfterTheWelcome_PROTOCOL7() {
        let (store, _) = makeLiveStore()  // welcome lands ongoing
        XCTAssertEqual(store.status, .ongoing)
        store.seedAbandoned(at: "2026-07-07T18:52:00.000Z")
        XCTAssertEqual(store.status, .ongoing, "a seed after the welcome cannot freeze a live room")
        XCTAssertNil(store.abandonedAt)
    }

    func test_cursorNoticeUpdatesRenderOnlyPresence_PROTOCOL9() {
        let (store, _) = makeLiveStore()
        store.receive(.cursor(CursorMessage(userId: "u2", cell: 17, direction: .across)))
        XCTAssertEqual(store.cursors["u2"], Cursor(userId: "u2", cell: 17, direction: .across))
        XCTAssertEqual(store.seq, 0, "cursors carry no seq and mutate no durable state")
    }

    func test_moveCursorEmitsAnEphemeralFrameWithoutAnOverlayEntry_PROTOCOL9() {
        let (store, _) = makeLiveStore()
        store.moveCursor(cell: 4, direction: .down)
        XCTAssertEqual(store.outbox, [.moveCursor(MoveCursorMessage(cell: 4, direction: .down))])
        XCTAssertTrue(store.overlay.isEmpty)
    }

    // The session holds cursors in memory only, so a redeploy forgets them. A person who sits
    // still through it must still be placed on every other screen once they are back
    // (PROTOCOL.md §9). Twins of the web store's re-send tests.

    private func welcome(_ board: Board, role: Role) -> ServerMessage {
        .welcome(
            WelcomeMessage(
                protocolVersion: 1,
                selfIdentity: WelcomeMessage.SelfIdentity(userId: "me", role: role),
                board: board))
    }

    /// The frames emitted since `mark`, so a test reads only what one step sent.
    private func sent(_ store: GameStore, since mark: Int) -> [ClientMessage] {
        Array(store.outbox.dropFirst(mark))
    }

    func test_reSendsTheCurrentCursorAfterAReconnectWelcomeWithNoMove_PROTOCOL9() {
        let (store, _) = makeLiveStore()
        store.moveCursor(cell: 4, direction: .across)
        store.connectionLost()
        let mark = store.outbox.count
        store.receive(welcome(board()))
        XCTAssertEqual(
            sent(store, since: mark), [.moveCursor(MoveCursorMessage(cell: 4, direction: .across))])
    }

    func test_holdsAMoveMadeWhileReconnectingAndSendsTheNewestAfterTheWelcome_PROTOCOL9() {
        let (store, _) = makeLiveStore()
        store.moveCursor(cell: 4, direction: .across)
        store.connectionLost()
        let mark = store.outbox.count
        store.moveCursor(cell: 9, direction: .down)
        XCTAssertEqual(
            sent(store, since: mark), [], "held while reconnecting: the welcome sends the newest")
        store.receive(welcome(board()))
        XCTAssertEqual(
            sent(store, since: mark), [.moveCursor(MoveCursorMessage(cell: 9, direction: .down))])
    }

    func test_reSendsNothingAfterAWelcomeWhenNoCursorWasEverSet_PROTOCOL9() {
        let (store, _) = makeLiveStore()
        store.connectionLost()
        let mark = store.outbox.count
        store.receive(welcome(board()))
        XCTAssertEqual(sent(store, since: mark), [])
    }

    func test_reSendsNothingWhenTheWelcomeSaysThisUserIsNowASpectator_PROTOCOL5() {
        let (store, _) = makeLiveStore()
        store.moveCursor(cell: 4, direction: .across)
        store.connectionLost()
        let mark = store.outbox.count
        store.receive(welcome(board(), role: .spectator))
        XCTAssertEqual(sent(store, since: mark), [])
        // The spectator welcome forgot it: a later solver welcome has nothing to put back.
        store.connectionLost()
        store.receive(welcome(board(), role: .solver))
        XCTAssertEqual(sent(store, since: mark), [])
    }

    func test_doesNotReSendOnAResyncSnapshot_PROTOCOL9() {
        let (store, _) = makeLiveStore()
        store.moveCursor(cell: 4, direction: .across)
        let mark = store.outbox.count
        store.receive(.sync(SyncMessage(board: board())))
        XCTAssertEqual(
            sent(store, since: mark), [], "the socket never dropped, so the session still has it")
    }

    func test_heartbeatEmitsThroughTheSingleOutboundPath_PROTOCOL9() {
        let (store, _) = makeLiveStore()
        store.heartbeat()
        XCTAssertEqual(store.outbox, [.heartbeat(HeartbeatMessage())])
    }

    // MARK: - Non-fatal errors surface (PROTOCOL.md §8)

    func test_nonFatalErrorSurfacesTheRejectionAndClearsItsOverlayEntry_INV10() {
        let (store, _) = makeLiveStore()
        store.placeLetter(cell: 0, value: "A", commandId: "c1")
        let rejection = ErrorMessage(
            code: .rateLimited, message: "slow down", fatal: false, commandId: "c1")
        store.receive(.error(rejection))
        XCTAssertTrue(store.overlay.isEmpty)
        XCTAssertEqual(store.lastRejection, rejection)
    }

    // MARK: - The derived timer origin (D15; PROTOCOL.md §6): delta path

    func test_firstFillDeltaStartsTheTimerWithoutWaitingForASnapshot_D15() {
        let (store, _) = makeLiveStore()
        XCTAssertNil(store.firstFillAt)
        store.receive(cellSet(seq: 1, cell: 0, value: "A", firstFillAt: "2026-07-07T19:02:11Z"))
        XCTAssertEqual(store.firstFillAt, "2026-07-07T19:02:11Z")
    }

    // MARK: - Filled count for the born-live island frame (PROTOCOL.md §12a)

    /// A fresh store carries nothing, so no fill: the born-live frame reads 0 filled, the
    /// same floor the server's empty board reports.
    func test_filledCountIsZeroOnAFreshStore_PROTOCOL12a() {
        XCTAssertEqual(GameStore().filledCount, 0)
    }

    /// Filled counts one cell per non-nil value from the snapshot: exactly the server's
    /// filledCount rule (apps/session/src/hydrate.ts, `v !== null`), so the island's first
    /// frame and the emitter's first push agree on how full the grid is.
    func test_filledCountMatchesTheServersNonNullValueRule_PROTOCOL12a() {
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 20)
        cells[0] = Cell(v: "A", by: "me")
        cells[3] = Cell(v: "B", by: "u-other")
        cells[7] = Cell(v: "C", by: "me")
        let (store, _) = makeLiveStore(board(cells: cells))
        XCTAssertEqual(store.filledCount, 3)
    }

    /// A cleared cell keeps its clearer as `by` with `v:nil` (PROTOCOL.md §4, §6) and does
    /// NOT count as filled, matching the server (a cell counts only when `v !== null`), so a
    /// clear lowers the born-live count exactly as it lowers the pushed one.
    func test_filledCountExcludesClearedCells_PROTOCOL12a() {
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 20)
        cells[0] = Cell(v: "A", by: "me")
        cells[3] = Cell(v: nil, by: "me")  // cleared: has a writer, no value
        let (store, _) = makeLiveStore(board(cells: cells))
        XCTAssertEqual(store.filledCount, 1, "a cleared cell holds a writer but no value: not filled")
    }

    /// The optimistic overlay is a render concern (INV-10); the born-live frame carries
    /// CONFIRMED progress, so a pending place does not inflate the count until the server's
    /// echo lands as sequenced state.
    func test_filledCountCountsConfirmedStateNotTheOptimisticOverlay_INV10() {
        let (store, _) = makeLiveStore()
        store.placeLetter(cell: 0, value: "A", commandId: "c1")
        XCTAssertEqual(store.filledCount, 0, "a pending overlay entry is not confirmed fill")
        store.receive(
            cellSet(seq: 1, cell: 0, value: "A", by: "me", commandId: "c1"))
        XCTAssertEqual(store.filledCount, 1, "the server echo confirms the fill")
    }

    /// A live delta raises the count and a delta erase lowers it, tracking sequenced state
    /// cell by cell so the born-live frame is always the room's real progress at request time.
    func test_filledCountTracksLiveDeltasAndErases_PROTOCOL12a() {
        let (store, _) = makeLiveStore()
        store.receive(cellSet(seq: 1, cell: 0, value: "A", firstFillAt: "2026-07-07T19:02:11Z"))
        store.receive(cellSet(seq: 2, cell: 1, value: "B"))
        XCTAssertEqual(store.filledCount, 2)
        store.receive(cellSet(seq: 3, cell: 0, value: nil))
        XCTAssertEqual(store.filledCount, 1, "an erase drops the value: no longer filled")
    }

    // MARK: - Room check (PROTOCOL.md §5, §10; D27), mirrored from the web store

    private func puzzleChecked(
        seq: Int, wrongCells: [Int], checkCount: Int, commandId: String = "c-check"
    ) -> ServerMessage {
        .puzzleChecked(
            PuzzleCheckedMessage(
                seq: seq, wrongCells: wrongCells, checkCount: checkCount,
                commandId: commandId, at: "2026-07-16T00:00:00Z"))
    }

    func test_puzzleCheckedAppliesMarksAndCountUnderTheSeqGate_PROTOCOL10() {
        let (store, _) = makeLiveStore(board(seq: 3))
        store.receive(puzzleChecked(seq: 4, wrongCells: [2, 5, 9], checkCount: 1))
        XCTAssertEqual(store.checkedWrong, [2, 5, 9])
        XCTAssertEqual(store.checkCount, 1)
        XCTAssertEqual(store.seq, 4, "a check consumes a seq exactly as cellSet")
    }

    func test_puzzleCheckedReplacesStandingMarksWholesale_PROTOCOL10() {
        let (store, _) = makeLiveStore()
        store.receive(puzzleChecked(seq: 1, wrongCells: [2, 5], checkCount: 1))
        store.receive(puzzleChecked(seq: 2, wrongCells: [7], checkCount: 2))
        XCTAssertEqual(store.checkedWrong, [7], "the event replaces, never unions")
        XCTAssertEqual(store.checkCount, 2)
    }

    func test_stalePuzzleCheckedIsDiscarded_PROTOCOL7() {
        let (store, _) = makeLiveStore(board(seq: 5))
        store.receive(puzzleChecked(seq: 3, wrongCells: [1], checkCount: 9))
        XCTAssertTrue(store.checkedWrong.isEmpty)
        XCTAssertEqual(store.checkCount, 0)
        XCTAssertEqual(store.seq, 5)
    }

    /// The marks and count ride every snapshot (PROTOCOL.md §4), so reconnect and
    /// resync heal the check state with no delta replay — and a snapshot without
    /// marks clears a stale local set wholesale.
    func test_snapshotHealsMarksAndCount_PROTOCOL4() {
        let (store, _) = makeLiveStore(board(checkedWrongCells: [4, 11], checkCount: 2))
        XCTAssertEqual(store.checkedWrong, [4, 11])
        XCTAssertEqual(store.checkCount, 2)
        store.receive(.sync(SyncMessage(board: board(seq: 8, checkedWrongCells: [11], checkCount: 3))))
        XCTAssertEqual(store.checkedWrong, [11], "the snapshot replaces sequenced state wholesale")
        XCTAssertEqual(store.checkCount, 3)
    }

    /// The §10 clearing rule: a cellSet that CHANGES the cell's value removes the
    /// mark — a different letter or a clear — because the mark's claim is stale.
    func test_cellSetValueChangeClearsTheMark_PROTOCOL10() {
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 20)
        cells[2] = Cell(v: "A", by: "u-other")
        cells[5] = Cell(v: "B", by: "u-other")
        let (store, _) = makeLiveStore(board(cells: cells, checkedWrongCells: [2, 5], checkCount: 1))
        store.receive(cellSet(seq: 1, cell: 2, value: "X"))
        XCTAssertEqual(store.checkedWrong, [5], "an overwrite with a new letter clears the mark")
        store.receive(cellSet(seq: 2, cell: 5, value: nil))
        XCTAssertTrue(store.checkedWrong.isEmpty, "a clear to null clears the mark")
        XCTAssertEqual(store.checkCount, 1, "the count is permanent; edits never lower it")
    }

    /// A same-value no-op keeps the mark, because the mark is still true (PROTOCOL.md
    /// §10; D27 rejected clearing on any write for exactly this case).
    func test_cellSetSameValueKeepsTheMark_PROTOCOL10() {
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 20)
        cells[2] = Cell(v: "A", by: "u-other")
        let (store, _) = makeLiveStore(board(cells: cells, checkedWrongCells: [2], checkCount: 1))
        store.receive(cellSet(seq: 1, cell: 2, value: "A"))
        XCTAssertEqual(store.checkedWrong, [2], "a same-value rewrite is not a value change")
    }

    /// A teammate retyping the marked letter in lowercase reaches the wire as the
    /// server-normalized SAME value (INV-1: normalization is byte-wise ASCII on both
    /// sides), so the mark stands: normalize-same is same-value, never a change.
    func test_normalizedSameValueEchoKeepsTheMark_INV1() {
        var cells = Array(repeating: Cell(v: nil, by: nil), count: 20)
        cells[2] = Cell(v: "A", by: "me")
        let (store, _) = makeLiveStore(board(cells: cells, checkedWrongCells: [2], checkCount: 1))
        // The teammate typed "a"; the server's echo carries the normalized "A".
        store.receive(cellSet(seq: 1, cell: 2, value: "A", by: "u-other", commandId: "c-low"))
        XCTAssertEqual(store.checkedWrong, [2])
    }

    // MARK: - The checkPuzzle intent (PROTOCOL.md §5; design R1, R2)

    func test_checkPuzzleSendsOneCommandWithAMintedId_PROTOCOL5() {
        let store = GameStore(newCommandId: { "c-minted" })
        store.receive(welcome(board()))
        store.checkPuzzle()
        XCTAssertEqual(
            store.outbox, [.checkPuzzle(CheckPuzzleMessage(commandId: "c-minted"))])
        XCTAssertTrue(
            store.overlay.isEmpty, "a check is not a cell write: no optimistic entry")
    }

    func test_checkPuzzleHonorsACallerSuppliedCommandId_PROTOCOL5() {
        let (store, _) = makeLiveStore()
        store.checkPuzzle(commandId: "c-explicit")
        XCTAssertEqual(
            store.outbox, [.checkPuzzle(CheckPuzzleMessage(commandId: "c-explicit"))])
    }

    func test_checkPuzzleRefusedWhileConnectingAndAfterTerminal_INV4() {
        let connecting = GameStore()
        connecting.checkPuzzle()
        XCTAssertTrue(connecting.outbox.isEmpty, "no authoritative board yet")
        let (completed, _) = makeLiveStore(board(status: .completed))
        completed.checkPuzzle()
        XCTAssertTrue(completed.outbox.isEmpty, "the server would answer GAME_NOT_ONGOING")
    }

    /// GRID_NOT_FULL is non-fatal and silent (PROTOCOL.md §11; design R2): the
    /// rejection is recorded, no overlay entry exists for the check's commandId to
    /// clear (the handler must not assume one), and the connection stays live.
    func test_gridNotFullRejectionIsSilentAndClearsNoOverlay_PROTOCOL11() {
        let (store, _) = makeLiveStore()
        store.placeLetter(cell: 0, value: "A", commandId: "c-cell")
        store.checkPuzzle(commandId: "c-check")
        let rejection = ErrorMessage(
            code: .gridNotFull, message: "grid not full", fatal: false, commandId: "c-check")
        store.receive(.error(rejection))
        XCTAssertEqual(store.lastRejection, rejection)
        XCTAssertEqual(store.overlay.map(\.commandId), ["c-cell"], "the cell entry is untouched")
        XCTAssertEqual(store.sync, .live)
    }

    /// The live-event beat surfaces for the view's haptic exactly once per applied
    /// event; snapshot healing is history arriving and stays silent.
    func test_onPuzzleCheckedFiresForTheLiveEventNotForSnapshots_PROTOCOL7() {
        var beats: [Int] = []
        let store = GameStore()
        store.onPuzzleChecked = { beats.append($0.checkCount) }
        store.receive(welcome(board(checkedWrongCells: [3], checkCount: 1)))
        XCTAssertEqual(beats, [], "healing marks from a welcome is not a moment")
        store.receive(puzzleChecked(seq: 1, wrongCells: [3, 4], checkCount: 2))
        XCTAssertEqual(beats, [2])
        store.receive(puzzleChecked(seq: 1, wrongCells: [3, 4], checkCount: 2))
        XCTAssertEqual(beats, [2], "a stale redelivery never re-fires the beat")
    }

    // MARK: - The mailbox (AD-1): one consumption loop, one ordered outbound pump

    func test_mailboxAppliesInboundInOrderAndForwardsEmissionsFIFO_AD1_PROTOCOL7() async throws {
        let transport = RecordingTransport()
        let store = GameStore()
        let run = Task { await store.run(transport) }

        transport.deliver(welcome(board(seq: 12)))
        try await waitUntil("store goes live") { store.sync == .live }

        // A local intent interleaves with event application in the one total order.
        store.placeLetter(cell: 0, value: "A", commandId: "c1")
        try await waitUntil("intent frame forwarded") { await transport.sentCount == 1 }

        // A gap makes the store emit requestSync; the pump forwards it after c1.
        transport.deliver(cellSet(seq: 15, cell: 1, value: "B"))
        try await waitUntil("requestSync forwarded") { await transport.sentCount == 2 }
        let sent = await transport.sent
        XCTAssertEqual(
            sent,
            [
                .placeLetter(PlaceLetterMessage(commandId: "c1", cell: 0, value: "A")),
                .requestSync(RequestSyncMessage()),
            ],
            "outbound frames leave in emission order through the single pump")
        XCTAssertEqual(store.sync, .resyncing)

        // The inbound stream finishing IS the transport drop (Ports.swift): the
        // mailbox turns it into reconnecting and returns.
        transport.finish()
        await run.value
        XCTAssertEqual(store.sync, .reconnecting)
        XCTAssertEqual(
            store.overlay, [PendingCommand(commandId: "c1", cell: 0, value: "A")],
            "the overlay survives the drop for the reconnect re-send (INV-10)")
    }

    func test_mailboxForwardsReconciliationResendsAfterASyncSnapshot_INV10_PROTOCOL8() async throws {
        let transport = RecordingTransport()
        let store = GameStore(
            seed: GameStore.Seed(
                seq: 20, sync: .resyncing,
                overlay: [PendingCommand(commandId: "c-live", cell: 3, value: "K")]))
        let run = Task { await store.run(transport) }

        transport.deliver(.sync(SyncMessage(board: board(seq: 24))))
        try await waitUntil("re-send forwarded") { await transport.sentCount == 1 }
        let sent = await transport.sent
        XCTAssertEqual(
            sent, [.placeLetter(PlaceLetterMessage(commandId: "c-live", cell: 3, value: "K"))])
        XCTAssertEqual(store.sync, .live)

        transport.finish()
        await run.value
    }

    /// Cooperatively wait for a condition driven by the mailbox's own tasks. All the
    /// moving parts share the main actor, so yielding lets them run; the bound only
    /// exists to fail loudly instead of hanging.
    private func waitUntil(
        _ what: String,
        file: StaticString = #filePath,
        line: UInt = #line,
        _ condition: () async -> Bool
    ) async throws {
        for _ in 0..<10_000 {
            if await condition() { return }
            await Task.yield()
        }
        XCTFail("timed out waiting until \(what)", file: file, line: line)
    }
}

/// A scripted Transport (Ports.swift): the test yields inbound frames and records what
/// the store's pump sends. An actor, so the recording is data-race free under Swift 6.
@available(iOS 17.0, macOS 14.0, *)
private actor RecordingTransport: Transport {
    nonisolated let inbound: AsyncStream<ServerMessage>
    private nonisolated let continuation: AsyncStream<ServerMessage>.Continuation
    private(set) var sent: [ClientMessage] = []

    var sentCount: Int { sent.count }

    init() {
        let (stream, continuation) = AsyncStream<ServerMessage>.makeStream()
        self.inbound = stream
        self.continuation = continuation
    }

    nonisolated func deliver(_ message: ServerMessage) {
        continuation.yield(message)
    }

    nonisolated func finish() {
        continuation.finish()
    }

    func connect() async throws {}

    func send(_ message: ClientMessage) async {
        sent.append(message)
    }

    func close() async {}
}
