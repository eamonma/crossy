// Blank paper (docs/design/loading.md): how a list stands before its data lands. The real
// paper cards at true geometry, quiet blocks where the ink will go, and one slow sheen. The
// cards own their frames; this file owns only what fills a slot that has not arrived: the
// block, the sheen that crosses it, the line box a text bar sits in, and the one label the
// region speaks. Timing is Motion.Loading's, shared with web and Android.
//
// Bone, on both grounds. Studio presses its bone canvas a breath darker into the white
// card; Observatory lifts its bone ink to a low lamp over the dark card, never recessed,
// since a dark well on a dark card reads as a black square and the cells are not
// placeholders. Neither tone is a new hue: each is mixed from the ground's own tokens.

import CrossyDesign
import SwiftUI

/// The blank-paper tones for one ground, mixed from its surface tokens.
public struct BlankPaperTones: Hashable, Sendable {
    /// Where the ink will go.
    public let block: CrossyDesign.RGBColor
    /// The crest of the sheen as it crosses a block: lighter, never a shadow.
    public let sheen: CrossyDesign.RGBColor
}

extension GridGround {
    /// The blank-paper tones (BlankPaperToneTests holds the floors: a block reads on the
    /// card at 1.1 to 1.3:1, the sheen lifts it by 1.03 to 1.15:1).
    public var blankPaper: BlankPaperTones {
        let paper = tokens
        if isDark {
            // Observatory: #23262D on the dark card, 1.18:1; the sheen lifts it 5% toward the
            // bone. On a night dark enough that 5% would glint past 1.15:1 (Straw's olive card),
            // it eases back in half-percent steps until it is one slow sheen again.
            let block = paper.cell.mixed(toward: paper.ink, amount: 0.07)
            let sheen =
                stride(from: 0.05, through: 0.03, by: -0.005).lazy
                .map { block.mixed(toward: paper.ink, amount: $0) }
                .first { $0.contrast(with: block) <= 1.15 }
                ?? block.mixed(toward: paper.ink, amount: 0.03)
            return BlankPaperTones(block: block, sheen: sheen)
        } else {
            // Studio: #EEEDE8 on the white card, 1.17:1; the sheen crests at #F8F8F6.
            let block = paper.canvas.mixed(toward: paper.ink, amount: 0.02)
            return BlankPaperTones(
                block: block, sheen: block.mixed(toward: paper.cell, amount: 0.6))
        }
    }
}

/// The sheen's geometry: one band crossing the whole screen on one clock, so every block it
/// passes lights in turn, the way light crosses a sheet, rather than each block shimmering
/// on its own.
public enum BlankPaper {
    /// The band's width, a soft crest across about half a phone.
    public static let sheenWidth: CGFloat = 180
    /// Where the band's center ends a sweep: past the widest phone's edge by half a band.
    public static let sweepEnd: CGFloat = 440 + sheenWidth / 2

    /// The band's center in screen points at a moment. Every block reads the same clock, so
    /// the sweep is one sweep. Eased in and out over `Motion.Loading.sheenPeriod`.
    public static func sheenCenter(atSeconds seconds: Double) -> CGFloat {
        let period = Motion.Loading.sheenPeriod
        var phase = seconds.truncatingRemainder(dividingBy: period) / period
        if phase < 0 { phase += 1 }
        let eased = phase * phase * (3 - 2 * phase)
        let start = -sheenWidth / 2
        return start + (sweepEnd - start) * CGFloat(eased)
    }
}

/// One quiet block where ink will go, in any shape: a bar, a face, a dot, a capsule. It
/// waits `Motion.Loading.barDelay` and fades in over `barFade`, so a fast response never
/// flashes it, and the sheen crosses it unless Reduce Motion is on. Hidden from VoiceOver;
/// the region around it speaks once (`loadingRegion`).
public struct BlankBlock<S: Shape>: View {
    private let shape: S
    private let ground: GridGround
    @State private var shown = false

    public init(_ shape: S, ground: GridGround) {
        self.shape = shape
        self.ground = ground
    }

