// Rooms, the signed-in home (EXPERIENCE.md §3): cards from GET /games, newest
// first, cursor-paginated; the empty state is an invitation, one line and the
// Join affordance. The person's puck trails the title and opens Settings (no
// Settings tab, owner ruling 2026-12-16). Join stands top-trailing as a small glass
// capsule (code or QR, one panel; owner ruling 2026-07-10 late) — the bottom standing slot is
// New game's when the create-flow slice lands. Glass is chrome you hold; the
// cards are paper (content).
//
// The screen owns scroll, paging, and states; it reaches the network only through
// the injected page loader (AD-2: CrossyUI sees neither CrossyAPI nor the protocol
// twins, the composition root adapts both).

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// One page of rooms as the screen consumes it: rows plus the `before` cursor for
/// the next page, nil when this page ended the list (PROTOCOL.md §12 pagination,
/// already digested by the composition root).
public struct RoomsPage: Equatable, Sendable {
    public let rooms: [RoomCardModel]
    public let nextBefore: String?

    public init(rooms: [RoomCardModel], nextBefore: String?) {
        self.rooms = rooms
        self.nextBefore = nextBefore
    }
}

/// The join sheet's zoom source, handed down from the composition root so the
/// button and the sheet share one namespace (arrival notes, DESIGN.md §4). The
/// composition root owns the @Namespace because the sheet lives in its hierarchy,
/// not the screen's; the screen only stamps the button as the source.
public struct JoinSheetSource {
    let namespace: Namespace.ID
    /// A stable id so the button and the presented sheet match. One source per
    /// screen, so a constant suffices.
    static let id = "crossy.join.sheet"

    public init(namespace: Namespace.ID) {
        self.namespace = namespace
    }
}

/// The room push's zoom source (native continuity, DESIGN.md §4): a tapped room
/// card is the surface the room grows from, and the room pours back into its card
/// on the pop. The namespace is handed down from the composition root exactly like
/// JoinSheetSource (AD-2: CrossyUI never owns the namespace; the push lives in the
/// arrival hierarchy). Unlike the join sheet's single source, the list carries many
/// cards, so the id is derived per room from the gameId through the pure helper
/// below; the stamp on the card and the room destination's zoom share that one
/// contract, so they always name the same source.
public struct RoomZoomSource {
    let namespace: Namespace.ID

    /// One card, one id, derived from its gameId. The card stamp and the room
    /// destination both build the id this way, so a tapped card and the room it
    /// pushes always name the same source. Pure and pinned (RoomZoomSourceTests),
    /// the register the repo holds for shared vocabulary (ArrivalCopyTests).
    public static func sourceID(for gameId: String) -> String {
        "crossy.room.\(gameId)"
    }

    /// A puzzle's card in the library, for a room started from it with a crew chosen. Its own prefix, so
    /// no gameId can meet it.
    public static func sourceID(forPuzzle puzzleId: String) -> String {
        "crossy.puzzle.\(puzzleId)"
    }

    /// The Join capsule's zoom id (slice 2), distinct from JoinSheetSource.id so
    /// the capsule can wear both stamps: the sheet's source AND the room push's,
    /// so a code-join grows the room from the same capsule the sheet melted back
    /// into. One room per join, so a constant suffices. Its own prefix, never the
    /// per-room "crossy.room." shape, so no gameId derivation can ever collide with
    /// it (RoomZoomSourceTests pins this).
    public static let joinCapsuleID = "crossy.join.capsule.room"

    public init(namespace: Namespace.ID) {
        self.namespace = namespace
    }
}

