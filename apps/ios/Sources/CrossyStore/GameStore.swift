// The client store (AD-1): sequenced state plus an optimistic overlay, reconciled to
// the server's order (DESIGN.md §10, INV-10; PROTOCOL.md §7, §8). The client-store
// vectors (vectors/v1/client-store) are the specification; Tests/CrossyStoreTests
// executes every case against this class, mirroring the web twin
// (apps/web/src/store/gameStore.ts) so the two stores cannot drift. The store speaks
// wire types from CrossyProtocol and sends through the Transport port, so tests need
// no socket.

import CrossyProtocol
import Foundation
import Observation

/// The store's connection state. Three of these are the PROTOCOL.md §7 wire lifecycle
/// (token set normative in vectors/README.md): `live` applies events in order;
/// `resyncing` has seen a gap, sent `requestSync`, and ignores sequenced events until
/// the next snapshot; `reconnecting` lost the socket after a drop or fatal error and
/// waits for the reconnect `welcome` to reconcile.
///
/// `connecting` is the honest initial state before the first `welcome` ever lands,
/// mirrored from the web store: no board exists yet, so it is deliberately distinct
/// from `reconnecting` (a post-drop state) and local mutations are refused until there
/// is authoritative state to build on. It is client-local and pre-handshake: no vector
/// encodes it (every case supplies an explicit `given.sync` and only transitions
/// produce live/resyncing/reconnecting), and no wire message carries it.
public enum SyncState: String, Sendable, Equatable {
    case connecting
    case live
    case resyncing
    case reconnecting
}

/// A sent-but-unconfirmed mutation (PROTOCOL.md §8). `value` is nil for a pending
/// clearCell. `agedOut` marks an entry past the recent-command window K, so snapshot
/// reconciliation drops it instead of re-sending; how a client measures age against K
/// is deliberately unsettled (PROTOCOL.md §8, "Age against K"), so nothing in this
/// store derives the flag. The vectors supply it as case input.
public struct PendingCommand: Sendable, Equatable {
    public let commandId: String
    public let cell: Int
    public let value: String?
    /// The pending letter is pencil (PROTOCOL.md §8; D33): it renders in pencil before its
    /// echo, and a re-send keeps it. Always false on a pending clear.
    public let pencil: Bool
    /// The pending letter's hand, kept the same way (D54). Nil when typed and on a clear.
    public let hand: String?
    public let agedOut: Bool

    public init(
        commandId: String, cell: Int, value: String?, pencil: Bool = false, hand: String? = nil,
        agedOut: Bool = false
    ) {
        self.commandId = commandId
        self.cell = cell
        self.value = value
        self.pencil = pencil
        self.hand = hand
        self.agedOut = agedOut
    }
}

/// A conflict-flash trigger (PROTOCOL.md §8, D02): the store detects, the view
/// animates the ~300 ms flash in the writer's color.
public struct ConflictFlash: Sendable, Equatable {
    public let cell: Int
    public let by: String

    public init(cell: Int, by: String) {
        self.cell = cell
        self.by = by
    }
}

/// The open check vote as the store holds it for the view (PROTOCOL.md §4, §10; D32), the
/// render-facing twin of the wire `BoardCheckVote`. `openedSeq` is the vote's identity (the
/// `voteSeq` a ballot names); `electorate` is the frozen ascending eligible voters; `approvals`
/// and `rejections` are the ascending userIds voted each way, `approvals` opening as `[by]`;
/// `needed` is the carried strict majority; `expiresAt` is the absolute ISO 8601 timeout. It
/// is created by `checkVoteOpened`, updated by each `checkVoteCast`, cleared by
/// `checkVoteClosed`, and reconstructed wholesale from every snapshot.
public struct CheckVoteState: Sendable, Equatable {
    public let openedSeq: Int
    public let by: String
    public let electorate: [String]
    public var approvals: [String]
    public var rejections: [String]
    public let needed: Int
    public let expiresAt: String

    public init(
        openedSeq: Int, by: String, electorate: [String], approvals: [String],
        rejections: [String], needed: Int, expiresAt: String
    ) {
        self.openedSeq = openedSeq
        self.by = by
        self.electorate = electorate
        self.approvals = approvals
        self.rejections = rejections
        self.needed = needed
        self.expiresAt = expiresAt
    }

    /// Reconstruct from a board snapshot's `checkVote` (a reconnect mid-vote heals fully).
    public init(_ wire: BoardCheckVote) {
        self.init(
            openedSeq: wire.openedSeq, by: wire.by, electorate: wire.electorate,
            approvals: wire.approvals, rejections: wire.rejections, needed: wire.needed,
            expiresAt: wire.expiresAt)
    }

    /// Is this a solo electorate (the proposer alone)? The vote auto-passes; the UI shows no
    /// vote chrome (PROTOCOL.md §10, D32; Wave 15.5 UX).
    public var isSolo: Bool { electorate.count <= 1 }
}

