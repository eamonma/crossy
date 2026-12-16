import CrossyCopy
import CrossyDesign
import SwiftUI

/// One member as the room layer reads it, plain data (the RosterMember pattern:
/// CrossyUI names its own types, protocol twins stay in their ring, AD-2). The
/// composition root maps a `GET /games` row's member stack here, so the room-open
/// chrome and the card stack can be born true at tap time (PROTOCOL.md §12)
/// without a second fetch.
public struct RoomCardMember: Equatable, Sendable {
    public let userId: String
    /// The resolved display name, never empty on a current server (a nameless mirror
    /// reads "former participant" server-side, the same fallback the live roster shows).
    public let name: String
    /// The opaque server-resolved avatar URL, nil when the server has none (PROTOCOL.md
    /// §4 fallback rule: the colored initial is always the floor). No default, the
    /// RosterMember lesson: a construction site must decide the avatar explicitly.
    public let avatarUrl: String?
    public let isHost: Bool
    /// True for a spectator seat, so the standing solvers-only filters apply from the
    /// seat alone (a guest seats spectator; there is no guest flag on the wire, §12).
    public let isSpectator: Bool

    public init(userId: String, name: String, avatarUrl: String?, isHost: Bool, isSpectator: Bool)
    {
        self.userId = userId
        self.name = name
        self.avatarUrl = avatarUrl
        self.isHost = isHost
        self.isSpectator = isSpectator
    }
}

/// A room as the card renders it, plain data (the RosterMember pattern: CrossyUI
/// names its own types, protocol twins stay in their ring, AD-2). The composition
/// root maps `GET /games` rows here.
public struct RoomCardModel: Identifiable, Equatable, Sendable {
    public let gameId: String
    /// Optional display label, shown back verbatim (never normalized, §12).
    public let name: String?
    /// Display metadata, null when the document carried none.
    public let puzzleTitle: String?
    public let rows: Int
    public let cols: Int
    /// The puzzle's black-square silhouette, pattern only (PROTOCOL.md §12): rows of
    /// `#`/`.`, painted as the card's face by `PuzzleSilhouetteView`. Empty from an older
    /// server that predates the field (§14) or a fixture that carries none, which falls
    /// back to the bare geometry lattice. INV-6-safe (no letters, numbers, or solution).
    public let mask: [String]
    public let memberCount: Int
    public let createdBy: String
    public let createdAt: String
    public let completedAt: String?
    public let abandonedAt: String?
    public let lastActivityAt: String?
    public let members: [RoomCardMember]
    public let inviteCode: String?

    public var id: String { gameId }

    /// True when the room has a completion time: the fact the trailing "Solved" shelf
    /// gathers on (§12). Null (ongoing, or an abandoned room) reads as not solved.
    public var isSolved: Bool { completedAt != nil }

    /// True when a host ended the room: the fact the "N ended rooms" disclosure gathers on (§12);
    /// ended rooms are never a shelf of their own beside the solved ones.
    /// Mutually exclusive with `isSolved` (a terminal room is one or the other, never both).
    public var isAbandoned: Bool { abandonedAt != nil }

    public var isTerminal: Bool { isSolved || isAbandoned }

    public init(
        gameId: String, name: String?, puzzleTitle: String?,
        rows: Int, cols: Int,
        // No default, the members/inviteCode lesson: a construction site must decide the
        // silhouette explicitly rather than silently ship a room that renders no face.
        mask: [String],
        memberCount: Int, createdBy: String,
        createdAt: String, completedAt: String?, abandonedAt: String?, lastActivityAt: String?,
        // No default: a construction site must decide the stack explicitly (the
        // RosterMember avatar lesson; a silent [] shipped the island without avatars).
        members: [RoomCardMember],
        // No default either, for the same reason: the seeded-birth share pill is born
        // from this code, so a construction site must decide it explicitly rather than
        // silently ship a room that cannot share pre-REST.
        inviteCode: String?
    ) {
        self.gameId = gameId
        self.name = name
        self.puzzleTitle = puzzleTitle
        self.rows = rows
        self.cols = cols
        self.mask = mask
        self.memberCount = memberCount
        self.createdBy = createdBy
        self.createdAt = createdAt
        self.completedAt = completedAt
        self.abandonedAt = abandonedAt
        self.lastActivityAt = lastActivityAt
        self.members = members
        self.inviteCode = inviteCode
    }

    /// The headline: the game's own name when it has one, else the puzzle title,
    /// else the honest geometry.
    public var headline: String {
        if let name, !name.isEmpty { return name }
        if let puzzleTitle, !puzzleTitle.isEmpty { return puzzleTitle }
        return Copy.common.untitledRoom(cols: cols, rows: rows)
    }

