// A room at rest, beside the list: its table with its people round it and its black squares on it, what it is called,
// when somebody last played, and one button that opens it. It draws what `GET /games` says and nothing else: no
// letters, and nobody's whereabouts.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct RoomTable: View {
    let room: RoomCardModel
    let you: String?
    let zoom: RoomZoomSource?
    let onOpen: (RoomOpening) -> Void
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    private var people: [CrewChair] { CrewChair.of(room.people, you: you ?? "", here: nil) }
    /// Past seven people, or at the largest text, no name fits beside a chair. Then they are words under it.
    private var areNamed: Bool { people.count <= CrewWords.namedChairs && !type.isAccessibilitySize }

    var body: some View {
        HomeTable(chairs: people, you: room.members.contains { $0.userId == you } ? you : nil, showsNames: areNamed) { side in
            // The words say the same, and a press on the board is a press on the button.
            Button { onOpen(.room) } label: {
                PuzzleSilhouetteView(rows: room.rows, cols: room.cols, mask: room.mask, ground: ground)
                    .frame(width: side, height: side)
                    .modifier(RoomZoomSourceMark(source: zoom, gameId: room.gameId))
            }
            .buttonStyle(CrewPressStyle())
            .accessibilityHidden(true)
        } words: {
            VStack(spacing: 4) {
                Text(verbatim: room.headline).font(room.headline.count > 26 ? .title.bold() : .largeTitle.bold())
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .accessibilityAddTraits(.isHeader)
                if let title = room.subline {
                    Text(verbatim: title).font(.title3).foregroundStyle(Color(rgb: ground.tokens.ink))
                }
                TimelineView(.periodic(from: .now, by: 60)) { time in
                    Text(verbatim: when(time.date)).font(.subheadline).foregroundStyle(ground.crewQuiet)
                }
                if !areNamed, room.members.count > 1 {
                    Text(verbatim: room.named(you: you)).font(.footnote).foregroundStyle(ground.crewQuiet)
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityValue(Text(verbatim: areNamed ? room.named(you: you) : ""))
            .accessibilityIdentifier("home-table")
            buttons.padding(.top, 18)
        }
    }

    private func when(_ now: Date) -> String {
        let ago = CrewWords.ago(room.lastMoment, now: now)
        if room.isSolved { return Copy.rooms.card.finished(time: ago) }
        if room.isAbandoned { return Copy.rooms.table.ended(time: ago) }
        return room.lastActivityAt == nil ? Copy.rooms.table.started(time: ago) : Copy.rooms.table.played(time: ago)
    }

    private var buttons: some View {
        VStack(spacing: 12) {
            HomeButton(Copy.crews.page.openPuzzle, isMain: true) { onOpen(.room) }
            if room.isSolved { HomeButton(Copy.rooms.card.replay) { onOpen(.replay) } }
            #if os(iOS)
                if let link = room.inviteLink { CopyRoomInvite(url: link, ground: ground).frame(minHeight: 44) }
            #endif
        }
    }
}

/// A table as large as there is room for over some words. Where the words leave it too little, it takes its least size
/// and the page scrolls.
struct HomeTable<Middle: View, Words: View>: View {
    let chairs: [CrewChair]
    let you: String?
    var showsNames = false
    /// The side of the square there is on the table.
    @ViewBuilder var middle: (CGFloat) -> Middle
    @ViewBuilder var words: Words

    private static var least: CGFloat { 250 }
    private static var most: CGFloat { 640 }

    private var fit: HomeTableFit { HomeTableFit(chairs, showsNames: showsNames) }

    var body: some View {
        GeometryReader { page in
            ViewThatFits(in: .vertical) {
                VStack(spacing: 24) {
                    GeometryReader { space in
                        table(fit.picture(in: space.size)).frame(width: space.size.width, height: space.size.height)
                    }
                    // No higher than the width lets it be, so that the words are under it and not under a gap.
                    .frame(minHeight: Self.least, maxHeight: max(Self.least, min(Self.most, fit.height(across: page.size.width))))
                    said
                }
                .padding(.vertical, 24)
                .frame(maxWidth: .infinity)
                ScrollView {
                    VStack(spacing: 24) {
                        table(fit.picture(in: CGSize(width: page.size.width, height: Self.least)))
                            .frame(height: Self.least)
                        said
                    }
                    .padding(.vertical, 24)
                    .frame(maxWidth: .infinity)
                }
            }
            .frame(width: page.size.width, height: page.size.height)
        }
    }

    private func table(_ picture: CGFloat) -> some View {
        CrewTable(chairs: chairs, you: you, size: picture, showsNames: showsNames) { middle(picture * HomeTableFit.board) }
            .fixedSize()
    }

    private var said: some View {
        VStack(spacing: 0) { words }
            .multilineTextAlignment(.center)
            .padding(.horizontal, 32)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// How large a table's picture is in the space there is for it. The picture is a square (CrewTable), what is drawn in
/// it is narrower, and a name stands past its chair.
struct HomeTableFit: Equatable {
    /// The side of a puzzle on the table, as a share of the picture's: clear of the table's edge all round.
    static let board: CGFloat = 0.38

    /// How much of the picture's width there is from chair to chair.
    private let drawn: CGFloat
    private let beside: CGFloat
    private let over: CGFloat

    init(_ chairs: [CrewChair], showsNames: Bool) {
        let shape = CrewTableShape(people: chairs.count, isMark: false)
        drawn = 2 * ((chairs.map { shape.reach($0.stands) }.max() ?? shape.top) + shape.chair / 2)
        (beside, over) = showsNames ? (100, 84) : (16, 16)
    }

    func picture(in space: CGSize) -> CGFloat {
        max(160, min((space.width - beside) / drawn, (space.height - over) / drawn))
    }

    /// How high it is where nothing but the width holds it back.
    func height(across width: CGFloat) -> CGFloat { width - beside + over }
}