public struct RoomsScreen: View {
    private let loadPage: (String?) async -> Result<RoomsPage, ArrivalFailure>
    /// Open a room: as it stands from a card's tap, or with its replay playing from Watch replay.
    private let onOpenRoom: (RoomCardModel, RoomOpening) -> Void
    private let onJoinWithCode: () -> Void
    /// The zoom source for the join sheet: the button IS the surface the sheet
    /// grows from (arrival notes, DESIGN.md §4). nil in previews and on macOS,
    /// where the transition floor (iOS 18) is absent; the button then just taps.
    private let joinSheetSource: JoinSheetSource?
    /// The zoom source for the room push: each card IS the surface its room grows
    /// from (native continuity, DESIGN.md §4). nil in previews and on macOS, the
    /// same floor as the join source; the card then just pushes plainly.
    private let roomZoomSource: RoomZoomSource?
    /// The evidence walk (-i3AutoOpen): after the first load, open the first room
    /// through the exact production tap seam, so headless captures can watch the
    /// seeded birth and the goo. False everywhere but the rig composition.
    private let autoOpenFirstRoom: Bool
    /// The shelf's remembered shape (docs/design/loading.md, rule 4): read once for the
    /// first load's blank cards, written when a load lands.
    private let listShapes: ListShapeStore
    /// The signed-in person, whose puck stands at the top of Rooms beside the title and opens
    /// Settings (the account button of the App Store and Music; Settings is no tab). nil (the
    /// harness identity, previews) draws no puck.
    private let account: AccountIdentity?
    private let onOpenSettings: (() -> Void)?
    /// The account's crews and invitations, over the rooms (PROTOCOL.md section 12d). Nil, or an
    /// account without the feature, draws the page as it was before crews.
    private let crews: CrewsOnRooms?
    /// What somebody asked this account about (design/solve/ASKING.md A20).
    private let asks: AskHomeModel?
    /// The rooms have been read again, and these are their rows, before and after.
    private let onListed: (RoomsReading) -> Void
    /// How tall each note is on the page, for what it turns into.
    @State private var noteHeights: [String: CGFloat] = [:]
    /// The cards of rooms the reader is not in, in the order they stand.
    @State private var ownOrder: [String] = []

    @Environment(\.gridGround) private var ground
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var list = PagedList<RoomCardModel>()
    @State private var front = ReturnToFront()
    /// What the first load draws before the rooms land, planned once when the screen is
    /// born so the blank shelf never reshapes under the eye.
    @State private var blankShelf: RoomsShelfShape
    /// The puck's avatar layer reads a cache from the environment; Rooms mounts outside any
    /// room, so it owns its own (SettingsScreen's pattern).
    @State private var avatarCache = AvatarImageCache()

    public init(
        loadPage: @escaping (String?) async -> Result<RoomsPage, ArrivalFailure>,
        onOpenRoom: @escaping (RoomCardModel, RoomOpening) -> Void,
        onJoinWithCode: @escaping () -> Void,
        joinSheetSource: JoinSheetSource? = nil,
        roomZoomSource: RoomZoomSource? = nil,
        autoOpenFirstRoom: Bool = false,
        listShapes: ListShapeStore = ListShapeStore(),
        account: AccountIdentity? = nil,
        onOpenSettings: (() -> Void)? = nil,
        crews: CrewsOnRooms? = nil,
        asks: AskHomeModel? = nil,
        onListed: @escaping (RoomsReading) -> Void = { _ in }
    ) {
        self.onListed = onListed
        self.crews = crews
        self.asks = asks
        self.loadPage = loadPage
        self.onOpenRoom = onOpenRoom
        self.onJoinWithCode = onJoinWithCode
        self.joinSheetSource = joinSheetSource
        self.roomZoomSource = roomZoomSource
        self.autoOpenFirstRoom = autoOpenFirstRoom
        self.listShapes = listShapes
        self.account = account
        self.onOpenSettings = onOpenSettings
        _blankShelf = State(initialValue: listShapes.roomsShelf())
    }