    /// The subline under a named game: the puzzle title, absent when it would
    /// repeat the headline.
    public var subline: String? {
        guard let name, !name.isEmpty else { return nil }
        guard let puzzleTitle, !puzzleTitle.isEmpty, puzzleTitle != name else { return nil }
        return puzzleTitle
    }

    /// Order rooms by when they were last touched, most recent first, matching the server's
    /// within-page order (PROTOCOL.md §12). The sort key is `lastActivityAt ?? createdAt`
    /// (COALESCE): creating a room is its first activity, so a freshly created unplayed room
    /// sorts by its `createdAt`, right where a room played at that instant would sit, not below
    /// every played room. Ties on the coalesced key fall back to `createdAt`, then `gameId`, so
    /// the order is total and stable. The server already sends the page in this order; sorting
    /// again keeps the list correct across merged pages and never fights the server since the
    /// rule is identical. Timestamps are ISO 8601 UTC with the same server format, so a
    /// lexicographic compare is chronological (no date parsing in the view layer). Pure and
    /// non-mutating.
    public static func orderedByActivity(_ rooms: [RoomCardModel]) -> [RoomCardModel] {
        rooms.sorted { a, b in
            // COALESCE(lastActivityAt, createdAt): a never-played room keys on its creation time.
            let keyA = a.lastActivityAt ?? a.createdAt
            let keyB = b.lastActivityAt ?? b.createdAt
            if keyA != keyB { return keyA > keyB }  // more recently touched first
            if a.createdAt != b.createdAt { return a.createdAt > b.createdAt }
            return a.gameId > b.gameId
        }
    }

    /// Preserve page order within each lifecycle group. HomeShelves then ranks
    /// completed games by completion time for the recent rail and archive.
    public static func shelved(
        _ rooms: [RoomCardModel]
    ) -> (live: [RoomCardModel], solved: [RoomCardModel], ended: [RoomCardModel]) {
        var live: [RoomCardModel] = []
        var solved: [RoomCardModel] = []
        var ended: [RoomCardModel] = []
        for room in rooms {
            if room.isSolved {
                solved.append(room)
            } else if room.isAbandoned {
                ended.append(room)
            } else {
                live.append(room)
            }
        }
        return (live, solved, ended)
    }
}

/// Show at most four initials and count the rest in a +N label.
public enum RoomCardDots {
    public static let cap = 4

    public static func counts(memberCount: Int, cap: Int = cap) -> (dots: Int, overflow: Int) {
        let members = max(memberCount, 0)
        if members <= cap { return (members, 0) }
        return (cap, members - cap)
    }
}

/// The card itself. Tap handling belongs to the list. One body draws both states: loaded, or
/// loading (`RoomCard.loading`), where each slot holds a blank-paper block in the frame the
/// loaded card uses (docs/design/loading.md, rule 2), so the two cannot drift.
public struct RoomCard: View {
    /// nil while the list's first load is out.
    private let model: RoomCardModel?
    /// Which row a blank card holds the place of: a live room, or a solved or ended one.
    private let blankIsTerminal: Bool
    private let ground: GridGround

    public init(model: RoomCardModel, ground: GridGround) {
        self.init(model: Optional(model), blankIsTerminal: model.isTerminal, ground: ground)
    }

    private init(model: RoomCardModel?, blankIsTerminal: Bool, ground: GridGround) {
        self.model = model
        self.blankIsTerminal = blankIsTerminal
        self.ground = ground
    }

    /// The card before its room arrives, with the lines of the row it stands in for: a live
    /// room's face, headline and people by default, or with `terminal` a solved or ended
    /// room's small face, headline and people on one line.
    public static func loading(ground: GridGround, terminal: Bool = false) -> RoomCard {
        RoomCard(model: nil, blankIsTerminal: terminal, ground: ground)
    }

    private var isTerminal: Bool { model?.isTerminal ?? blankIsTerminal }

