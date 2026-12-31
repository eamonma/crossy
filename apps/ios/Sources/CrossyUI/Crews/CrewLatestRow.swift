// The puzzles a crew solved last, in a row on its page: the last one first, each a cover in the colours of whoever
// solved it, with its name and the night. A press takes one up in the glass where they all lie, one the reader missed
// too. Without a floor a press goes into the room, and one they missed is then no button. INV-6: colours and a pattern,
// and never a letter.

import CrossyCopy
import CrossyDesign
import CrossyFloor
import CrossyProtocol
import SwiftUI

struct CrewLatestRow: View {
    let latest: [CrewLatest]
    let people: [CrewPerson]
    /// There is a floor to take one up on.
    let takesUp: Bool
    let onPress: (CrewLatest) -> Void
    @State private var width: CGFloat = 0
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    private static let edge: CGFloat = 16
    private static let gap: CGFloat = 14

    /// How wide a cover is: the last one in view is cut by about two thirds, which shows that the row goes on. Any less
    /// of it would be a sliver, and any more would look whole.
    static func cover(in width: CGFloat, isLarge: Bool) -> CGFloat {
        let seen: CGFloat = isLarge ? 1 : max(3, ((width - edge) / 124).rounded(.down))
        return max(40, (width - edge - seen * gap) / (seen + 0.36))
    }

    var body: some View {
        let isLarge = type.isAccessibilitySize
        let cover = Self.cover(in: width, isLarge: isLarge)
        let called = CrewWords.calledAtTable(people)
        ScrollView(.horizontal) {
            // All sixteen are laid out, for the row to be as high as the longest name in it.
            HStack(alignment: .top, spacing: Self.gap) {
                ForEach(latest) { puzzle in
                    let said = VStack(alignment: .leading, spacing: 0) {
                        CrewCover(puzzle: puzzle).frame(width: cover, height: cover, alignment: .bottomLeading).padding(.bottom, 9)
                        Text(verbatim: CrewWords.puzzle(puzzle.face)).font(.subheadline.weight(.semibold))
                            .foregroundStyle(Color(rgb: ground.tokens.ink)).lineLimit(isLarge ? 2 : 1)
                        Text(verbatim: CrewWords.night(puzzle.completedAt, now: .now)).font(.footnote)
                            .foregroundStyle(ground.crewQuiet).lineLimit(isLarge ? 2 : 1)
                    }
                    .multilineTextAlignment(.leading)
                    .frame(width: cover, alignment: .topLeading)
                    .contentShape(Rectangle())
                    Group {
                        if takesUp || puzzle.open {
                            Button { onPress(puzzle) } label: { said }.buttonStyle(CrewPressStyle())
                        } else {
                            said.accessibilityElement(children: .combine)
                        }
                    }
                    .accessibilityLabel(Text(verbatim: spoken(puzzle, called)))
                }
            }
            .scrollTargetLayout()
            .padding(.vertical, 14)
        }
        .contentMargins(.horizontal, Self.edge, for: .scrollContent)
        .scrollTargetBehavior(.viewAligned)
        .scrollIndicators(.hidden)
        .opacity(width > 0 ? 1 : 0)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.crews.page.together.row))
    }

    private func spoken(_ puzzle: CrewLatest, _ called: [String: String]) -> String {
        [
            CrewWords.puzzle(puzzle.face), CrewWords.night(puzzle.completedAt, now: .now),
            Copy.crews.page.together.by(names: CrewWords.solvers(puzzle.solve, called)),
        ].joined(separator: ". ")
    }
}

/// A solved puzzle as a small glazed slab, as it lies on the floor: its colours run together the same way, with the
/// black squares sharp over them. White clay until the colours come.
struct CrewCover: View {
    let puzzle: CrewLatest
    @State private var colours: CGImage?
    @Environment(\.gridGround) private var ground