    public var body: some View {
        content
            .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
            // Join rides the system nav bar's trailing item now (the
            // toolbar-adoption ruling, DESIGN.md §4): the item goos into the
            // room's trailing cluster across the #132 zoom push. The screen
            // keeps its in-content 32pt "Rooms" title (the owner's typographic
            // voice); the composition root leaves the bar visible and
            // title-less. Below iOS 18 (and the macOS test host) the toolbar
            // still hosts the button, plainly, no zoom (§4 one-fallback rule).
            .toolbar { joinToolbarItem }
            .task {
                await reload()
                // The evidence walk (-i3AutoOpen): open the first loaded room
                // through the EXACT production tap seam (onOpenRoom records the
                // seed and the zoom source, then pushes), after one beat so the
                // list paints and the zoom source exists. Headless captures of
                // the seeded birth and the goo ride this; a hand never could be
                // scripted onto the glass. Evidence only; the composition root
                // passes true only for the rig arg.
                if autoOpenFirstRoom, let first = list.rows.first {
                    try? await Task.sleep(nanoseconds: 600_000_000)
                    onOpenRoom(first, .room)
                }
            }
            // A game friends finished while the app was away is finished here too.
            .onChange(of: scenePhase, initial: true) { _, phase in
                if front.isBack(.init(phase)) { Task { await reload() } }
            }
    }

    /// Join as a trailing nav-bar item (the toolbar-adoption ruling, DESIGN.md
    /// §4). SP-i6 finding: a `Label` in a 26 bar item renders icon-only, so the
    /// content is an explicit HStack (glyph + Text) to keep the word, matching
    /// the retired capsule's register (the owner's device eye confirms the
    /// register). The item wears BOTH zoom stamps the retired capsule did: the
    /// join sheet's source (the sheet grows out of it) and the room push's (a
    /// code-join grows the room from this same item after the sheet melts back
    /// into it, slice 2). The glass is the system's on 26, the plain bar
    /// material below (§4 one-fallback rule); the item never draws its own
    /// ChromeGlassSurface, which would stand glass the bar does not know.
    @ToolbarContentBuilder
    private var joinToolbarItem: some ToolbarContent {
        ToolbarItem(placement: BarPlacement.trailing) {
            JoinButton(sheet: joinSheetSource, room: roomZoomSource, action: onJoinWithCode)
        }
    }