    public var body: some View {
        HStack(spacing: 10) {
            Group {
                if let model {
                    PuzzleSilhouetteView(
                        rows: model.rows, cols: model.cols, mask: model.mask, ground: ground)
                } else {
                    BlankBlock(Rectangle(), ground: ground)
                }
            }
            .frame(width: isTerminal ? 28 : 42, height: isTerminal ? 28 : 42)
            if isTerminal {
                if let model {
                    Text(verbatim: model.headline)
                        .font(CardLineStyle.finishedRowHeadline.font).lineLimit(1)
                    Spacer(minLength: 0)
                    Crew(model: model, ground: ground)
                    RoomAge(model: model)
                } else {
                    BlankLine(.finishedRowHeadline, width: 0.62, ground: ground)
                    BlankBlock(Circle(), ground: ground).frame(width: 22, height: 22)
                }
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    if let model {
                        Text(verbatim: model.headline)
                            .font(CardLineStyle.rowHeadline.font).lineLimit(1)
                        LiveFooter(model: model, ground: ground)
                    } else {
                        BlankLine(.rowHeadline, width: 0.62, ground: ground)
                        BlankBlock(Circle(), ground: ground).frame(width: 22, height: 22)
                    }
                }
            }
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity, minHeight: isTerminal ? 44 : 66, alignment: .leading)
        .background(CardPaper(cornerRadius: 12, ground: ground))
    }
}

/// The live wall leads with one row when a replay rail follows, otherwise up to two.
public struct FeaturedRoomCard: View {
    /// nil while the list's first load is out.
    private let model: RoomCardModel?
    private let ground: GridGround

    public init(model: RoomCardModel, ground: GridGround) {
        self.init(model: Optional(model), ground: ground)
    }

    private init(model: RoomCardModel?, ground: GridGround) {
        self.model = model
        self.ground = ground
    }

    /// The card before its room arrives: a blank face at the silhouette's square, the
    /// headline's line and the people.
    public static func loading(ground: GridGround) -> FeaturedRoomCard {
        FeaturedRoomCard(model: nil, ground: ground)
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Group {
                if let model {
                    PuzzleSilhouetteView(
                        rows: model.rows, cols: model.cols, mask: model.mask, ground: ground)
                } else {
                    BlankBlock(Rectangle(), ground: ground)
                }
            }
            // A square face fits the common 15x15 exactly and centers an oblong grid
            // (the silhouette's layout keeps true aspect, so a 21x21 or a mini stays
            // honest inside the square). It fills the card's width, the featured card's
            // whole point: the puzzle read large.
            .aspectRatio(1, contentMode: .fit)
            .frame(maxWidth: .infinity)

            VStack(alignment: .leading, spacing: 6) {
                if let model {
                    Text(verbatim: model.headline)
                        .font(CardLineStyle.headline.font)
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                        .lineLimit(1)
                } else {
                    BlankLine(.headline, width: 0.7, ground: ground)
                }
                if let model {
                    LiveFooter(model: model, ground: ground)
                } else {
                    BlankBlock(Circle(), ground: ground).frame(width: 22, height: 22)
                }
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(CardPaper(cornerRadius: 18, ground: ground))
    }
}

/// A card's paper: the cell fill and the grid-line hairline at continuous corners, the one
/// drawing every lobby card stands on, loaded or loading.
struct CardPaper: View {
    let cornerRadius: CGFloat
    let ground: GridGround

    var body: some View {
        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
            .fill(Color(rgb: ground.tokens.cell))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(Color(rgb: ground.tokens.gridLine), lineWidth: 1))
    }
}

private struct Crew: View {
    let model: RoomCardModel
    let ground: GridGround

    var body: some View {
        let counts = RoomCardDots.counts(memberCount: model.members.count)
        HStack(spacing: -4) {
            ForEach(model.members.prefix(counts.dots), id: \.userId) { person in
                let member = RosterMember(
                    userId: person.userId, displayName: person.name, wireColor: "",
                    avatarUrl: nil, isHost: person.isHost, isSpectator: person.isSpectator,
                    connected: true)
                RosterPuckBody(member: member, ground: ground, diameter: 22, avatar: nil)
            }
            if counts.overflow > 0 {
                Text(verbatim: Copy.rooms.card.moreMembers(count: counts.overflow))
                    .font(.caption2).padding(.leading, 7)
            }
        }
        .fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: model.members.map(\.name).joined(separator: ", ")))
    }
}

private struct RoomAge: View {
    let model: RoomCardModel
    var recent = false

    var body: some View {
        let stamp = model.completedAt ?? model.abandonedAt ?? model.lastActivityAt ?? model.createdAt
        if let date = RoomCardModel.instant(stamp) {
            TimelineView(.periodic(from: .now, by: 60)) { context in
                let age = compactAge(context.date.timeIntervalSince(date))
                let time = age == Copy.rooms.sidebar.age.now ? age : Copy.rooms.card.ago(time: age)
                Text(verbatim: recent ? Copy.rooms.card.finished(time: time) : age)
                    .font(recent ? .caption : .caption2.monospaced())
                    .foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
            }
        }
    }

