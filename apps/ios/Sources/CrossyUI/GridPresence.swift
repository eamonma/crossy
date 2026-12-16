// Teammate presence for the board, assembled from plain inputs (the view maps the
// store's cursors and participants here). Placement is the Wave 2.1d module
// contract (GridModule); this file owns who appears and in what color: the server's
// wire color string is authoritative for roster slotting, spectator cursors are
// never rendered (root DESIGN.md §15), and your own cursor is the selection, not a
// presence mark.

import CrossyDesign

/// One teammate cursor rendered in a cell: the direction arrow, the avatar puck,
/// and any conflict flash all borrow this color.
public struct PresenceMark: Equatable, Sendable {
    public let userId: String
    /// The puck's fallback: ASCII-uppercased from the display name's first character
    /// (INV-1: no locale-aware casing). It is the render whenever there is no photo.
    public let initial: String
    /// The roster color already resolved for the render ground.
    public let color: RGBColor
    public let isAcross: Bool
    /// The participant's opaque avatar url (PROTOCOL.md §4), nil when they have none or
    /// no roster entry has arrived. The puck used to be the initial alone, on the reading
    /// that a photo at the r5 puck is mud. The photo shows now because it is the fastest
    /// way to tell friends apart, and it no longer sits at r5: a puck carrying one grows
    /// into the badge's footprint inside a ring of the teammate's color
    /// (GridModule.photoRadius), so the face has room and the color still reads. A nil,
    /// loading or failed url draws the initial, the floor.
    public let avatarUrl: String?

    public init(
        userId: String, initial: String, color: RGBColor, isAcross: Bool,
        avatarUrl: String? = nil
    ) {
        self.userId = userId
        self.initial = initial
        self.color = color
        self.isAcross = isAcross
        self.avatarUrl = avatarUrl
    }
}

public enum GridPresence {
    /// A live cursor, plain data (mirrors the store's `Cursor`).
    public struct CursorInput: Sendable, Equatable {
        public let userId: String
        public let cell: Int
        public let isAcross: Bool

        public init(userId: String, cell: Int, isAcross: Bool) {
            self.userId = userId
            self.cell = cell
            self.isAcross = isAcross
        }
    }

    /// A participant view, plain data (mirrors the store's `Participant`).
    public struct ParticipantInput: Sendable, Equatable {
        public let userId: String
        public let displayName: String
        /// The wire color string, `#RRGGBB` (PROTOCOL.md §4); authoritative for
        /// roster slotting.
        public let color: String
        public let isSpectator: Bool
        /// The opaque avatar url (PROTOCOL.md §4), nil for none.
        public let avatarUrl: String?

        public init(
            userId: String, displayName: String, color: String, isSpectator: Bool,
            avatarUrl: String? = nil
        ) {
            self.userId = userId
            self.displayName = displayName
            self.color = color
            self.isSpectator = isSpectator
            self.avatarUrl = avatarUrl
        }
    }

    /// The roster identity for one participant: slot from the authoritative wire
    /// string; an unparseable wire color falls back to the local hash of the user id
    /// (deterministic, so a malformed wire still renders one stable color per user).
    public static func rosterColor(wireColor: String, userId: String) -> IdentityColor {
        IdentityRoster.color(forWireColor: wireColor) ?? IdentityRoster.color(for: userId)
    }

    /// Presence marks by cell. Excluded: the local player (your cursor renders as
    /// the selection, root DESIGN.md §10 draws teammate cursors only) and spectators
    /// (root DESIGN.md §15: spectator cursors are neither rendered nor broadcast by
    /// default; the store applies whatever arrives, so the renderer filters). A
    /// cursor with no participant entry still renders, colored by user-id fallback:
    /// presence is best-effort and a late roster must not blank a live cursor.
    /// Marks within a cell are ordered by userId so stacking is deterministic.
    public static func marks(
        cursors: [CursorInput],
        participants: [ParticipantInput],
        selfUserId: String?,
        ground: GridGround
    ) -> [Int: [PresenceMark]] {
        let roster = Dictionary(
            participants.map { ($0.userId, $0) },
            uniquingKeysWith: { first, _ in first })
        var marks: [Int: [PresenceMark]] = [:]
        for cursor in cursors.sorted(by: { $0.userId < $1.userId }) {
            if cursor.userId == selfUserId { continue }
            let participant = roster[cursor.userId]
            if participant?.isSpectator == true { continue }
            let identity = rosterColor(
                wireColor: participant?.color ?? "", userId: cursor.userId)
            let mark = PresenceMark(
                userId: cursor.userId,
                initial: initial(of: participant?.displayName ?? ""),
                color: ground.rosterColor(identity),
                isAcross: cursor.isAcross,
                avatarUrl: participant?.avatarUrl)
            marks[cursor.cell, default: []].append(mark)
        }
        return marks
    }

    /// The photo a cell's puck paints, or nil for the colored initial. Only a lone
    /// teammate gets one (several stay a count badge), and only once their url has
    /// resolved: a nil url, one still loading, and one that failed are all absent from
    /// `resolved`, so they draw the initial (PROTOCOL.md §4). Generic over the image type
    /// so the rule is testable without SwiftUI.
    public static func photo<Photo>(
        for marks: [PresenceMark], in resolved: [String: Photo]
    ) -> Photo? {
        guard marks.count == 1, let url = marks.first?.avatarUrl else { return nil }
        return resolved[url]
    }

    /// The avatar's fallback initial: the display name's first character,
    /// ASCII-uppercased bytewise (INV-1; a non-ASCII initial passes through
    /// verbatim), empty when the name is empty.
    static func initial(of displayName: String) -> String {
        guard let first = displayName.first else { return "" }
        return String(
            decoding: String(first).utf8.map { $0 >= 0x61 && $0 <= 0x7A ? $0 - 0x20 : $0 },
            as: UTF8.self)
    }
}
