// A crew's room as it opens. The board stands a little smaller with a place round it for each of the crew:
// an outline for somebody still to come, who takes the place as they come in. The first touch or letter
// grows the board to its own size, exactly over the room's own, and from then on people arrive in the bar.
// The picture is the board, drawn from the same store in the same squares, in the board's own band and
// nowhere else, so nothing stands over a board and no key waits for it.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import CrossyStore
import SwiftUI

/// How somebody came into a crew's room, for how the room opens.
public struct CrewRoomArrival: Equatable, Sendable {
    public let crew: CrewBrief
    /// The reader, known before the room's welcome says who they are.
    public let you: String
    /// They have just started the game, so everyone else is still to come.
    public let hasStarted: Bool

    public init(crew: CrewBrief, you: String, hasStarted: Bool) {
        self.crew = crew
        self.you = you
        self.hasStarted = hasStarted
    }

    /// Everyone's place, given who has the room open now.
    func chairs(here: Set<String>) -> [CrewChair] {
        let inRoom = crew.people.map(\.userId).filter { here.contains($0) || $0 == you }
        return CrewChair.of(crew.people.map(\.settled), you: you, here: inRoom).map { chair in
            var chair = chair
            chair.note = nil
            // Somebody who joins a game in progress sees who is there; whoever started it, who to expect.
            if chair.stands == .back, hasStarted { chair.stands = .asked }
            return chair
        }
    }
}

extension CrewPerson {
    /// As somebody in the crew. In a room it does not matter who has answered the crew's question.
    fileprivate var settled: CrewPerson {
        CrewPerson(
            userId: userId, name: name, avatarUrl: avatarUrl, slot: slot, joinedAt: joinedAt, asked: false)
    }
}

/// Stands `RoomPeopleTable` over a room's solve screen until the board has grown.
public struct CrewRoomOpening: ViewModifier {
    let arrival: CrewRoomArrival?
    let store: GameStore
    let puzzle: GridPuzzle
    let selection: SelectionModel
    let avatarCache: AvatarImageCache
    @State private var isGrown = false
    @State private var isGone = false
    /// The room has settled on its cursor, so the next move of it is the person's.
    @State private var isSettled = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver

    public init(
        _ arrival: CrewRoomArrival?, store: GameStore, puzzle: GridPuzzle, selection: SelectionModel,
        avatarCache: AvatarImageCache
    ) {
        self.arrival = arrival
        self.store = store
        self.puzzle = puzzle
        self.selection = selection
        self.avatarCache = avatarCache
    }

    public func body(content: Content) -> some View {
        content
            .overlay {
                // A picture of the board is nothing to a screen reader, which has the board itself.
                if let arrival, !isGone, !voiceOver, store.status == .ongoing {
                    RoomPeopleTable(
                        chairs: arrival.chairs(here: here), you: arrival.you,
                        puzzle: puzzle, letters: letters, isGrown: isGrown, onTouch: grow)
                        .environment(\.avatarImageCache, avatarCache)
                }
            }
            .onChange(of: selection.selection) { if isSettled { grow() } }
            .task(id: arrival) {
                guard let arrival else { return }
                try? await Task.sleep(for: .milliseconds(300))
                isSettled = true
                // Somebody who comes into a game in progress looks round, and then it is a board.
                guard !arrival.hasStarted else { return }
                try? await Task.sleep(for: .milliseconds(1500))
                if !Task.isCancelled { grow() }
            }
    }

    private var here: Set<String> { Set(store.participants.filter(\.connected).map(\.userId)) }

    private var letters: [Int: String] {
        var letters: [Int: String] = [:]
        for cell in 0..<puzzle.cellCount {
            if let value = store.renderValue(cell) { letters[cell] = value }
        }
        return letters
    }

    private func grow() {
        guard arrival != nil, !isGrown else { return }
        withAnimation(CrewMotion.settle(reduceMotion)) {
            isGrown = true
        } completion: {
            isGone = true
        }
    }
}