/// One GameStore per connected game (ARCHITECTURE.md §3): the client mirror of the
/// server's per-game actor. `@MainActor` and `@Observable` (AD-3): SwiftUI reads it
/// synchronously with no hop, and every transition is O(1)-ish work the main thread
/// absorbs trivially. The single mailbox is `run(_:)`, the one consumption loop over
/// the transport's inbound stream; local intents are MainActor calls, so event
/// application and intents interleave in one total order on the main actor.
///
/// Views see sequenced state painted with the overlay and nothing else (INV-10),
/// through `renderValue(_:)`.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class GameStore {
    /// Starting state, used by the vector suite to seed `given` and by previews. A
    /// freshly opened game omits it and starts `connecting` (see `SyncState`).
    public struct Seed: Sendable {
        public var seq: Int
        public var sync: SyncState
        public var status: GameStatus
        public var cells: [Int: Cell]
        public var overlay: [PendingCommand]

        public init(
            seq: Int,
            sync: SyncState,
            status: GameStatus = .ongoing,
            cells: [Int: Cell] = [:],
            overlay: [PendingCommand] = []
        ) {
            self.seq = seq
            self.sync = sync
            self.status = status
            self.cells = cells
            self.overlay = overlay
        }
    }

    // MARK: - Read surface (views are pure functions of this)

    /// Last applied sequence number (PROTOCOL.md §7).
    public private(set) var seq: Int
    public private(set) var sync: SyncState
    public private(set) var status: GameStatus
    /// Sequenced cells, sparse: an unlisted cell is `{v: nil, by: nil}` (a black
    /// square or a never-written cell, PROTOCOL.md §4).
    public private(set) var cells: [Int: Cell]
    /// The optimistic overlay in send order, oldest first (PROTOCOL.md §8).
    public private(set) var overlay: [PendingCommand]
    /// Presence, render-only: never persisted, never sequenced (PROTOCOL.md §9).
    public private(set) var participants: [Participant] = []
    /// Live cursors by userId, render-only (PROTOCOL.md §9).
    public private(set) var cursors: [String: Cursor] = [:]
    /// The derived timer origin (root DESIGN.md D15): set once from the first fill's
    /// delta `cellSet` (PROTOCOL.md §6) and authoritative from every snapshot (§4).
    public private(set) var firstFillAt: String?
    public private(set) var completedAt: String?
    public private(set) var abandonedAt: String?
    public private(set) var stats: Stats?
    /// The square whose `cellSet` finished the board, set by the `gameCompleted` that follows it;
    /// nil when the finish came by snapshot (a welcome or sync names no finishing square). The
    /// finish wake's input, the web store's `finalCell`.
    public private(set) var finalCell: Int?
    /// The last sequenced `cellSet`'s square since the last snapshot.
    @ObservationIgnored private var lastSetCell: Int?
    /// The local cursor as last relayed, off the render path. The session holds cursors in
    /// memory only, so a redeploy forgets them; the reconnect welcome re-sends this one
    /// (PROTOCOL.md §9). The web store's `ownCursor`.
    @ObservationIgnored private var ownCursor: MoveCursorMessage?
    /// The standing room-check marks (PROTOCOL.md §4, §10; D27): indices only,
    /// never values or answers (INV-6). Replaced wholesale by every accepted
    /// `puzzleChecked` and by every snapshot; a mark clears only when the cell's
    /// value changes (`applyCellSet`). Mirrors the web store's `checkedWrongCells`.
    public private(set) var checkedWrong: Set<Int> = []
    /// The game's total accepted checks; permanent, never reset (PROTOCOL.md §10).
    public private(set) var checkCount: Int = 0
    /// Whether the last letter left the board full and wrong (PROTOCOL.md §6). Nil: no letter has come since
    /// the last snapshot, which says it by its board and its status.
    public private(set) var lastLetterFullButWrong: Bool?
    /// The open check vote (PROTOCOL.md §4, §10; D32), nil when none is open. Created by
    /// `checkVoteOpened`, updated by `checkVoteCast`, cleared by `checkVoteClosed`, and
    /// reconstructed wholesale from every snapshot so a reconnect mid-vote heals fully. The
    /// vote events are sequenced, so this rides the §7 seq gate exactly like `checkedWrong`.
    public private(set) var checkVote: CheckVoteState?
    /// What the room's TV shows on demand (PROTOCOL.md §4, §9b): the open clues and the join
    /// code, with the room's invite code while the join code is on. Replaced by every snapshot
    /// and every `screenOptions` notice, and by a local flip until the room answers. Not
    /// sequenced, never reconciled. Both off until the room says otherwise.
    public private(set) var screenOptions: BoardScreenOptions = .off
    public private(set) var selfUserId: String?
    /// The last non-fatal rejection, surfaced for the UI (PROTOCOL.md §8: a non-fatal
    /// error clears the matching overlay entry and surfaces the rejection).
    public private(set) var lastRejection: ErrorMessage?
    /// What the server said as it closed this connection, for whoever decides on the next dial.
    /// Nil when the connection was only lost, and nil again as the next one starts. It moves no
    /// state: after any of these the store is `reconnecting` with its overlay whole.
    @ObservationIgnored public private(set) var parting: Parting?
    public enum Parting: Equatable, Sendable {
        case removed
        case refused(ErrorCode)
    }
    /// Outbound frames awaiting the transport pump, in send order. Transitions append
    /// synchronously, so the vector suite asserts `then.send` deterministically;
    /// `run(_:)` drains to the transport in the same order.
    public private(set) var outbox: [ClientMessage] = []
    /// The reconnect walk (AD-6). The store owns the decision state; the adapter
    /// consumes delays via `nextReconnectDelaySeconds()` and only sleeps and dials.
    public private(set) var backoff: BackoffSchedule

    /// The view animates the ~300 ms conflict flash; the store only detects the
    /// trigger (PROTOCOL.md §8, D02). Vectors exclude it: ephemeral view animation.
    @ObservationIgnored public var onConflictFlash: (@MainActor (ConflictFlash) -> Void)?

    /// A live fill: one sequenced `cellSet` applied (PROTOCOL.md §6), never a snapshot, with the
    /// sequenced squares that held a letter just before it. The milestone glance reads these
    /// (CrosstopherMilestone.swift). One listener (CrossyUI's CrosstopherInRoom.swift).
    @ObservationIgnored public var onLiveFill:
        (@MainActor (_ cell: Int, _ filled: Bool, _ before: Set<Int>) -> Void)?

    /// The composition root raises the kicked terminal from this notice (EXPERIENCE.md
    /// Kicked; the I2d flag lives on RoomChromeModel). The `kicked` frame carries no
    /// `seq` and mutates no sequenced state (PROTOCOL.md §6: it is followed by close
    /// 1008), so the store reconciles nothing and the vectors exclude it; it only
    /// surfaces the notice to the root, the one place that owns the exit, exactly as
    /// `onConflictFlash` surfaces the flash to the view. Set by the composition root.
    @ObservationIgnored public var onKicked: (@MainActor (KickedMessage) -> Void)?

    /// A live `puzzleChecked` landed (PROTOCOL.md §6, §10): the onConflictFlash
    /// pattern for the one moment the room checked itself. Fired only under the §7
    /// seq gate — snapshot healing (welcome/sync carrying standing marks) is history
    /// arriving, not a moment, and stays silent. The marks and count themselves are
    /// state (`checkedWrong`/`checkCount`); this only surfaces the beat for the
    /// view's haptic. One listener, the vote (CrossyUI's RoomVote): a second would silence it.
    @ObservationIgnored public var onPuzzleChecked: (@MainActor (PuzzleCheckedMessage) -> Void)?

    /// A check vote opened, cast, or closed (PROTOCOL.md §6, §10; D32): the onPuzzleChecked
    /// pattern for the three vote beats. Fired only under the §7 seq gate, so snapshot healing
    /// (a reconnect welcome carrying an open vote) stays silent and the view presents the vote
    /// card's beats only on a live transition, never on history arriving. The vote state
    /// itself is `checkVote`; these only surface the beats for haptics and motion. One listener,
    /// as for onPuzzleChecked.
    @ObservationIgnored public var onCheckVoteOpened: (@MainActor (CheckVoteOpenedMessage) -> Void)?
    @ObservationIgnored public var onCheckVoteCast: (@MainActor (CheckVoteCastMessage) -> Void)?
    /// With the vote as it stood, every answer in it: `checkVote` is nil by then. Nil for a close with no vote open.
    @ObservationIgnored public var onCheckVoteClosed: (@MainActor (CheckVoteClosedMessage, CheckVoteState?) -> Void)?

    /// Inbound reactions hand off to the view layer through this, the onConflictFlash
    /// pattern: the store holds NOTHING for a reaction (never stored, never sequenced,
    /// never in a snapshot; PROTOCOL.md §9, D24), so decay and render belong wholly to
    /// the sticker layer. One listener (CrossyUI's RoomReactions).
    @ObservationIgnored public var onReaction: (@MainActor (ReactionMessage) -> Void)?

    /// Inbound flares hand off here, the onReaction pattern: the store holds nothing for a
    /// flare (PROTOCOL.md §9: fan-out, then gone, never in a snapshot), so its clock, its
    /// marks and its line belong to the room's view layer (design/solve/FLARE.md). A flare
    /// moves no cursor, so it never touches `cursors`. One listener (CrossyUI's RoomFlare).
    @ObservationIgnored public var onFlare: (@MainActor (FlareNotice) -> Void)?

    /// Somebody asked this person about a clue (PROTOCOL.md section 12h). The onFlare pattern: no snapshot
    /// carries one, so the room's view layer holds what waits (design/solve/ASKING.md A14, A15).
    /// One listener (CrossyUI's RoomAsking).
    @ObservationIgnored public var onAsked: (@MainActor (AskedNotice) -> Void)?

    /// How many times a `welcome` has landed. What a snapshot does not carry is read again after each.
    public private(set) var welcomes = 0

    /// Who has left since this phone has been listening, whoever left last first. Nobody who is back.
    @ObservationIgnored public private(set) var departed: [String] = []

    /// The seat the welcome named, for the gates that need it before any roster lands.
    @ObservationIgnored private var welcomeRole: Role?

    @ObservationIgnored private let newCommandId: () -> String
    @ObservationIgnored private var outboxWake: AsyncStream<Void>.Continuation?

    public init(
        seed: Seed? = nil,
        backoff: BackoffSchedule = BackoffSchedule(),
        newCommandId: (() -> String)? = nil
    ) {
        self.seq = seed?.seq ?? 0
        self.sync = seed?.sync ?? .connecting
        self.status = seed?.status ?? .ongoing
        self.cells = seed?.cells ?? [:]
        self.overlay = seed?.overlay ?? []
        self.backoff = backoff
        // PROTOCOL.md §3: commandId is a client-generated UUIDv4. Lowercased to the
        // RFC 4122 canonical form the web's crypto.randomUUID emits; the fold is
        // ASCII-only by construction (UUID text is ASCII hex and dashes; INV-1).
        self.newCommandId = newCommandId ?? { UUID().uuidString.asciiLowercasedUUID() }
    }

    /// The composite the user sees for one cell (INV-10): sequenced state painted
    /// with the overlay, the most recently sent pending entry winning per cell
    /// (PROTOCOL.md §8). Pending values render through the same path as confirmed
    /// ones, so the view cannot tell them apart.
    public func renderValue(_ cell: Int) -> String? {
        for entry in overlay.reversed() where entry.cell == cell {
            return entry.value
        }
        return cells[cell]?.v
    }

    /// Whether the composite the user sees for one cell is pencil (INV-10; D33): the
    /// same composite as `renderValue`, the newest pending entry winning, so an
    /// optimistic pencil letter renders in pencil before its echo and a pending ink write
    /// over a pencil letter renders ink. An empty cell is neither.
    public func renderPencil(_ cell: Int) -> Bool {
        for entry in overlay.reversed() where entry.cell == cell {
            return entry.value != nil && entry.pencil
        }
        guard let sequenced = cells[cell], sequenced.v != nil else { return false }
        return sequenced.p
    }

    /// The hand the composite the user sees for one cell was written in (INV-10; D54), or nil
    /// for a letter to show in print. The text as it came: whether it reads is the drawer's to
    /// ask (CrossyHand).
    public func renderHand(_ cell: Int) -> String? {
        for entry in overlay.reversed() where entry.cell == cell {
            return entry.hand
        }
        return cells[cell]?.h
    }

    /// Who wrote the composite the user sees for one cell (INV-10), or nil for an empty one. What is not yet
    /// confirmed is this person's own.
    public func renderWriter(_ cell: Int) -> String? {
        for entry in overlay.reversed() where entry.cell == cell {
            return entry.value == nil ? nil : selfUserId
        }
        return cells[cell].flatMap { $0.v == nil ? nil : $0.by }
    }

    /// Filled playable cells: the count the Live Activity carries at frame one, so the
    /// island is born live instead of waiting for the first push (PROTOCOL.md §12a). One
    /// cell per non-nil sequenced value; the optimistic overlay is a render concern
    /// (INV-10) and stays out, so the island's first frame carries confirmed progress. A
    /// cleared cell keeps its `by` with `v:nil` and does NOT count, mirroring the server's
    /// `filledCount` exactly (apps/session/src/hydrate.ts), so the born-live first frame
    /// and the emitter's first push agree on how full the grid is. `total` is not here: it
    /// is grid geometry (playable cells, blocks excluded), which the store never holds; the
    /// composition root supplies it from the puzzle.
    public var filledCount: Int {
        cells.values.reduce(0) { $0 + ($1.v != nil ? 1 : 0) }
    }

    // MARK: - Local intents (PROTOCOL.md §8: overlay entry plus send)

    /// `pencil` writes the letter in pencil (PROTOCOL.md §5; D33): the overlay entry
    /// carries it, so the letter renders in pencil before its echo, and the frame sends
    /// `pencil: true`. Ink is the default. `hand` is the letter as it was written (D54).
    public func placeLetter(
        cell: Int, value: String, pencil: Bool = false, hand: String? = nil,
        commandId: String? = nil
    ) {
        sendMutation(
            cell: cell, value: normalizeValue(value), pencil: pencil, hand: hand,
            commandId: commandId)
    }

    public func clearCell(cell: Int, commandId: String? = nil) {
        sendMutation(cell: cell, value: nil, pencil: false, hand: nil, commandId: commandId)
    }

    /// Relay the local cursor to the room (PROTOCOL.md §5, §9). Ephemeral: no overlay,
    /// no seq, best-effort. Refused before the first snapshot (`connecting`), since
    /// there is no authoritative game to move a cursor over yet; the 10/s throttle is
    /// the caller's job (§9). Held while `reconnecting`: the reconnect welcome sends the
    /// newest position instead (`resendCursor`).
    public func moveCursor(cell: Int, direction: Direction) {
        if sync == .connecting { return }
        ownCursor = MoveCursorMessage(cell: cell, direction: direction)
        emit(.moveCursor(MoveCursorMessage(cell: cell, direction: direction)))
    }

    /// Send an emoji reaction at the given cell (PROTOCOL.md §5, §9): moveCursor's
    /// presence-family twin. Stateless by design (D24): no overlay entry, no seq,
    /// nothing recorded here, so a snapshot or resync is provably unable to touch a
    /// sticker. Legal in any game status, completed and abandoned included (§9:
    /// reactions on the finished grid are intended), so unlike a mutation it never
    /// checks `status`. Refused before the first snapshot (`connecting`) like every
    /// intent; the 5/s client cap is the caller's job (§9), matching moveCursor's
    /// caller-owned throttle.
    public func react(emoji: String, cell: Int) {
        if sync == .connecting { return }
        emit(.react(ReactMessage(emoji: emoji, cell: cell)))
    }

    /// Call the room to a square and a direction (PROTOCOL.md §5, §9; design/solve/FLARE.md
    /// F4): the presence family's third frame. Stateless: no overlay, no seq, nothing kept, and
    /// it moves no cursor, the sender's own included. Refused where the session would drop it
    /// (F2): before the first welcome, outside an ongoing game, and from a spectator, who has no
    /// cursor to point at. Not held for a reconnect: a call is for the moment it is made. The
    /// rest between calls is the caller's (FlareCall), longer than the server's 5 s limit.
    public func flare(cell: Int, direction: Direction) {
        if sync == .connecting { return }
        if status != .ongoing { return }
        if selfRole == .spectator { return }
        emit(.flare(FlareMessage(cell: cell, direction: direction)))
    }

    /// Self's seat: the roster's, which a Join in updates, else the welcome's.
    private var selfRole: Role? {
        participants.first { $0.userId == selfUserId }?.role ?? welcomeRole
    }

    /// Flip the room's screen options (PROTOCOL.md §9b): the flags given, and only those, so a
    /// flip never undoes someone else's other switch. The flip shows at once; the room's next
    /// notice or snapshot is its answer and wins. Refused before the first snapshot and outside
    /// an ongoing game, where the server would drop it. Presence family: no overlay, no seq, and
    /// never re-sent, so a flip made offline is lost.
    public func setScreenOptions(openClues: Bool? = nil, joinCode: Bool? = nil) {
        if sync == .connecting { return }
        if status != .ongoing { return }
        if openClues == nil && joinCode == nil { return }
        var next = screenOptions
        if let openClues { next.openClues = openClues }
        if let joinCode { next.joinCode = joinCode }
        // The code stays only while the join code stays on; a TV reads it, a phone never needs it.
        if !next.joinCode { next.inviteCode = nil }
        screenOptions = next
        emit(.setScreenOptions(SetScreenOptionsMessage(openClues: openClues, joinCode: joinCode)))
    }

    /// Somebody's colour as this phone was just told of it (the answer to a change of the person's own,
    /// PROTOCOL.md §12g), ahead of the notice to the whole room, which says the same. An unknown userId
    /// is a no-op.
    public func recolour(userId: String, color: String) {
        guard let index = participants.firstIndex(where: { $0.userId == userId }) else { return }
        let one = participants[index]
        participants[index] = Participant(
            userId: one.userId, displayName: one.displayName, avatarUrl: one.avatarUrl, color: color,
            role: one.role, connected: one.connected)
    }

    /// Drop a participant from the roster after a host kick the server has confirmed
    /// (`DELETE /games/{id}/members/{userId}`, PROTOCOL.md §12). The kick removes the
    /// membership row server-side, but nothing tells this host's own socket: the
    /// `kicked` frame is unicast to the kicked user, and the `playerDisconnected` for
    /// their dropped socket would only grey the row (`connected: false`), not remove
    /// it. So the composition root calls this on the REST success to reflect the
    /// confirmed removal at once; the next snapshot rebuilds `participants` without
    /// them regardless (PROTOCOL.md §7), so this only closes the gap until then.
    /// Idempotent: an unknown userId is a no-op, and a late presence frame cannot
    /// resurrect a denylisted user (they can never reconnect to emit `playerConnected`).
    public func removeParticipant(userId: String) {
        participants.removeAll { $0.userId == userId }
        cursors[userId] = nil
    }

    /// A spectator's Join in (`POST /games/{id}/role`, PROTOCOL.md §12): `change` asks the server
    /// for a solver's seat, and once it confirms, self is seated as a solver here at once. The
    /// session refreshes the seat on this socket (so commands are accepted) but broadcasts no
    /// roster change, so nothing else would tell this store; the web does the same (setRole). A
    /// refusal reaches the caller and leaves the seat as it was. Only a spectator asks: a member
    /// already solving, or a store with no self yet, asks nothing. REST only, never a socket
    /// command, and never sequenced; the next snapshot carries the seat regardless.
    public func joinIn(_ change: () async throws -> Void) async throws {
        guard let selfUserId,
            let index = participants.firstIndex(where: { $0.userId == selfUserId }),
            participants[index].role == .spectator
        else { return }
        try await change()
        guard let seat = participants.firstIndex(where: { $0.userId == selfUserId }) else { return }
        let present = participants[seat]
        participants[seat] = Participant(
            userId: present.userId,
            displayName: present.displayName,
            avatarUrl: present.avatarUrl,
            color: present.color,
            role: .solver,
            connected: present.connected)
    }

    /// Seed the roster from the REST game view before the first `welcome` lands, so
    /// the players pill renders its true width on frame one instead of a single
    /// placeholder puck that snaps wide when the socket answers (owner device finding
    /// 2026-07-11). The REST view carries the ROSTER (who is a member), not presence
    /// (who is live on the socket), so each seeded participant holds the not-yet-heard-
    /// from liveness state the welcome already speaks: `connected: false`, the same
    /// register an away member or a `playerDisconnected` carries. No new liveness state
    /// is invented; membership and liveness stay the two facts the wire already
    /// distinguishes (PROTOCOL.md §4, §9). Gated to `connecting`: the seed is a
    /// pre-handshake courtesy only, so a snapshot re-seed after a live roster exists can
    /// never overwrite real presence with `connected: false`. The `welcome` stays the
    /// authority and rebuilds `participants` wholesale when it lands (`applySnapshot`).
    ///
    /// A later seed never blanks what an earlier one knew: the tapped card seeds true names,
    /// and the REST view then seeds the same members with no name, no colour and maybe no
    /// avatar (its membership row carries a name and a colour only once the game is over). The REST seed decides who belongs,
    /// in its order, with its roles; for a member already held, a blank name or colour or a
    /// missing avatar keeps the one held. A finished room's endgame can build before the
    /// welcome, so a name the store already had stays in its sentences.
    public func seedRoster(_ roster: [Participant]) {
        guard sync == .connecting else { return }
        let held = Dictionary(participants.map { ($0.userId, $0) }, uniquingKeysWith: { a, _ in a })
        participants = roster.map { seed in
            guard let known = held[seed.userId] else { return seed }
            return Participant(
                userId: seed.userId,
                displayName: seed.displayName.isEmpty ? known.displayName : seed.displayName,
                avatarUrl: seed.avatarUrl ?? known.avatarUrl,
                color: seed.color.isEmpty ? known.color : seed.color,
                role: seed.role,
                connected: seed.connected)
        }
    }

    /// Seed a known-completed status before the socket answers (the seeded-birth rule,
    /// DESIGN.md §4, §12): the tapped card already carries the room's completion fact
    /// (`GET /games` `completedAt`), so a solved room retires its key deck from the
    /// push's first frame instead of flashing the deck for the connect beat and dropping
    /// it when the welcome lands completed. Gated to `connecting` exactly like
    /// `seedRoster`: a pre-handshake courtesy the welcome always overrides (applySnapshot
    /// sets status and completedAt from the board). Completion is terminal and immutable
    /// (INV-4), so a seeded `.completed` can never contradict the snapshot that confirms
    /// it. The celebration and pour-back gates never fire on this seed: both require an
    /// observed ongoing-live board first (CelebrationGate, TerminalPourBackGate), which a
    /// welcome-into-completed never exposes.
    public func seedCompleted(at completedAt: String?) {
        guard sync == .connecting else { return }
        status = .completed
        self.completedAt = completedAt
    }

    /// Seed what an answer that came before the socket's says of the game's end. Ongoing and unsaid seed
    /// nothing: the store is born ongoing, and an end already seeded is final (INV-4).
    public func seed(_ ending: GameEnding) {
        switch ending {
        case .completed(let at): seedCompleted(at: at)
        case .abandoned(let at): seedAbandoned(at: at)
        case .ongoing, .unsaid: break
        }
    }

    /// Seed a known-abandoned status before the socket answers, the terminal twin of
    /// `seedCompleted` (the seeded-birth rule, DESIGN.md §4, §12): the tapped card carries
    /// the room's abandonment fact (`GET /games` `abandonedAt`, the Ended shelf's gathering
    /// key), so a host-ended room retires its key deck from the push's first frame instead of
    /// flashing the deck for the connect beat and dropping it when the welcome lands abandoned.
    /// Gated to `connecting` exactly like `seedCompleted`: a pre-handshake courtesy the welcome
    /// always overrides (applySnapshot sets status and abandonedAt from the board). Abandonment
    /// is terminal and immutable (INV-4), so a seeded `.abandoned` can never contradict the
    /// snapshot that confirms it, and the mutation freeze already keys on `status != .ongoing`.
    public func seedAbandoned(at abandonedAt: String?) {
        guard sync == .connecting else { return }
        status = .abandoned
        self.abandonedAt = abandonedAt
    }

    /// Liveness ping (PROTOCOL.md §5, §9). The adapter owns the 15 s timer
    /// (`ReconnectPolicy.heartbeatIntervalSeconds`); emitting through the store keeps
    /// one ordered outbound path. Meaningless before the first welcome, so gated like
    /// the other intents.
    public func heartbeat() {
        if sync == .connecting { return }
        emit(.heartbeat(HeartbeatMessage()))
    }

    /// Propose the room check (PROTOCOL.md §5, §10; D32): one `checkPuzzle` opens an
    /// attributed, timeboxed majority vote instead of checking immediately (the wire type
    /// stays `checkPuzzle`; the server freezes the electorate from live presence). Minted like
    /// every mutation intent, but no overlay entry — a proposal is not a cell write, so there
    /// is nothing to paint optimistically and nothing for §8's reconciliation to re-send.
    /// Gated like sendMutation: refused before the first welcome and after a terminal status
    /// (the server would answer GAME_NOT_ONGOING), and lost while reconnecting (`emit`). The
    /// grid-full gate is the UI's proposal step plus the server's own check; a `GRID_NOT_FULL`
    /// or `VOTE_PENDING` rejection is non-fatal and quiet (§11) — `lastRejection` records it, and
    /// the error path's overlay clear is a no-op because no entry carries this id.
    public func checkPuzzle(commandId: String? = nil) {
        if sync == .connecting { return }
        if status != .ongoing { return }
        let id = commandId ?? newCommandId()
        emit(.checkPuzzle(CheckPuzzleMessage(commandId: id)))
    }

    /// Cast one ballot on the open check vote (PROTOCOL.md §5, §10; D32). `voteSeq` names the
    /// open vote (its `checkVoteOpened` seq, held here as `checkVote.openedSeq`); `approve` is
    /// the ballot. No overlay entry — a ballot is not a cell write. Gated like the other
    /// intents. The four non-fatal rejections (`NO_VOTE_OPEN`, `NOT_ELECTOR`, `ALREADY_VOTED`,
    /// `GAME_NOT_ONGOING`) are handled quietly by the generic error path: they carry this
    /// command's id but no overlay entry, so the clear is a no-op and only `lastRejection`
    /// records them.
    public func castCheckVote(voteSeq: Int, approve: Bool, commandId: String? = nil) {
        if sync == .connecting { return }
        if status != .ongoing { return }
        let id = commandId ?? newCommandId()
        emit(.castCheckVote(CastCheckVoteMessage(commandId: id, voteSeq: voteSeq, approve: approve)))
    }

    /// The vote's remaining time, `expiresAt` − `now` clamped to `[0, CHECK_VOTE_TTL]` = 30 s
    /// (PROTOCOL.md §10, D32), or nil when no vote is open or `expiresAt` does not parse. The
    /// only clock the vote UI needs; the store holds no timer, so `now` arrives as data (the
    /// caller's display link). Clamped both ways: a server/client skew never shows a negative
    /// or an over-long ring, and an already-lapsed vote reads as 0.
    public func checkVoteRemaining(asOf now: Date) -> TimeInterval? {
        guard let vote = checkVote, let expires = Self.parseISO8601(vote.expiresAt) else {
            return nil
        }
        return min(Self.checkVoteTTLSeconds, max(0, expires.timeIntervalSince(now)))
    }

    /// The check-vote timebox, `CHECK_VOTE_TTL_MS` = 30,000 ms (PROTOCOL.md §10), the clamp
    /// ceiling for `checkVoteRemaining`. A store fact only: no client clock renders (owner
    /// ruling 2026-07-18; the timebox is felt as the lapse line).
    public static let checkVoteTTLSeconds: TimeInterval = 30

    /// Parse a wire ISO 8601 timestamp (server clock, §3), tolerating fractional seconds. The
    /// wire type is a string; parsing to `Date` is a consumer concern, done only here for the
    /// ring, never as a codec transform.
    private static func parseISO8601(_ text: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: text) { return date }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: text)
    }

    private func sendMutation(
        cell: Int, value: String?, pencil: Bool, hand: String?, commandId: String?
    ) {
        // Before the first welcome there is no authoritative board yet: refuse local
        // mutations so a keystroke cannot mint an overlay entry against an empty grid
        // (the web store's pre-welcome gate, mirrored). The first welcome flips sync
        // to live and unlocks input; a later drop goes reconnecting, where optimistic
        // mutations are still allowed and reconciled (PROTOCOL.md §8).
        if sync == .connecting { return }
        // Terminal states freeze mutation locally: refused here, never reaching the
        // wire (INV-4 governs the board; the server would answer GAME_NOT_ONGOING).
        if status != .ongoing { return }
        let id = commandId ?? newCommandId()
        let entry = PendingCommand(
            commandId: id, cell: cell, value: value, pencil: value != nil && pencil,
            hand: hand)
        overlay.append(entry)
        emitMutation(entry)
    }

    /// The wire frame for a pending entry: placeLetter (with `pencil` only for pencil,
    /// PROTOCOL.md §5) or clearCell. The first send and the §8 re-send share it, so a
    /// re-sent command keeps its pencil and its hand (D54).
    private func emitMutation(_ entry: PendingCommand) {
        if let value = entry.value {
            emit(
                .placeLetter(
                    PlaceLetterMessage(
                        commandId: entry.commandId, cell: entry.cell, value: value,
                        pencil: entry.pencil, hand: entry.hand)))
        } else {
            emit(.clearCell(ClearCellMessage(commandId: entry.commandId, cell: entry.cell)))
        }
    }

    // MARK: - Connection state machine (PROTOCOL.md §7; AD-6)

    /// The transport lost the socket: back off and reconnect (PROTOCOL.md §7). The
    /// overlay is preserved so the reconnect welcome can re-send it (§8). Frames still queued
    /// were for the socket that has gone, and go with it.
    public func connectionLost() {
        sync = .reconnecting
        outbox.removeAll()
    }

    /// The next reconnect delay (AD-6): the store decides, the adapter sleeps and
    /// dials. Full jitter over the 0/1/2/4/8/16/30 s walk (PROTOCOL.md §7).
    public func nextReconnectDelaySeconds() -> Double {
        backoff.nextDelaySeconds()
    }

    /// Report how long the last connection lived; 30 s or more resets the backoff
    /// walk (PROTOCOL.md §7). The duration arrives as data: the store holds no clock.
    public func connectionSurvived(seconds: Double) {
        backoff.connectionSurvived(seconds: seconds)
    }

    // MARK: - Inbound frames (decoded by CrossyProtocol before they reach here)

    public func receive(_ message: ServerMessage) {
        switch message {
        case .welcome(let welcome):
            selfUserId = welcome.selfIdentity.userId
            welcomeRole = welcome.selfIdentity.role
            applySnapshot(welcome.board)
            resendCursor(role: welcome.selfIdentity.role)
            welcomes += 1
        case .sync(let snapshot):
            applySnapshot(snapshot.board)
        case .cellSet(let event):
            applySequenced(event.seq) { applyCellSet(event) }
        case .gameCompleted(let event):
            applySequenced(event.seq) {
                status = .completed
                completedAt = event.at
                stats = event.stats
                finalCell = lastSetCell
            }
        case .gameAbandoned(let event):
            applySequenced(event.seq) {
                status = .abandoned
                abandonedAt = event.at
            }
        case .error(let error):
            if error.fatal {
                // The connection is about to close (1008). Clear nothing by
                // commandId: the overlay must survive for the post-reconnect re-send
                // (PROTOCOL.md §7, §8; the fatal-error vector pins exactly this).
                connectionLost()
                parting = .refused(error.code)
                return
            }
            // A non-fatal error for a pending command clears its overlay entry so the
            // cell's true value is never masked (the immortal-overlay case, INV-10),
            // and the rejection is surfaced for the UI (§8).
            lastRejection = error
            if let commandId = error.commandId {
                removeOverlayEntry(commandId)
            }
        case .playerConnected(let notice):
            departed.removeAll { $0 == notice.userId }
            let joined = Participant(
                userId: notice.userId,
                displayName: notice.displayName,
                avatarUrl: notice.avatarUrl,
                color: notice.color,
                role: notice.role,
                connected: true)
            if let index = participants.firstIndex(where: { $0.userId == notice.userId }) {
                participants[index] = joined
            } else {
                participants.append(joined)
            }
        case .playerDisconnected(let notice):
            if let index = participants.firstIndex(where: { $0.userId == notice.userId }) {
                let present = participants[index]
                participants[index] = Participant(
                    userId: present.userId,
                    displayName: present.displayName,
                    avatarUrl: present.avatarUrl,
                    color: present.color,
                    role: present.role,
                    connected: false)
                cursors[notice.userId] = nil
                departed.removeAll { $0 == notice.userId }
                departed.insert(notice.userId, at: 0)
            }
        case .cursor(let notice):
            cursors[notice.userId] = Cursor(
                userId: notice.userId, cell: notice.cell, direction: notice.direction)
        case .reaction(let notice):
            // Pure fan-out (PROTOCOL.md §9, D24): unlike a cursor, the store keeps no
            // current value for a reaction, so nothing a snapshot reconciles can ever
            // carry one. Hand the notice to the sticker layer and return.
            onReaction?(notice)
            return
        case .screenOptions(let notice):
            // The room's answer to any member's flip (PROTOCOL.md §9b), applied as it arrives.
            screenOptions = notice.options
        case .flare(let notice):
            // Pure fan-out (PROTOCOL.md §9): no snapshot carries a flare, so the store keeps
            // nothing to reconcile. Hand the notice to the room (design/solve/FLARE.md).
            onFlare?(notice)
            return
        case .asked(let notice):
            // Pure fan-out (PROTOCOL.md section 12h), as a flare is.
            onAsked?(notice)
            return
        case .playback, .screens:
            // The room's replay is not the store's (PROTOCOL.md §9a, §12b): CrossySession hands
            // these to the party's link before the store sees them. Ordered by rev, never seq.
            return
        case .puzzleChecked(let event):
            // Sequenced (PROTOCOL.md §6, §10; D27): applied under the §7 seq gate
            // exactly as cellSet. The event replaces any standing marks wholesale
            // and the count is permanent (§10); the beat is surfaced for the view's
            // haptic only when the event truly applied (never on a stale or gapped
            // frame, never on snapshot healing).
            applySequenced(event.seq) {
                checkedWrong = Set(event.wrongCells)
                checkCount = event.checkCount
                // The passing close already cleared the vote; clear again defensively so a
                // bare puzzleChecked in the server rollout window (no open vote, PROTOCOL.md
                // tolerance) applies marks with zero vote UI and never strands stale chrome.
                checkVote = nil
                onPuzzleChecked?(event)
            }
        case .checkVoteOpened(let event):
            // Sequenced (PROTOCOL.md §6, §10; D32): a proposal opened a vote. The electorate
            // is frozen and approvals open as `[by]` (the proposal is the proposer's approval);
            // a solo electorate resolves in the same command (a checkVoteClosed and
            // puzzleChecked follow). Surfaced for the view only when it truly applied.
            applySequenced(event.seq) {
                checkVote = CheckVoteState(
                    openedSeq: event.seq, by: event.by, electorate: event.electorate,
                    approvals: [event.by], rejections: [], needed: event.needed,
                    expiresAt: event.expiresAt)
                onCheckVoteOpened?(event)
            }
        case .checkVoteCast(let event):
            // Sequenced ballot (PROTOCOL.md §6, §10; D32): record it on the matching open vote,
            // keeping the userId arrays ascending (INV-1). A ballot naming a different vote (a
            // race the server would never emit) touches nothing.
            applySequenced(event.seq) {
                if var vote = checkVote, vote.openedSeq == event.voteSeq {
                    if event.approve {
                        vote.approvals = (vote.approvals + [event.by]).sorted()
                    } else {
                        vote.rejections = (vote.rejections + [event.by]).sorted()
                    }
                    checkVote = vote
                }
                onCheckVoteCast?(event)
            }
        case .checkVoteClosed(let event):
            // Sequenced close (PROTOCOL.md §6, §10; D32): clear the open vote whatever the
            // outcome. A `passed` close is followed by one puzzleChecked at the next seq (the
            // marks and count land there); a `failed` or `cancelled` close changes neither.
            applySequenced(event.seq) {
                let vote = checkVote
                checkVote = nil
                onCheckVoteClosed?(event, vote)
            }
        case .kicked(let notice):
            // Followed by close 1008; the transport surfaces the closure. Nothing to
            // reconcile in sequenced state (the notice carries no seq), so the store
            // hands the notice to the composition root's terminal flag and returns.
            parting = .removed
            onKicked?(notice)
            return
        }
    }

    /// The §7 ordering rules for sequenced events: apply iff seq is exactly
    /// lastApplied + 1; a gap sends requestSync and goes resyncing (events are
    /// ignored until the snapshot lands); a stale event is discarded.
    private func applySequenced(_ eventSeq: Int, _ apply: () -> Void) {
        if sync != .live { return }  // awaiting a snapshot; ignore events
        if eventSeq == seq + 1 {
            apply()
            seq = eventSeq
            return
        }
        if eventSeq > seq + 1 {
            sync = .resyncing
            emit(.requestSync(RequestSyncMessage()))
        }
        // eventSeq <= seq: stale, discard (PROTOCOL.md §7).
    }

    private func applyCellSet(_ event: CellSetMessage) {
        let renderedBefore = renderValue(event.cell)
        let pencilBefore = renderPencil(event.cell)
        // Mark clearing on VALUE CHANGE only (PROTOCOL.md §10, the reducer's rule,
        // mirrored from the web store): a different letter or a clear removes a
        // standing check mark; a same-value no-op keeps it, because the mark is
        // still true. Both sides of the comparison are server-normalized wire
        // values, so == is byte-wise (INV-1) exactly as the engine's.
        if event.value != cells[event.cell]?.v {
            checkedWrong.remove(event.cell)
        }
        // The board before this fill, for the milestone glance; built only when someone listens.
        let filledBefore =
            onLiveFill == nil ? nil : Set(cells.compactMap { $0.value.v == nil ? nil : $0.key })
        // The event sets the cell's pencil flag from the command: a pencil write sets it,
        // an ink write or a clear drops it (PROTOCOL.md §6; D33). A hand belongs to one
        // write in the same way (D54).
        cells[event.cell] = Cell(
            v: event.value, by: event.by, p: event.value != nil && event.pencil,
            h: event.value == nil ? nil : event.hand)
        if let filledBefore {
            onLiveFill?(event.cell, event.value != nil, filledBefore)
        }
        lastSetCell = event.cell
        lastLetterFullButWrong = event.fullButWrong
        // The first fill's cellSet carries firstFillAt, so the shared timer starts on
        // the delta instead of waiting for the next snapshot (PROTOCOL.md §6; D15).
        // Set-once: only the first fill's frame carries it, and a stale or redelivered
        // frame never reaches here (the §7 seq gate in applySequenced), so the origin
        // is set exactly once and never moves.
        if let origin = event.firstFillAt, firstFillAt == nil {
            firstFillAt = origin
        }
        // Your own echo clears its overlay entry (INV-10).
        removeOverlayEntry(event.commandId)
        // Conflict flash (PROTOCOL.md §8, D02): another user's event changed the value
        // you were rendering as non-null, or its pencil state (D33: a friend inking your
        // guess is seen, never silent). Comparing the rendered composite before and
        // after means an event masked by a still-pending overlay entry never flashes,
        // and an erase of your letter always does. A hand is not compared: what the square
        // says is the same (D54).
        let renderedAfter = renderValue(event.cell)
        let changed = renderedAfter != renderedBefore || renderPencil(event.cell) != pencilBefore
        if event.by != selfUserId, renderedBefore != nil, changed {
            onConflictFlash?(ConflictFlash(cell: event.cell, by: event.by))
        }
    }

    private func removeOverlayEntry(_ commandId: String) {
        if let index = overlay.firstIndex(where: { $0.commandId == commandId }) {
            overlay.remove(at: index)
        }
    }

    /// A welcome opens a fresh connection, possibly to a session that just restarted and forgot
    /// every cursor: put this person back where they are without waiting for them to move
    /// (PROTOCOL.md §9). A spectator has no cursor (§5), so its welcome forgets this one. A
    /// resync `sync` never calls this: the socket never dropped, so the session still has it.
    private func resendCursor(role: Role) {
        if role == .spectator { ownCursor = nil }
        guard let ownCursor else { return }
        emit(.moveCursor(ownCursor))
    }

    /// Snapshot reconciliation, identical for welcome, sync, and a crash-rollback
    /// snapshot (PROTOCOL.md §7, §8): replace all sequenced state (a lower seq is
    /// accepted and rolled back to, INV-5), then per still-pending command: confirmed
    /// by recentCommandIds drops; aged out drops without re-send; otherwise re-add
    /// and re-send (MUST, not MAY). Duplicates drop by commandId.
    private func applySnapshot(_ board: Board) {
        lastSetCell = nil
        finalCell = nil
        lastLetterFullButWrong = nil
        seq = board.seq
        status = board.status
        firstFillAt = board.firstFillAt
        completedAt = board.completedAt
        abandonedAt = board.abandonedAt
        stats = board.stats
        // The marks and count ride every snapshot (PROTOCOL.md §4), so reconnect
        // and resync heal the check state with no delta replay.
        checkedWrong = Set(board.checkedWrongCells)
        checkCount = board.checkCount
        // The open vote rides every snapshot too (PROTOCOL.md §4, §10; D32): a reconnect
        // mid-vote reconstructs the whole vote wholesale (electorate, tallies, needed,
        // expiresAt), null when none is open. No beat callback fires: this is history healing,
        // not a live transition (the onCheckVote* callbacks are for the §7 gate only).
        checkVote = board.checkVote.map(CheckVoteState.init)
        // Additive (PROTOCOL.md §14): an older server omits them, read as both off.
        screenOptions = board.screenOptions
        participants = board.participants
        cursors = Dictionary(
            board.cursors.map { ($0.userId, $0) },
            uniquingKeysWith: { _, last in last })
        cells = [:]
        for (index, cell) in board.cells.enumerated() where cell.v != nil || cell.by != nil {
            cells[index] = cell
        }

        // Live before the re-sends, which are the first a new socket carries.
        sync = .live
        let recent = Set(board.recentCommandIds)
        let pending = overlay
        overlay = []
        var seen: Set<String> = []
        for entry in pending {
            if seen.contains(entry.commandId) { continue }
            seen.insert(entry.commandId)
            if recent.contains(entry.commandId) { continue }  // confirmed inside the gap
            if entry.agedOut { continue }  // past the window K: drop, never re-send
            let resent = PendingCommand(
                commandId: entry.commandId, cell: entry.cell, value: entry.value,
                pencil: entry.pencil, hand: entry.hand)
            overlay.append(resent)
            emitMutation(resent)
        }
    }

    // MARK: - The mailbox (AD-1) and the outbound pump

    /// The client-side mailbox: the ONE consumption loop over the transport's inbound
    /// stream (ARCHITECTURE.md §3). Every inbound frame is applied here on the main
    /// actor, and local intents are MainActor calls, so event application and intents
    /// interleave in one total order. A single pump child forwards emitted frames to
    /// the transport in FIFO order. Returns when the inbound stream finishes (the
    /// socket closed), after marking the store `reconnecting`; the session adapter
    /// then consults `nextReconnectDelaySeconds()`, sleeps, and dials (AD-6).
    public func run(_ transport: any Transport) async {
        parting = nil
        let (wakeups, wake) = AsyncStream<Void>.makeStream()
        outboxWake = wake
        defer { outboxWake = nil }
        await withTaskGroup(of: Void.self) { group in
            group.addTask { await self.pumpOutbox(to: transport, wakeups: wakeups) }
            for await message in transport.inbound {
                receive(message)
            }
            // The inbound stream finishing IS the transport drop (see Ports.swift).
            connectionLost()
            wake.finish()
        }
    }

    /// The one sender: FIFO order holds because only this task drains.
    private func pumpOutbox(to transport: any Transport, wakeups: AsyncStream<Void>) async {
        await drainOutbox(to: transport)
        for await _ in wakeups {
            await drainOutbox(to: transport)
        }
    }

    private func drainOutbox(to transport: any Transport) async {
        while !outbox.isEmpty {
            let frame = outbox.removeFirst()
            await transport.send(frame)
        }
    }

    /// The one way out. Nothing is queued for a socket that has not been welcomed (PROTOCOL.md
    /// §8): a mutation waits in the overlay for the welcome to send it, oldest first, so a write
    /// made while reconnecting never reaches the server ahead of an older one to its square.
    /// Anything else is lost, but for where the cursor is (`resendCursor`).
    private func emit(_ frame: ClientMessage) {
        if sync == .reconnecting { return }
        outbox.append(frame)
        outboxWake?.yield()
    }
}

extension String {
    /// ASCII-only A-Z to a-z over UTF-8 bytes, for UUID canonical form (INV-1: no
    /// locale-aware casing anywhere, even where the input is known-ASCII).
    fileprivate func asciiLowercasedUUID() -> String {
        String(
            decoding: utf8.map { $0 >= 0x41 && $0 <= 0x5A ? $0 + 0x20 : $0 },
            as: UTF8.self)
    }
}
