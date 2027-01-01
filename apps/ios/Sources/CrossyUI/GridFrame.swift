// One draw pass worth of render state, projected to plain data. INV-10: the values
// here are the store's rendered composite (sequenced state painted with the overlay,
// GameStore.renderValue) and nothing else; the renderer computes no gameplay. Built
// in the view body on purpose: @Observable tracking registers only during body
// evaluation, and a Canvas renderer closure runs outside it, so reads must be
// snapshotted here for the view to invalidate at all.

import CrossyDesign

public struct GridFrame: Equatable, Sendable {
    public let puzzle: GridPuzzle
    /// The user-visible value per cell (INV-10 composite); absent means empty. A square
    /// with a rebus entry open shows the entry instead (`composing`).
    public private(set) var values: [Int: String]
    /// The cells whose letter renders pencil (D33): graphite, one weight lighter. The
    /// store's pencil composite, emptied on a completed board so a solved grid looks
    /// solved. Empty by default, so a frame built without pencil facts draws all ink.
    public private(set) var pencil: Set<Int>
    /// The cells whose letter is drawn in the hand it was written in (D54), from the store's composite as the letters
    /// are. A letter with no hand here is printed.
    public private(set) var hands: [Int: BoardHand]
    /// The square a rebus entry is composing for, which wears a ring (design/solve/REBUS.md
    /// R7). Nil with no entry open.
    public private(set) var composing: Int?
    /// Pencil mode is on (D33): the current cell gains a graphite underline, so the next
    /// letter's style shows where the eyes already are.
    public let pencilOn: Bool
    /// Teammate presence marks by cell (GridPresence rules).
    public let presence: [Int: [PresenceMark]]
    public let selection: GridSelection?
    /// The word running through the selection on its axis, highlighted in the local
    /// player's color.
    public let activeWord: Set<Int>
    /// The cells of every clue the current clue cross-references (ClueBook
    /// .referencedCells), faintly tinted relative to the selection. Empty by default,
    /// so a frame built without cross-reference facts tints nothing.
    public let crossReference: Set<Int>
    /// The standing room-check marks to paint (PROTOCOL.md §10, D27), already put
    /// through the overlay-suppression rule (`visibleCheckMarks`). Empty by default,
    /// so a frame built without check facts marks nothing.
    public let checkedWrong: Set<Int>
    /// The tint for the local cursor and active word: the local player's roster
    /// color, or ink when ID-1 mutes color in motion (the cursor is color in motion,
    /// apps/ios/DESIGN.md §9; the presence pucks stay colored, they are the
    /// at-rest marker ID-1 keeps).
    public let cursorTint: RGBColor
    /// The stroke for your cursor's rim and your word's outline in the outlined mark
    /// style: the cursor tint, deepened only where it would fall under the rim floor
    /// (GridGround.rim). The tint style draws no rims and never reads it.
    public let cursorRim: RGBColor
    /// Each friend's word and cursor, for the outlined mark style's rims in their color
    /// (BoardMarkStyle.rims; the tint style reads none of it). The wire's cursor carries a
    /// direction (PROTOCOL.md §8), so the word is the run through their square on their
    /// axis. The same people as `presence`, in the same order: never you, never a
    /// spectator.
    public let teammateWords: [TeammateWord]

    /// One friend's word and the square their cursor is on.
    public struct TeammateWord: Equatable, Sendable {
        public let userId: String
        public let cursor: Int
        public let cells: Set<Int>
        /// Their roster color on this ground.
        public let color: RGBColor
        /// The stroke their rims draw in (GridGround.rim of `color`).
        public let rim: RGBColor
    }