struct RoomPeopleTable: View {
    let chairs: [CrewChair]
    let you: String
    let puzzle: GridPuzzle
    let letters: [Int: String]
    let isGrown: Bool
    let onTouch: () -> Void
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { proxy in
            let layout = layout(proxy)
            let band = layout.boardBand
            let full = Self.landing(in: layout, rows: puzzle.rows, cols: puzzle.cols)
            let small = small(band)
            let board = isGrown ? full.size : small
            ZStack {
                Color(rgb: ground.tokens.canvas)
                    .frame(width: band.width, height: band.maxY)
                    .position(x: band.midX, y: band.maxY / 2)
                    .opacity(isGrown ? 0 : 1)
                CrewBoardSeats(chairs: chairs, you: you, board: board, isGrown: isGrown) {
                    CrewBoardPicture(puzzle: puzzle, letters: letters)
                }
                .position(x: isGrown ? full.midX : band.midX, y: isGrown ? full.midY : band.midY)
            }
            .ignoresSafeArea()
            .contentShape(Rectangle().path(in: band))
            .onTapGesture(perform: onTouch)
        }
        .ignoresSafeArea(.keyboard)
        .allowsHitTesting(!isGrown)
        .accessibilityHidden(true)
        .animation(reduceMotion ? CrewMotion.fade : CrewMotion.arrive, value: chairs)
    }

    /// The solve screen's own layout (SolveScreen), so the grown picture lands on the room's board.
    private func layout(_ proxy: GeometryProxy) -> SolveLayout {
        let insets = proxy.safeAreaInsets
        return SolveLayout.make(
            screen: CGSize(
                width: proxy.size.width + insets.leading + insets.trailing,
                height: proxy.size.height + insets.top + insets.bottom),
            safeArea: SolveSafeArea(top: insets.top, bottom: insets.bottom), textSize: SlotTextSize(type))
    }

    /// Where the room draws the board: as large as fits, with no square past the camera's limit.
    static func landing(in layout: SolveLayout, rows: Int, cols: Int) -> CGRect {
        let whole = layout.boardFrame(rows: rows, cols: cols)
        let share = min(1, GridCamera.maxCellPoints * CGFloat(cols) / whole.width)
        return whole.insetBy(dx: whole.width * (1 - share) / 2, dy: whole.height * (1 - share) / 2)
    }

    /// The board with room round it for a chair on every side.
    private func small(_ band: CGRect) -> CGSize {
        let room = 1.27
        let cell = min(
            (band.width / room - 4) / CGFloat(puzzle.cols), (band.height / room - 4) / CGFloat(puzzle.rows))
        return CGSize(width: cell * CGFloat(puzzle.cols), height: cell * CGFloat(puzzle.rows))
    }
}

/// A board with a chair at its edge for each person, the reader at the foot and the rest clockwise in the
/// crew's order: the places of apps/web/src/newGame/seats.ts.
struct CrewBoardSeats<Board: View>: View {
    let chairs: [CrewChair]
    let you: String
    let board: CGSize
    var isGrown = false
    @ViewBuilder var picture: Board
    @Environment(\.gridGround) private var ground

    /// How many sit at the foot, left, head and right, for one person to twelve.
    static var sides: [[Int]] {
        [
            [1, 0, 0, 0], [1, 0, 1, 0], [1, 1, 0, 1], [1, 1, 1, 1], [1, 1, 2, 1], [1, 2, 1, 2], [1, 2, 2, 2],
            [2, 2, 2, 2], [2, 2, 3, 2], [2, 3, 2, 3], [2, 3, 3, 3], [3, 3, 3, 3],
        ]
    }

    struct Place: Identifiable {
        let chair: CrewChair
        let side: Int
        /// How far along that side, from its left or its top.
        let along: CGFloat
        var id: String { chair.id }
    }

