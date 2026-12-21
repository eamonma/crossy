// The rebus lens (design/solve/REBUS.md R6 to R9, R18, R25 to R28; apps/ios/DESIGN.md §4): a
// small card of clear glass standing beside the composing square, off the word being solved,
// ringed in the same colour as the ring its square wears so the eye ties the two. Its letters are
// a fixed size for the board, about 0.62 of a square on screen, so they read at a glance while
// the square beneath shows how they will rest (R7). It types nothing itself: keys reach the
// selection model as every other key does, and the lens only shows the entry.
//
// The board draws it in its own overlay, where the grid camera is, so it stands against its
// square's on-screen rect however the board is zoomed or panned (RebusLensPlacement). Nothing
// else on the screen moves for it (R8). It rises from its square and settles back into it; under
// Reduce Motion it fades in place and never shakes, and the caret holds still (R28). Clear glass
// on iOS 26 over a veil of the board's paper, so the letters keep their contrast over a busy
// lattice; below 26, under Reduce Transparency or under Increase Contrast, solid paper.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// What the board needs to stand a lens, supplied by the room.
public struct RebusLensInput {
    public let entry: RebusEntry
    /// Pencil mode: the entry shows in graphite, as it will be written (R7, R11).
    public let pencil: Bool
    /// The first-time line (R25).
    public let hint: Bool
    /// The model's refusal count (R9): a bump shakes the row and shows the cap's line.
    public let refusals: Int
    /// A tap on the lens: keep the value and add to it (R18).
    public let onKeep: () -> Void
    /// The lens's one accessibility action: write the entry, as Done does (R27).
    public let onDone: () -> Void

    public init(
        entry: RebusEntry, pencil: Bool, hint: Bool, refusals: Int,
        onKeep: @escaping () -> Void, onDone: @escaping () -> Void
    ) {
        self.entry = entry
        self.pencil = pencil
        self.hint = hint
        self.refusals = refusals
        self.onKeep = onKeep
        self.onDone = onDone
    }
}

/// The lens placed against its square, in the board's viewport. The board inserts it while an
/// entry is open and removes it when the entry closes; the layer carries the rise and settle.
struct RebusLensLayer: View {
    let input: RebusLensInput?
    let puzzle: GridPuzzle
    let camera: GridCamera
    let isAcross: Bool
    let viewport: CGSize
    let occlusion: GridOcclusion
    let ground: GridGround
    /// The ring the composing square wears, in the cursor's colour (GridFrame.cursorRim).
    let ring: CrossyDesign.RGBColor
    /// The cursor's tint, for the selected value's wash.
    let tint: CrossyDesign.RGBColor

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            if let input {
                let square = Self.squareRect(input.entry.cell, puzzle: puzzle, camera: camera)
                let placement = RebusLensPlacement.place(
                    cols: puzzle.cols, rows: puzzle.rows, cell: input.entry.cell,
                    isAcross: isAcross)
                RebusLensLayout(square: square, placement: placement, bounds: bounds) {
                    RebusLensCard(
                        input: input, ground: ground, ring: ring, tint: tint,
                        typeSize: RebusLensPlacement.typeSize(squarePoints: square.width))
                        .transition(
                            reduceMotion
                                ? AnyTransition.opacity
                                : AnyTransition.scale(scale: 0.4, anchor: Self.anchor(placement))
                                    .combined(with: .opacity))
                }
            }
        }
        .frame(width: viewport.width, height: viewport.height)
        .animation(
            reduceMotion ? .easeOut(duration: 0.12) : .crossyChrome, value: input?.entry.cell)
    }

    /// The board's visible window: the viewport less the standing chrome over it.
    private var bounds: CGRect {
        CGRect(
            x: 0, y: occlusion.top, width: viewport.width,
            height: occlusion.windowHeight(of: viewport))
    }

    /// A square's rect in the viewport, through the camera.
    static func squareRect(_ cell: Int, puzzle: GridPuzzle, camera: GridCamera) -> CGRect {
        let rect = GridModule.cellRect(cell, cols: puzzle.cols)
        return CGRect(
            x: rect.minX * camera.scale + camera.offset.x,
            y: rect.minY * camera.scale + camera.offset.y,
            width: rect.width * camera.scale, height: rect.height * camera.scale)
    }

    /// The point of the lens nearest its square, so it rises from the square and settles back.
    static func anchor(_ placement: RebusLensPlacement) -> UnitPoint {
        let along: CGFloat
        switch placement.align {
        case .start: along = 0.1
        case .center: along = 0.5
        case .end: along = 0.9
        }
        switch placement.side {
        case .above: return UnitPoint(x: along, y: 1)
        case .below: return UnitPoint(x: along, y: 0)
        case .left: return UnitPoint(x: 1, y: along)
        case .right: return UnitPoint(x: 0, y: along)
        }
    }
}