    @ViewBuilder
    private var content: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: Self.shelfSpacing) {
                HStack(alignment: .center, spacing: 12) {
                    Text(verbatim: Copy.shell.nav.rooms)
                        .font(.system(size: 32, weight: .bold))
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                        .accessibilityAddTraits(.isHeader)
                        .pageTitle(places)
                    Spacer(minLength: 0)
                    if let account, let onOpenSettings {
                        AccountButton(identity: account, ground: ground, action: onOpenSettings)
                            .environment(\.avatarImageCache, avatarCache)
                    }
                }
                .padding(.top, 8)
                .padding(.bottom, 8)

                // Asks come after invitations and before the rest, so where there are crews their section
                // has them between the two.
                if let crews, crews.model.isOn || (crews.model.blanks ?? 0) > 0 {
                    CrewsSection(
                        crews: crews.model, zoom: roomZoomSource, onOpenCrew: crews.onOpenCrew,
                        onOpenPuzzle: crews.onOpenPuzzle, onOpenMaking: crews.onOpenMaking,
                        onStart: crews.onStart, asked: askedCards)
                        .environment(\.avatarImageCache, avatarCache)
                } else if let askedCards {
                    VStack(spacing: Self.shelfSpacing) { askedCards }
                        .environment(\.avatarImageCache, avatarCache)
                }

                if !list.loaded {
                    // The first load (docs/design/loading.md): the shelf the last visit
                    // held, in blank paper, at the loaded shelf's own geometry, so the rooms
                    // land where the cards already stand. One element for VoiceOver, one
                    // sentence; the blocks are silent. A remembered zero draws nothing.
                    if !blankShelf.isEmpty {
                        VStack(alignment: .leading, spacing: Self.shelfSpacing) {
                            shelf(
                                live: Self.blanks("live", blankShelf.live),
                                solved: Self.blanks("solved", blankShelf.solved),
                                ended: Self.blanks("ended", blankShelf.ended))
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .loadingRegion(Copy.rooms.loading)
                    }
                } else if let failure = list.failure {
                    if list.rows.isEmpty {
                        stateLine(failure.sentence)
                    } else {
                        ListNote(failure.sentence, ground: ground)
                    }
                } else if list.rows.isEmpty {
                    stateLine(Copy.rooms.empty)
                }

                let shelves = HomeShelves(list.rows, now: .now)
                shelf(
                    live: shelves.live.map(ShelfSlot.room),
                    solved: shelves.archive.map(ShelfSlot.room),
                    ended: shelves.ended.map(ShelfSlot.room),
                    recent: shelves.recent)
                if let cursor = list.nextBefore {
                    Color.clear.frame(height: 1).task(id: cursor) { await list.loadMore(page) }
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
        .refreshable {
            await reload()
            await crews?.model.reload()
        }
        .modifier(CrewsHomeWatch(crews: crews?.model, asks: asks))
        // The account's picture stands at the end of the title's line.
        .pageHeading(places, trailing: 68)
        .animation(reduceMotion ? .easeOut(duration: 0.15) : .crossyChrome, value: asks?.rooms)
    }

    /// Where what a press came to is said. The asks and the crews have it between them.
    private var places: Places? { crews?.model.places ?? asks?.places }

    private var asked: AskedOnHome {
        AskedOnHome(asks?.rooms ?? [], shelf: list.loaded ? Set(list.rows.map(\.gameId)) : nil)
    }

    private var askedCards: AskedCards? {
        guard let asks else { return nil }
        let shelf = Set(list.rows.map(\.gameId))
        let own = asked.own
        // A card that has just been dismissed is still where it was, and one under a room's card is there.
        let kept = Places.keeping(of: ownOrder, in: own.map(\.face.gameId)) {
            asks.places.stands(.note($0)) && !shelf.contains($0)
        }
        guard !kept.isEmpty else { return nil }
        return AskedCards(asks: asks, rooms: own, order: kept, zoom: roomZoomSource) { ownOrder = kept }
    }

    /// The gap between the shelf's cards and sections, loaded or loading.
    private static let shelfSpacing: CGFloat = 10

    /// One card's place on the shelf: a room, or a blank card holding a room's place while
    /// the first load is out.
    private enum ShelfSlot: Identifiable {
        case room(RoomCardModel)
        case blank(String)

        var id: String {
            switch self {
            case .room(let room): return room.id
            case .blank(let id): return id
            }
        }
    }

    private static func blanks(_ section: String, _ count: Int) -> [ShelfSlot] {
        (0..<count).map { .blank("blank.\(section).\($0)") }
    }

    /// The shelf, drawn once for both states so a loading shelf and a loaded one cannot
    /// disagree on a gap: the featured wall (FeaturedWall), the compact rows past it, the
    /// Recently solved rail and the Earlier solves section under their real headers, then the
    /// ended rooms folded into one quiet "N ended rooms" disclosure (never a shelf of their
    /// own), each only when it has cards.
    @ViewBuilder
    private func shelf(live: [ShelfSlot], solved: [ShelfSlot], ended: [ShelfSlot], recent: [RoomCardModel] = []) -> some View
    {
        let wall = FeaturedWall.split(live, hasRecent: !recent.isEmpty)

        if !wall.featured.isEmpty {
            // The featured wall keeps its grid cell size no matter the count: a single
            // live room sits in the first cell at the same face as a full 2x2, never
            // ballooning to a lone full-width hero.
            LazyVGrid(columns: Self.featuredColumns, spacing: 12) {
                ForEach(wall.featured) { slot in card(slot, featured: true) }
            }
        }

        ForEach(wall.rest) { slot in card(slot, featured: false) }
        if let crews {
            CrewsPassed(crews: crews.model, zoom: roomZoomSource)
                .environment(\.avatarImageCache, avatarCache)
        }
        if !recent.isEmpty {
            Text(verbatim: Copy.rooms.section.recent)
                .font(.headline).padding(.top, 8).accessibilityAddTraits(.isHeader)
            ScrollView(.horizontal) {
                HStack(spacing: 10) {
                    ForEach(recent) { room in
                        RecentRoomCard(
                            model: room, ground: ground,
                            onOpen: { onOpenRoom(room, .room) },
                            onReplay: { onOpenRoom(room, .replay) }
                        )
                        .modifier(RoomZoomSourceMark(source: roomZoomSource, gameId: room.gameId))
                    }
                }
                .scrollTargetLayout()
            }
            .environment(\.avatarImageCache, avatarCache)
            .scrollIndicators(.hidden)
            .scrollTargetBehavior(.viewAligned)
            .contentMargins(.horizontal, 16, for: .scrollContent)
            .padding(.horizontal, -16)
        }
        if !solved.isEmpty {
            sectionHeader(Copy.rooms.section.archive)
            ForEach(solved) { slot in card(slot, featured: false, terminal: true) }
        }
        if !ended.isEmpty {
            DisclosureGroup {
                ForEach(ended) { slot in card(slot, featured: false, terminal: true) }
            } label: {
                Text(verbatim: Copy.rooms.section.endedCount(count: ended.count))
                    .font(.subheadline).frame(minHeight: 44)
            }
            .tint(Color(rgb: ground.tokens.number))
            .foregroundStyle(.secondary)
        }
    }

    /// One slot's card: a room behind its tap, or a blank card that takes no tap.
    @ViewBuilder
    private func card(_ slot: ShelfSlot, featured: Bool, terminal: Bool = false) -> some View {
        switch slot {
        case .room(let room):
            VStack(spacing: 0) {
                roomCard(room, featured: featured).zIndex(1)
                // A note left at this person's place, tucked under the room's own card.
                if let asks { note(asks, under: room.gameId, isNarrow: featured) }
            }
        case .blank:
            if featured {
                FeaturedRoomCard.loading(ground: ground)
            } else {
                RoomCard.loading(ground: ground, terminal: terminal)
            }
        }
    }

    @ViewBuilder private func note(_ asks: AskHomeModel, under gameId: String, isNarrow: Bool) -> some View {
        let note = asked.onCards[gameId]
        if asks.places.said[.note(gameId)] != nil || note == nil && asks.places.isKept(.note(gameId)) {
            PlaceTurned(
                place: .note(gameId), places: asks.places, height: (noteHeights[gameId] ?? 60) + AskedNote.tuck,
                under: AskedNote.tuck, isNarrow: isNarrow
            )
            .padding(.top, -AskedNote.tuck)
            .padding(.horizontal, 2)
            .transition(.opacity)
        } else if let note {
            AskedNote(room: note, asks: asks, isNarrow: isNarrow)
                .environment(\.avatarImageCache, avatarCache)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { noteHeights[gameId] = $0 }
                .transition(.opacity)
        }
    }

    private func roomCard(_ room: RoomCardModel, featured: Bool) -> some View {
        roomTap(room) {
            if featured {
                FeaturedRoomCard(model: room, ground: ground)
            } else {
                RoomCard(model: room, ground: ground)
            }
        }
        .environment(\.avatarImageCache, avatarCache)
        #if os(iOS)
        .overlay(alignment: .bottomTrailing) {
            if let link = room.inviteLink {
                CopyRoomInvite(url: link, ground: ground)
                    .padding(.trailing, 8)
                    .padding(.bottom, featured ? 1 : 0)
            }
        }
        #endif
    }

    /// Two flexible columns for the featured wall, the web's card grid at phone width.
    private static let featuredColumns = [
        // From the top: a note under one card leaves the other where it is.
        GridItem(.flexible(), spacing: 12, alignment: .top),
        GridItem(.flexible(), spacing: 12, alignment: .top),
    ]

    private func roomTap<Label: View>(
        _ room: RoomCardModel, @ViewBuilder label: () -> Label
    ) -> some View {
        Button {
            onOpenRoom(room, .room)
        } label: {
            label()
        }
        .buttonStyle(.plain)
        // The card is the surface the room grows from: it stamps itself as the
        // push's zoom source with the per-room id, so the room destination reaches
        // it and the room pours back into this card on the pop (native continuity,
        // DESIGN.md §4). Absent on macOS and below iOS 18, the §4 one-fallback rule.
        .modifier(RoomZoomSourceMark(source: roomZoomSource, gameId: room.gameId))
    }

    /// The trailing shelf's quiet caps label: the app's chrome-achromatic label vocabulary
    /// (ClueChrome's browser sections), small and tracked, the ground's number ink. Never loud;
    /// the lifecycle fact is the section's to tell, not a chip on the card.
    private func sectionHeader(_ title: String) -> some View {
        Text(verbatim: title.uppercased())
            .font(.system(size: 11, weight: .semibold))
            .tracking(1.2)
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .padding(.top, 14)
            .padding(.bottom, 2)
    }

    private func stateLine(_ sentence: String) -> some View {
        Text(verbatim: sentence)
            .font(.system(size: 14))
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .frame(maxWidth: .infinity, alignment: .center)
            .multilineTextAlignment(.center)
            .padding(.top, 48)
    }

    // MARK: - Paging

    private func reload() async {
        let was = HomeShelves(list.rows, now: .now).order
        guard await list.reload(page) else { return }
        onListed(
            RoomsReading(
                was: was, now: HomeShelves(list.rows, now: .now).order, isWhole: list.nextBefore == nil))
        // The next first load draws this shelf's shape, zero included (rule 4).
        listShapes.remember(rooms: RoomsShelfShape(rooms: list.rows))
    }

    /// One page, sorted WITHIN itself by activity (PROTOCOL.md §12), the same order the server
    /// sends; the client sort is belt-and-suspenders. Never re-sort across pages: pages are
    /// createdAt-bounded and shown in order (page 2 is below the fold), so appending preserves the
    /// documented "first page fully activity-ordered, deeper pages stable".
    private func page(_ before: String?) async -> Result<PagedList<RoomCardModel>.Page, ArrivalFailure> {
        await loadPage(before).map {
            .init(rows: RoomCardModel.orderedByActivity($0.rooms), nextBefore: $0.nextBefore)
        }
    }
}

/// One line above a list that still has its rows: what went wrong, or what was not found. Read out as
/// it comes up.
struct ListNote: View {
    let text: String
    let ground: GridGround

    init(_ text: String, ground: GridGround) {
        self.text = text
        self.ground = ground
    }

    var body: some View {
        Text(verbatim: text)
            .font(.system(size: 14))
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.bottom, 6)
            .onChange(of: text, initial: true) { _, said in
                #if os(iOS)
                    AccessibilityNotification.Announcement(said).post()
                #endif
            }
    }
}