    static func places(_ chairs: [CrewChair], you: String) -> [Place] {
        guard !chairs.isEmpty else { return [] }
        let at = chairs.firstIndex { $0.id == you } ?? 0
        var round = ArraySlice(Array(chairs[at...] + chairs[..<at]))
        var places: [Place] = []
        for (side, count) in sides[min(chairs.count, 12) - 1].enumerated() {
            for index in 0..<count {
                guard let chair = round.popFirst() else { return places }
                let share = (CGFloat(index) + 0.5) / CGFloat(count)
                // Clockwise: right to left along the foot, up the left, along the head, down the right.
                places.append(Place(chair: chair, side: side, along: side < 2 ? 1 - share : share))
            }
        }
        return places
    }

    var body: some View {
        let size = max(30, min(board.width, board.height) * 0.135)
        ZStack {
            ForEach(Self.places(chairs, you: you)) { place in
                CrewChairView(chair: place.chair, size: size, turn: [180, 270, 0, 90][place.side])
                    .offset(offset(place, size))
                    .opacity(isGrown ? 0 : 1)
            }
            picture.frame(width: board.width, height: board.height)
                .shadow(color: .black.opacity(isGrown ? 0 : ground.isDark ? 0.5 : 0.14), radius: 12, y: 5)
        }
        .frame(width: board.width + size * 2, height: board.height + size * 2)
    }

    private func offset(_ place: Place, _ size: CGFloat) -> CGSize {
        let out = size * (place.chair.stands == .up ? 0.43 : 0.55) - (isGrown ? size : 0)
        let across = (place.along - 0.5) * board.width
        let down = (place.along - 0.5) * board.height
        switch place.side {
        case 0: return CGSize(width: across, height: board.height / 2 + out)
        case 1: return CGSize(width: -board.width / 2 - out, height: down)
        case 2: return CGSize(width: across, height: -board.height / 2 - out)
        default: return CGSize(width: board.width / 2 + out, height: down)
        }
    }
}

/// The board as the room draws its squares, so the picture can grow into the room's own board unseen.
private struct CrewBoardPicture: View {
    let puzzle: GridPuzzle
    let letters: [Int: String]
    @Environment(\.gridGround) private var ground

    var body: some View {
        Canvas { context, size in
            let side = size.width / CGFloat(puzzle.cols)
            let paper = ground.board
            func square(_ cell: Int) -> CGRect {
                CGRect(
                    x: CGFloat(cell % puzzle.cols) * side, y: CGFloat(cell / puzzle.cols) * side, width: side,
                    height: side)
            }
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Color(rgb: paper.cell)))
            var lattice = Path()
            for col in 0...puzzle.cols {
                lattice.move(to: CGPoint(x: CGFloat(col) * side, y: 0))
                lattice.addLine(to: CGPoint(x: CGFloat(col) * side, y: size.height))
            }
            for row in 0...puzzle.rows {
                lattice.move(to: CGPoint(x: 0, y: CGFloat(row) * side))
                lattice.addLine(to: CGPoint(x: size.width, y: CGFloat(row) * side))
            }
            context.stroke(lattice, with: .color(Color(rgb: paper.gridLine)), lineWidth: max(0.5, side * 0.04))
            var black = Path()
            for cell in puzzle.blocks { black.addRect(square(cell)) }
            context.fill(black, with: .color(Color(rgb: paper.block)))
            context.stroke(
                Path(CGRect(origin: .zero, size: size)), with: .color(Color(rgb: paper.block)), lineWidth: 1)
            guard side > 9 else { return }
            for (cell, number) in puzzle.numbers {
                let at = square(cell)
                context.draw(
                    Text(verbatim: "\(number)").font(.system(size: side * 0.28, weight: .medium))
                        .foregroundStyle(Color(rgb: paper.number)),
                    at: CGPoint(x: at.minX + side * 0.08, y: at.minY + side * 0.04), anchor: .topLeading)
            }
            for (cell, letter) in letters {
                let at = square(cell)
                let width = letter.count > 1 ? 0.58 / (0.6 * CGFloat(letter.count)) : 0.58
                context.draw(
                    Text(verbatim: letter).font(.system(size: side * width, weight: .medium))
                        .foregroundStyle(Color(rgb: ground.tokens.ink)),
                    at: CGPoint(x: at.midX, y: at.midY + side * 0.06))
            }
        }
    }
}