/// Places the lens at its ideal size beside its square (RebusLensPlacement.frame).
struct RebusLensLayout: Layout {
    let square: CGRect
    let placement: RebusLensPlacement
    let bounds: CGRect

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions()
    }

    func placeSubviews(
        in rect: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
    ) {
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            let frame = RebusLensPlacement.frame(
                square: square, lens: size, placement: placement, bounds: bounds)
            subview.place(
                at: CGPoint(x: rect.minX + frame.minX, y: rect.minY + frame.minY),
                anchor: .topLeading, proposal: ProposedViewSize(size))
        }
    }
}

/// The lens itself: the entry's letters with a caret, the placeholder when it is empty, and one
/// line under them when it has something to teach (R25) or refuse (R9).
struct RebusLensCard: View {
    let input: RebusLensInput
    let ground: GridGround
    let ring: CrossyDesign.RGBColor
    let tint: CrossyDesign.RGBColor
    let typeSize: CGFloat

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast
    /// The refusal count when this entry opened: the cap's line shows only for this entry's own.
    @State private var refusalsAtOpen: Int?

    static let cornerRadius: CGFloat = 12
    /// The first-time line's measure: one short sentence on two lines at most.
    static let lineWidth: CGFloat = 214

    private var entry: RebusEntry { input.entry }
    private var atCap: Bool { entry.letters.count >= RebusEntry.cap }
    private var refused: Bool { atCap && input.refusals > (refusalsAtOpen ?? input.refusals) }

