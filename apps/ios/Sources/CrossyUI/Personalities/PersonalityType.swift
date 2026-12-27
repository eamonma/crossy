// The sentence set in type: each person's part washed in their board colour, as the squares they
// placed are, and pressed where it is drawn. The words are one Text, so a part runs on over a line end
// as prose does; the text renderer paints the wash behind each run, and the same layout says where a
// finger and a screen reader find the part.

import CrossyDesign
import SwiftUI

/// A stretch of type.
struct PersonalityRun: Equatable {
    var text: String
    /// Drawn as a symbol in place of the text.
    var symbol: String? = nil
    var target: PersonalityTarget.Kind? = nil
    var wash: CrossyDesign.RGBColor? = nil
    var ink: Color
    var weight: Font.Weight = .semibold
    /// The size of this run where it is not the text's own.
    var size: CGFloat? = nil
}

/// What a screen reader has at a part.
struct PersonalityVoice: Equatable {
    let label: String
    var hint: String? = nil
    var isSelected = false
}

/// Where the parts stand, in `PersonalityType.space`.
struct PersonalityTargetsKey: PreferenceKey {
    static let defaultValue: [PersonalityTarget.Kind: [CGRect]] = [:]
    static func reduce(
        value: inout [PersonalityTarget.Kind: [CGRect]], nextValue: () -> [PersonalityTarget.Kind: [CGRect]]
    ) {
        value.merge(nextValue()) { $0 + $1 }
    }
}

struct PersonalityType: View {
    /// The space the parts are found in: whoever reads a press names itself this.
    nonisolated static let space = "personalities"

    let runs: [PersonalityRun]
    let size: CGFloat
    let spacing: CGFloat
    /// The part under a finger.
    var touched: PersonalityTarget.Kind? = nil
    /// Nil where the words are only measured: nothing is reported and nothing is read out.
    var voice: ((PersonalityTarget.Kind) -> PersonalityVoice)? = nil
    var press: ((PersonalityTarget.Kind) -> Void)? = nil
    var focus: AccessibilityFocusState<TailFocus?>.Binding? = nil

    private var washes: [PersonalityTarget.Kind: CrossyDesign.RGBColor] {
        var out: [PersonalityTarget.Kind: CrossyDesign.RGBColor] = [:]
        for run in runs { if let target = run.target, let wash = run.wash { out[target] = wash } }
        return out
    }

    private var text: Text {
        runs.reduce(Text(verbatim: "")) { out, run in
            var piece = run.symbol.map { Text(Image(systemName: $0)) } ?? Text(verbatim: run.text)
            piece = piece.font(.system(size: run.size ?? size, weight: run.weight)).foregroundStyle(run.ink)
            if #available(macOS 15, iOS 18, *), let target = run.target {
                piece = piece.customAttribute(PersonalityMark(target: target))
            }
            return Text("\(out)\(piece)")
        }
    }

    var body: some View {
        let set = text
            .tracking(EndgameType.tracking(size))
            .lineSpacing(spacing)
            .fixedSize(horizontal: false, vertical: true)
            // Read by its parts, below, never as one run of words.
            .accessibilityHidden(true)
        if #available(macOS 15, iOS 18, *) {
            set
                .textRenderer(PersonalityRenderer(washes: washes, touched: touched, ink: runs.first?.ink ?? .primary))
                .overlayPreferenceValue(Text.LayoutKey.self) { layouts in
                    if voice != nil {
                        GeometryReader { proxy in found(in: layouts, proxy) }
                    }
                }
        } else {
            set
        }
    }

    @available(macOS 15, iOS 18, *)
    private func found(in layouts: Text.LayoutKey.Value, _ proxy: GeometryProxy) -> some View {
        let frame = proxy.frame(in: .named(Self.space))
        var local: [PersonalityTarget.Kind: [CGRect]] = [:]
        for layout in layouts {
            let origin = proxy[layout.origin]
            for (target, rect) in PersonalityRenderer.spans(layout.layout) {
                local[target, default: []].append(rect.offsetBy(dx: origin.x, dy: origin.y))
            }
        }
        let order = runs.compactMap(\.target).reduce(into: [PersonalityTarget.Kind]()) {
            if !$0.contains($1) { $0.append($1) }
        }
        return ZStack(alignment: .topLeading) {
            Color.clear
            ForEach(order, id: \.self) { target in
                if let rects = local[target], let voice = voice?(target) {
                    let box = rects.dropFirst().reduce(rects[0]) { $0.union($1) }
                    Color.clear
                        .frame(width: box.width, height: box.height)
                        .accessibilityElement()
                        .accessibilityLabel(Text(verbatim: voice.label))
                        .accessibilityHint(Text(verbatim: voice.hint ?? ""))
                        .accessibilityAddTraits(voice.isSelected ? [.isButton, .isSelected] : .isButton)
                        .accessibilityAction { press?(target) }
                        .tailFocus(focus, at: .word(target))
                        .offset(x: box.minX, y: box.minY)
                }
            }
        }
        // The page's one gesture reads a press (EndgamePaperForm), so nothing here takes it.
        .allowsHitTesting(false)
        .preference(
            key: PersonalityTargetsKey.self,
            value: local.mapValues { $0.map { $0.offsetBy(dx: frame.minX, dy: frame.minY) } })
    }
}

@available(macOS 15, iOS 18, *)
private struct PersonalityMark: TextAttribute {
    let target: PersonalityTarget.Kind
}

/// Paints the wash behind each part, then the words.
@available(macOS 15, iOS 18, *)
private struct PersonalityRenderer: TextRenderer {
    let washes: [PersonalityTarget.Kind: CrossyDesign.RGBColor]
    let touched: PersonalityTarget.Kind?
    let ink: Color

    /// The wash stands out past the words by this, and is drawn past the text's own frame.
    static let bleed: CGFloat = 3
    var displayPadding: EdgeInsets {
        EdgeInsets(top: Self.bleed, leading: Self.bleed + 1, bottom: Self.bleed, trailing: Self.bleed + 1)
    }

    /// Each part's stretch of each line.
    static func spans(_ layout: Text.Layout) -> [(PersonalityTarget.Kind, CGRect)] {
        layout.flatMap { line -> [(PersonalityTarget.Kind, CGRect)] in
            var out: [(PersonalityTarget.Kind, CGRect)] = []
            for run in line {
                guard let target = run[PersonalityMark.self]?.target else { continue }
                let rect = run.typographicBounds.rect
                if let last = out.last, last.0 == target {
                    out[out.count - 1].1 = last.1.union(rect)
                } else {
                    out.append((target, rect))
                }
            }
            return out
        }
    }

    func draw(layout: Text.Layout, in context: inout GraphicsContext) {
        for (target, rect) in Self.spans(layout) {
            let box = CGRect(
                x: rect.minX - Self.bleed, y: rect.minY - 1, width: rect.width + Self.bleed + 1.5,
                height: rect.height + 2)
            let path = Path(roundedRect: box, cornerRadius: 4, style: .continuous)
            if let wash = washes[target] { context.fill(path, with: .color(Color(rgb: wash))) }
            if touched == target { context.fill(path, with: .color(ink.opacity(0.1))) }
        }
        for line in layout { context.draw(line) }
    }
}