    private static let side = 48
    /// The clay the colours lie on and how much of them there is, its edge that takes the light, its side, and the black
    /// squares: the website's (latest.css, Cover.tsx).
    private struct Clay {
        let clay, edge, low, black: CrossyDesign.RGBColor
        let much: Float
        static let day = Clay(clay: .init(0xFAF8F3), edge: .init(0xFDFCF8), low: .init(0xCFCABD), black: .init(0x26231F), much: 0.86)
        static let night = Clay(clay: .init(0x787E92), edge: .init(0xA9B2C6), low: .init(0x596175), black: .init(0x0B0B10), much: 0.9)
    }
    private struct Wants: Equatable {
        let squares: [Int?]?
        let isDark: Bool
    }

    var body: some View {
        let (rows, cols, clay) = (puzzle.face.rows, puzzle.face.cols, ground.isDark ? Clay.night : Clay.day)
        let shape = RoundedRectangle(cornerRadius: 3, style: .continuous)
        ZStack {
            Color(rgb: clay.clay)
            if let colours {
                Image(decorative: colours, scale: 1).resizable().interpolation(.high).transition(.opacity)
            }
            Canvas { context, size in
                let each = CGSize(width: size.width / CGFloat(cols), height: size.height / CGFloat(rows))
                var black = Path()
                for (y, row) in puzzle.face.mask.enumerated() {
                    for (x, square) in row.utf8.enumerated() where square == UInt8(ascii: "#") {
                        black.addRect(CGRect(x: CGFloat(x) * each.width, y: CGFloat(y) * each.height, width: each.width, height: each.height))
                    }
                }
                context.fill(black, with: .color(Color(rgb: clay.black)), style: FillStyle(antialiased: false))
            }
            LinearGradient(
                colors: [.white.opacity(ground.isDark ? 0.1 : 0.2), .clear, .black.opacity(ground.isDark ? 0.25 : 0.07)],
                startPoint: .topLeading, endPoint: .bottomTrailing)
        }
        .aspectRatio(CGFloat(cols) / CGFloat(max(1, rows)), contentMode: .fit)
        .clipShape(shape)
        .overlay { shape.strokeBorder(Color(rgb: clay.edge), lineWidth: 1.5) }
        .background { shape.fill(Color(rgb: clay.low)).offset(y: 2) }
        .compositingGroup()
        .shadow(color: .black.opacity(ground.isDark ? 0.5 : 0.18), radius: 4, x: 2, y: 4)
        .accessibilityHidden(true)
        .task(id: Wants(squares: puzzle.tile?.squares, isDark: ground.isDark)) {
            guard let tile = puzzle.tile else { return }
            let (people, isFirst) = (FloorLook(ground).people, colours == nil)
            let made = await Task.detached { Self.draw(tile, people: people, clay: clay) }.value
            guard !Task.isCancelled else { return }
            withAnimation(isFirst ? .easeOut(duration: 0.2) : nil) { colours = made }
        }
    }

    private nonisolated static func draw(_ tile: CrewTile, people: [SIMD3<Float>], clay: Clay) -> CGImage? {
        let stone = FloorStone(number: tile.number, x: 0, y: 0, cols: tile.face.cols, rows: tile.face.rows)
        guard let puzzle = FloorPuzzle(tile, on: stone) else { return nil }
        let field = FloorPuzzle.field(puzzle.squares, cols: stone.cols, rows: stone.rows, people: people, side: side)
        let bare = SIMD3(Float(clay.clay.red), Float(clay.clay.green), Float(clay.clay.blue))
        let bytes = field.flatMap { point -> [UInt8] in
            let colour = SIMD3(point.x, point.y, point.z) * 255 * clay.much + bare * (1 - point.w * clay.much)
            return [UInt8(min(255, colour.x)), UInt8(min(255, colour.y)), UInt8(min(255, colour.z)), 255]
        }
        guard let data = CGDataProvider(data: Data(bytes) as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        return CGImage(
            width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4, space: space,
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: data, decode: nil,
            shouldInterpolate: true, intent: .defaultIntent)
    }
}