    private var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: Self.cornerRadius, style: .continuous)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            row
                .modifier(RebusShake(trigger: input.refusals, still: reduceMotion))
            if let line = line {
                Text(verbatim: line)
                    .font(.footnote)
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(width: Self.lineWidth, alignment: .leading)
                    .padding(.top, 8)
                    .padding(.bottom, 10)
                    .overlay(alignment: .top) {
                        Rectangle()
                            .fill(Color(rgb: ground.board.gridLine).opacity(0.6))
                            .frame(height: 1)
                    }
            }
        }
        .padding(.horizontal, 12)
        .frame(minWidth: 44, alignment: .leading)
        .modifier(RebusLensMaterial(shape: shape, ground: ground, solid: solid))
        .overlay(shape.strokeBorder(Color(rgb: ring), lineWidth: 2))
        .contentShape(shape)
        .onTapGesture { input.onKeep() }
        .onAppear { if refusalsAtOpen == nil { refusalsAtOpen = input.refusals } }
        .sensoryFeedback(.error, trigger: input.refusals)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: ClueSpeech.rebusLensLabel))
        .accessibilityValue(Text(verbatim: ClueSpeech.rebusValue(buffer: entry.letters)))
        .accessibilityAction(named: Text(verbatim: ClueSpeech.rebusDoneAction)) { input.onDone() }
        .accessibilitySortPriority(-1)
    }

    /// Solid paper below iOS 26, under Reduce Transparency and under Increase Contrast.
    private var solid: Bool {
        let material = KeyMaterial.resolve(
            reduceTransparency: reduceTransparency,
            increasedContrast: colorSchemeContrast == .increased || ground.increasedContrast,
            glassAvailable: KeySurface.fusesGlass)
        return material != .glass
    }

    /// The cap's line while refusing, else the first-time line while it shows.
    private var line: String? {
        if refused { return ClueSpeech.rebusFull }
        return input.hint ? ClueSpeech.rebusHint : nil
    }

    private var letterColor: Color {
        Color(rgb: input.pencil ? ground.board.graphite : ground.tokens.ink)
    }

    private var letterWeight: Font.Weight {
        Font.Weight(cssAxis: input.pencil ? ground.pencilGlyphWeight : ground.glyphWeight)
    }

    private var row: some View {
        HStack(spacing: 0) {
            if entry.letters.isEmpty {
                caret
                    .padding(.trailing, 4)
                Text(verbatim: Copy.solve.rebus.placeholder)
                    .font(.system(size: typeSize * 0.62, weight: .regular))
                    .foregroundStyle(Color(rgb: ground.tokens.number))
            } else {
                Text(verbatim: entry.letters)
                    .font(.system(size: typeSize, weight: letterWeight))
                    .tracking(typeSize * RebusFace.trackingEms)
                    .monospacedDigit()
                    .foregroundStyle(letterColor)
                    .padding(.horizontal, entry.selected ? 2 : 0)
                    .background {
                        if entry.selected {
                            RoundedRectangle(cornerRadius: 3, style: .continuous)
                                .fill(Color(rgb: tint).opacity(0.28))
                        }
                    }
                if !entry.selected && !atCap {
                    caret
                        .padding(.leading, 2)
                }
            }
        }
        .lineLimit(1)
        .fixedSize()
        .frame(minHeight: 44)
    }

    /// The caret: the ring's colour, blinking unless Reduce Motion holds it still (R28).
    private var caret: some View {
        TimelineView(.periodic(from: .now, by: 0.5)) { context in
            let on =
                reduceMotion
                || Int(context.date.timeIntervalSinceReferenceDate * 2).isMultiple(of: 2)
            RoundedRectangle(cornerRadius: 1)
                .fill(Color(rgb: ring))
                .frame(width: 2, height: typeSize * 0.86)
                .opacity(on ? 1 : 0)
        }
        .frame(width: 2, height: typeSize * 0.86)
    }
}

/// Clear glass over a paper veil on iOS 26; solid paper otherwise.
private struct RebusLensMaterial: ViewModifier {
    let shape: RoundedRectangle
    let ground: GridGround
    let solid: Bool

    func body(content: Content) -> some View {
        let paper = Color(rgb: ground.board.cell)
        #if os(iOS)
            if #available(iOS 26.0, *), !solid {
                content
                    .background(shape.fill(paper.opacity(0.72)))
                    .glassEffect(.clear, in: shape)
                    .shadow(color: .black.opacity(0.14), radius: 12, y: 4)
            } else {
                fallback(content, paper: paper)
            }
        #else
            fallback(content, paper: paper)
        #endif
    }

    private func fallback(_ content: Content, paper: Color) -> some View {
        content
            .background(shape.fill(paper))
            .shadow(color: .black.opacity(0.16), radius: 12, y: 4)
    }
}

/// The cap's refusal (R9): the row shakes its head once. Still under Reduce Motion.
private struct RebusShake: ViewModifier {
    let trigger: Int
    let still: Bool

    func body(content: Content) -> some View {
        if still {
            content
        } else {
            content.keyframeAnimator(initialValue: CGFloat(0), trigger: trigger) { view, x in
                view.offset(x: x)
            } keyframes: { _ in
                KeyframeTrack {
                    LinearKeyframe(0, duration: 0.01)
                    CubicKeyframe(-5, duration: 0.05)
                    CubicKeyframe(5, duration: 0.07)
                    CubicKeyframe(-3, duration: 0.06)
                    CubicKeyframe(0, duration: 0.05)
                }
            }
        }
    }
}