extension ReturnToFront.Phase {
    init(_ phase: ScenePhase) {
        switch phase {
        case .active: self = .front
        case .background: self = .behind
        default: self = .glance
        }
    }
}

/// The person's puck at the top of Rooms, trailing the title as the account button stands in
/// the App Store and Music: a tap opens Settings. The puck wears the person's own color and
/// avatar (people are the only color, DESIGN.md §1); the chrome around it stays achromatic. The
/// spoken label says where it goes, Settings; the touch stands 44 pt whatever the puck's size.
struct AccountButton: View {
    let identity: AccountIdentity
    let ground: GridGround
    /// How much after the face is pressed as well, where nothing stands close to it.
    var after: CGFloat = 0
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            RosterPuckView(
                member: identity.rosterMember(
                    name: identity.isGuest ? nil : identity.displayName),
                ground: ground, diameter: 34)
                .frame(minWidth: 44, minHeight: 44)
                .padding(.trailing, after)
                .contentShape(Capsule().inset(by: -5))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: Copy.settings.title))
    }
}

// MARK: - Crews over the rooms

/// What Rooms needs to draw the account's crews, and where their presses lead.
public struct CrewsOnRooms {
    let model: CrewsModel
    let onOpenCrew: (String) -> Void
    let onOpenPuzzle: (Crew, CrewPuzzleOn) -> Void
    let onOpenMaking: (Crew, CrewMaking) -> Void
    let onStart: (String) -> Void