    public init(
        puzzle: GridPuzzle,
        values: [Int: String],
        selection: GridSelection?,
        cursors: [GridPresence.CursorInput],
        participants: [GridPresence.ParticipantInput],
        selfUserId: String?,
        ground: GridGround,
        crossReference: Set<Int> = [],
        checkedWrong: Set<Int> = [],
        pencil: Set<Int> = [],
        hands: [Int: BoardHand] = [:],
        pencilOn: Bool = false,
        colorInMotionEnabled: Bool = AttributionSwitches.colorInMotionEnabled
    ) {
        self.puzzle = puzzle
        self.values = values
        self.pencil = pencil
        self.hands = hands
        self.pencilOn = pencilOn
        self.selection = selection
        self.crossReference = crossReference
        self.checkedWrong = checkedWrong
        let presence = GridPresence.marks(
            cursors: cursors,
            participants: participants,
            selfUserId: selfUserId,
            ground: ground)
        self.presence = presence
        self.activeWord =
            selection.map { puzzle.wordCells(through: $0.cell, isAcross: $0.isAcross) } ?? []
        let cursorTint = colorInMotionEnabled
            ? ground.rosterColor(
                Self.selfIdentity(participants: participants, selfUserId: selfUserId))
            : ground.tokens.ink
        self.cursorTint = cursorTint
        self.cursorRim = ground.rim(cursorTint)
        self.teammateWords = presence.keys.sorted().flatMap { cell in
            (presence[cell] ?? []).map { mark in
                TeammateWord(
                    userId: mark.userId, cursor: cell,
                    cells: puzzle.wordCells(through: cell, isAcross: mark.isAcross),
                    color: mark.color, rim: ground.rim(mark.color))
            }
        }
    }

    /// This frame with a rebus entry open (design/solve/REBUS.md R7): its square previews the
    /// entry's letters exactly as they will rest, in the mode they will be written in, and an
    /// emptied entry shows an empty square. Local only: nothing of it reaches the store.
    public func composing(_ entry: RebusEntry, pencil isPencil: Bool) -> GridFrame {
        var frame = self
        frame.composing = entry.cell
        frame.values[entry.cell] = entry.letters.isEmpty ? nil : entry.letters
        frame.hands[entry.cell] = nil
        if isPencil {
            frame.pencil.insert(entry.cell)
        } else {
            frame.pencil.remove(entry.cell)
        }
        return frame
    }

    /// This frame with these squares' letters out of sight, under what a pen is writing there (Pen/). The squares are as
    /// they were.
    func covering(_ cells: Set<Int>) -> GridFrame {
        guard !cells.isEmpty else { return self }
        var frame = self
        for cell in cells { (frame.values[cell], frame.hands[cell]) = (nil, nil) }
        return frame
    }

    /// The background level for one cell, per the pinned precedence (CellFill).
    public func fill(_ cell: Int) -> CellFill {
        CellFill.resolve(
            isBlock: puzzle.blocks.contains(cell),
            isCurrent: cell == selection?.cell,
            isChecked: checkedWrong.contains(cell),
            isCrossReferenced: crossReference.contains(cell),
            inActiveWord: activeWord.contains(cell),
            hasTeammate: presence[cell] != nil)
    }

    /// The overlay-suppression rule, quoted (PROTOCOL.md §10; design R6): a cell
    /// with a pending optimistic overlay entry renders the overlay, not the mark.
    /// Suppression is display only — the store's marks stand untouched, so the mark
    /// repaints if the entry is rejected and the sequenced value still stands.
    public static func visibleCheckMarks(
        _ marks: Set<Int>, overlayCells: Set<Int>
    ) -> Set<Int> {
        marks.subtracting(overlayCells)
    }

    /// The local player's roster identity: wire color when the roster carries us
    /// (authoritative), hash-of-user-id when it does not yet, and violet before the
    /// welcome names us at all (the mock default of apps/ios/DESIGN.md §3, at most a
    /// frame's worth of life).
    static func selfIdentity(
        participants: [GridPresence.ParticipantInput], selfUserId: String?
    ) -> IdentityColor {
        guard let selfUserId else { return IdentityRoster.violet }
        if let own = participants.first(where: { $0.userId == selfUserId }) {
            return GridPresence.rosterColor(wireColor: own.color, userId: selfUserId)
        }
        return IdentityRoster.color(for: selfUserId)
    }
}