    public var body: some View {
        shape
            .fill(Color(rgb: ground.blankPaper.block))
            .blankSheen(in: shape, ground: ground)
            .opacity(shown ? 1 : 0)
            .task {
                try? await Task.sleep(for: .seconds(Motion.Loading.barDelay))
                guard !Task.isCancelled else { return }
                withAnimation(.easeOut(duration: Motion.Loading.barFade)) { shown = true }
            }
            .accessibilityHidden(true)
    }
}

extension View {
    /// The one sheen, clipped to `shape`: a soft band on the shared clock
    /// (`BlankPaper.sheenCenter`), placed by this view's position on screen. Reduce Motion
    /// cuts it and leaves the block still (rule 7).
    public func blankSheen<S: Shape>(in shape: S, ground: GridGround) -> some View {
        modifier(BlankSheen(shape: shape, ground: ground))
    }

    /// A list's loading region, announced once with the catalog's loading sentence; the
    /// blocks inside stay silent (rule 8).
    public func loadingRegion(_ label: String) -> some View {
        accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: label))
    }
}

private struct BlankSheen<S: Shape>: ViewModifier {
    let shape: S
    let ground: GridGround
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        if reduceMotion {
            content
        } else {
            content.overlay {
                GeometryReader { proxy in
                    let minX = proxy.frame(in: .global).minX
                    let crest = Color(rgb: ground.blankPaper.sheen)
                    TimelineView(.animation) { timeline in
                        let center = BlankPaper.sheenCenter(
                            atSeconds: timeline.date.timeIntervalSinceReferenceDate)
                        LinearGradient(
                            colors: [crest.opacity(0), crest, crest.opacity(0)],
                            startPoint: .leading, endPoint: .trailing
                        )
                        .frame(width: BlankPaper.sheenWidth, height: proxy.size.height)
                        .offset(x: center - BlankPaper.sheenWidth / 2 - minX)
                    }
                }
                .clipShape(shape)
                .allowsHitTesting(false)
            }
        }
    }
}

/// A card's line of type: its size and weight, shared by the loaded `Text` and the loading
/// bar, so the two cannot drift.
public struct CardLineStyle: Hashable, Sendable, CustomStringConvertible {
    public let size: CGFloat
    public let weight: Font.Weight

    public init(size: CGFloat, weight: Font.Weight) {
        self.size = size
        self.weight = weight
    }

    public var font: Font { .system(size: size, weight: weight) }

    public var description: String { "\(size)pt line" }

    /// Every card's headline: a room's name, a puzzle's title.
    public static let headline = CardLineStyle(size: 16, weight: .semibold)
    /// The quiet line under it: a puzzle title under a game name, an author.
    public static let subline = CardLineStyle(size: 13, weight: .regular)
    /// A live room row's headline, beside its face and above its people.
    public static let rowHeadline = CardLineStyle(size: 15, weight: .bold)
    /// A solved or ended room row's headline, one quiet line beside its face.
    public static let finishedRowHeadline = CardLineStyle(size: 15, weight: .medium)
}

/// One line of text that has not arrived (rule 3): a bar inside a box exactly one line of
/// the real type tall. The box is a real line box (a blank `Text` in the same font), never
/// a hand-measured height, so the loaded line lands on it to the point.
public struct BlankLine: View {
    private let style: CardLineStyle
    private let width: CGFloat
    private let ground: GridGround

    /// `width` is the bar's share of the line, 0 to 1.
    public init(_ style: CardLineStyle, width: CGFloat = 0.6, ground: GridGround) {
        self.style = style
        self.width = width
        self.ground = ground
    }

    public var body: some View {
        Text(verbatim: " ")
            .font(style.font)
            .lineLimit(1)
            .hidden()
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(alignment: .leading) {
                GeometryReader { proxy in
                    BlankBlock(
                        RoundedRectangle(cornerRadius: 3, style: .continuous), ground: ground
                    )
                    // The bar stands about cap height, centered in its box, the way a set
                    // line's ink sits inside its leading.
                    .frame(width: proxy.size.width * width, height: style.size * 0.75)
                    .frame(maxHeight: .infinity)
                }
            }
            .accessibilityHidden(true)
    }
}