    public init(
        model: CrewsModel, onOpenCrew: @escaping (String) -> Void,
        onOpenPuzzle: @escaping (Crew, CrewPuzzleOn) -> Void,
        onOpenMaking: @escaping (Crew, CrewMaking) -> Void, onStart: @escaping (String) -> Void
    ) {
        self.model = model
        self.onOpenCrew = onOpenCrew
        self.onOpenPuzzle = onOpenPuzzle
        self.onOpenMaking = onOpenMaking
        self.onStart = onStart
    }
}

/// Tells the crews whether the page is at its top and when a hand was last on it, so that no card moves
/// the page under a finger (`placeInvitations`, vectors/crews/placement.json).
struct CrewsHomeWatch: ViewModifier {
    let crews: CrewsModel?
    let asks: AskHomeModel?

    func body(content: Content) -> some View {
        #if os(iOS)
            // Steady for the page's life: an account's crews turning on must not rebuild the page.
            if let crews {
                content
                    .onScrollGeometryChange(for: Bool.self) { page in
                        page.contentOffset.y + page.contentInsets.top <= 1
                    } action: { _, isAtTop in
                        crews.homeAtTop = isAtTop
                        asks?.isAtTop = isAtTop
                    }
                    .crewTouchDown {
                        crews.pressed()
                        asks?.pressed()
                    }
            } else {
                content
            }
        #else
            content
        #endif
    }
}