    private func compactAge(_ seconds: TimeInterval) -> String {
        let minutes = Int(seconds / 60)
        if minutes < 1 { return Copy.rooms.sidebar.age.now }
        if minutes < 60 { return Copy.rooms.sidebar.age.minutes(minutes: minutes) }
        if minutes < 1440 { return Copy.rooms.sidebar.age.hours(hours: minutes / 60) }
        return Copy.rooms.sidebar.age.days(days: minutes / 1440)
    }
}

private struct LiveFooter: View {
    let model: RoomCardModel
    let ground: GridGround

    var body: some View {
        HStack(spacing: 4) {
            Crew(model: model, ground: ground)
            Spacer(minLength: 0)
            // Copy invite stands over this corner (RoomsScreen) where the card offers it.
            if model.inviteLink == nil { RoomAge(model: model) }
        }
        .frame(minHeight: 22)
    }
}

/// A room solved in the last seven days, on warm paper: tap it to open the room at rest on its
/// finished board, or Watch replay to open it with the replay playing from the top. Two sibling
/// buttons, so neither sits inside the other.
struct RecentRoomCard: View {
    let model: RoomCardModel
    let ground: GridGround
    let onOpen: () -> Void
    let onReplay: () -> Void

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            Button(action: onOpen) {
                face
                    .padding([.horizontal, .top], 12)
                    .padding(.bottom, 9)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Divider().padding(.horizontal, 12)
            Button(action: onReplay) {
                Label(Copy.rooms.card.replay, systemImage: "play.fill")
            }
            .buttonStyle(CardActionStyle(ground: ground))
            .padding(.horizontal, 12)
            .padding(.bottom, 2)
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
        .frame(width: 274, alignment: .leading)
        .background(shape.fill(Color(rgb: RGBColor(ground.base == .studio ? 0xFAF8F0 : 0x1A1915))))
        .overlay(shape.strokeBorder(Color(rgb: RGBColor(0xB49252)).opacity(0.42)))
        .contentShape(shape)
    }

    private var face: some View {
        HStack(spacing: 11) {
            VStack(spacing: 2) {
                PuzzleSilhouetteView(rows: model.rows, cols: model.cols, mask: model.mask, ground: ground)
                    .frame(width: 58, height: 58)
                HStack(spacing: 0) {
                    ForEach(model.members, id: \.userId) { person in
                        Color(rgb: ground.rosterColor(IdentityRoster.color(for: person.userId)))
                    }
                }
                .frame(width: 58, height: 3)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: model.headline).font(.subheadline.bold()).lineLimit(1)
                RoomAge(model: model, recent: true)
                Crew(model: model, ground: ground)
            }
        }
    }
}

/// A card's own action (Copy invite, Watch replay): a small capsule washed in the ground's ink on
/// the card's paper, achromatic as every interactive state is (apps/ios/DESIGN.md section 3). It
/// dims while pressed, as a system bordered button does, and its touch stands 44 pt tall whatever
/// the capsule's size.
struct CardActionStyle: ButtonStyle {
    let ground: GridGround

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .labelStyle(.titleAndIcon)
            .font(.caption.weight(.semibold))
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(Color(rgb: ground.tokens.ink).opacity(0.08), in: Capsule())
            .opacity(configuration.isPressed ? 0.45 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
            .frame(minHeight: 44)
            .contentShape(Rectangle())
    }
}

#Preview("Room cards, loading beside loaded") {
    let room = RoomCardModel(
        gameId: "preview", name: nil, puzzleTitle: "Themeless Saturday", rows: 5, cols: 5,
        mask: ["#....", ".....", "..#..", ".....", "....#"], memberCount: 3,
        createdBy: "u1", createdAt: "2026-07-01T00:00:00.000Z", completedAt: nil,
        abandonedAt: nil, lastActivityAt: nil, members: [], inviteCode: nil)
    return ScrollView {
        VStack(spacing: 0) {
            ForEach(GridGround.allCases, id: \.self) { ground in
                VStack(spacing: 12) {
                    HStack(alignment: .top, spacing: 12) {
                        FeaturedRoomCard.loading(ground: ground)
                        FeaturedRoomCard(model: room, ground: ground)
                    }
                    RoomCard.loading(ground: ground)
                    RoomCard(model: room, ground: ground)
                    RoomCard.loading(ground: ground, terminal: true)
                }
                .padding(16)
                .background(Color(rgb: ground.tokens.canvas))
            }
        }
    }
}