// MARK: - The zoom pairing (arrival notes, DESIGN.md §4)

/// Stamps the Join button as the sheet's zoom source. Gated to iOS 18+ (the
/// package floor on device); the macOS test host (14) and any absent source
/// leave the button bare, the §4 one-fallback rule for the transition.
private struct JoinSheetSourceMark: ViewModifier {
    let source: JoinSheetSource?

    func body(content: Content) -> some View {
        #if os(iOS)
            if #available(iOS 18.0, *), let source {
                content.matchedTransitionSource(
                    id: JoinSheetSource.id, in: source.namespace)
            } else {
                content
            }
        #else
            content
        #endif
    }
}

extension View {
    /// The join sheet's destination half of the zoom: the sheet grows out of the
    /// button that carries the matching source (arrival notes, DESIGN.md §4). The
    /// composition root applies this to the sheet content. Below iOS 18 (and the
    /// macOS test host) the sheet slides in plainly, no glass required (§4 floor).
    public func joinSheetZoom(from source: JoinSheetSource?) -> some View {
        modifier(JoinSheetZoom(source: source))
    }
}

private struct JoinSheetZoom: ViewModifier {
    let source: JoinSheetSource?

    func body(content: Content) -> some View {
        #if os(iOS)
            if #available(iOS 18.0, *), let source {
                content.navigationTransition(
                    .zoom(sourceID: JoinSheetSource.id, in: source.namespace))
            } else {
                content
            }
        #else
            content
        #endif
    }
}

// MARK: - The room-push zoom pairing (native continuity, DESIGN.md §4)

/// Stamps a room card as the push's zoom source with its per-room id, so the room
/// grows out of the card and pours back into it on the pop. Mirrors
/// JoinSheetSourceMark exactly: gated to iOS 18+ (the package floor on device); the
/// macOS test host (14) and any absent source leave the card bare, the §4
/// one-fallback rule.
struct RoomZoomSourceMark: ViewModifier {
    let source: RoomZoomSource?
    let id: String

    init(source: RoomZoomSource?, id: String) {
        self.source = source
        self.id = id
    }

    init(source: RoomZoomSource?, gameId: String) {
        self.init(source: source, id: RoomZoomSource.sourceID(for: gameId))
    }

    func body(content: Content) -> some View {
        #if os(iOS)
            if #available(iOS 18.0, *), let source {
                content.matchedTransitionSource(
                    id: id, in: source.namespace)
            } else {
                content
            }
        #else
            content
        #endif
    }
}

/// Stamps the Join capsule as the room push's zoom source (slice 2): a code-join
/// grows the room from the capsule the sheet melted back into (native continuity,
/// DESIGN.md §4). Same gate as every other stamp (§4 one-fallback rule). This is a
/// SECOND source on the capsule (the join sheet's is the first): the two stamps
/// share the capsule's geometry under distinct ids, chained one over the other.
private struct JoinCapsuleRoomSourceMark: ViewModifier {
    let source: RoomZoomSource?

    func body(content: Content) -> some View {
        #if os(iOS)
            if #available(iOS 18.0, *), let source {
                content.matchedTransitionSource(
                    id: RoomZoomSource.joinCapsuleID, in: source.namespace)
            } else {
                content
            }
        #else
            content
        #endif
    }
}

extension View {
    /// The room push's destination half of the zoom: the room grows out of the
    /// card (or the Join capsule) that carries the matching source (native
    /// continuity, DESIGN.md §4). The composition root applies this to the room
    /// destination, passing the id of whichever source initiated the push; a nil id
    /// (a deep-link push, no visible source on screen) skips the zoom for the
    /// default push. Below iOS 18 (and the macOS test host) the room pushes plainly,
    /// the §4 one-fallback rule.
    public func roomZoom(from source: RoomZoomSource?, sourceID: String?) -> some View {
        modifier(RoomZoom(source: source, sourceID: sourceID))
    }
}

private struct RoomZoom: ViewModifier {
    let source: RoomZoomSource?
    let sourceID: String?

    func body(content: Content) -> some View {
        #if os(iOS)
            if #available(iOS 18.0, *), let source, let sourceID {
                content.navigationTransition(
                    .zoom(sourceID: sourceID, in: source.namespace))
            } else {
                content
            }
        #else
            content
        #endif
    }
}

/// Join, in a bar. It is what the join sheet grows out of and goes back into (`sheet`), and then the room
/// that was joined (`room`).
struct JoinButton: View {
    let sheet: JoinSheetSource?
    let room: RoomZoomSource?
    let action: () -> Void
    @Environment(\.gridGround) private var ground

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: "qrcode.viewfinder")
                    .font(.system(size: 15, weight: .semibold))
                Text(verbatim: Copy.rooms.join)
                    .font(.system(size: 15, weight: .semibold))
            }
            .foregroundStyle(Color(rgb: ground.tokens.ink))
        }
        .modifier(JoinSheetSourceMark(source: sheet))
        .modifier(JoinCapsuleRoomSourceMark(source: room))
        .accessibilityLabel(Text(verbatim: Copy.join.title))
    }
}

#if os(iOS)
/// Copy invite, on a live room you are alone in (RoomCardModel.inviteLink). A tap puts the room's
/// link on the clipboard and the control answers in place: the link glyph becomes a check and the
/// word becomes Copied, with a success tap and a spoken Copied, then it goes back after two
/// seconds. Both words are laid out at once, so the capsule never changes width. Under Reduce
/// Motion the swap is a cut.
struct CopyRoomInvite: View {
    let url: URL
    let ground: GridGround
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @ScaledMetric(relativeTo: .caption) private var glyph: CGFloat = 13
    @State private var copied = false
    /// Counts each copy, so a second tap while Copied stands taps again and holds it longer.
    @State private var copies = 0

    var body: some View {
        Button {
            UIPasteboard.general.string = url.absoluteString
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.28)) { copied = true }
            copies += 1
            AccessibilityNotification.Announcement(Copy.room.share.copied).post()
        } label: {
            Label {
                ZStack(alignment: .leading) {
                    Text(verbatim: Copy.rooms.card.copyInvite).opacity(copied ? 0 : 1)
                    Text(verbatim: Copy.room.share.copied).opacity(copied ? 1 : 0)
                }
            } icon: {
                Image(systemName: copied ? "checkmark" : "link")
                    .contentTransition(.symbolEffect(.replace))
                    .frame(width: glyph)
            }
        }
        .buttonStyle(CardActionStyle(ground: ground))
        .accessibilityLabel(Text(verbatim: copied ? Copy.room.share.copied : Copy.rooms.card.copyInvite))
        .sensoryFeedback(.success, trigger: copies)
        .task(id: copies) {
            guard copies > 0 else { return }
            try? await Task.sleep(for: .seconds(2))
            guard !Task.isCancelled else { return }
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.28)) { copied = false }
        }
    }
}
#endif
