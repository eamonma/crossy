// The Reactions page's stage (design/settings/UX.md, "Reactions"): a slice of the room's
// keyboard with the reaction key open, so the person edits the thing they will see. In a
// room the reaction key sits at the bottom left of the keys and its fan is the verb row
// re-dividing into five emoji keys (design/solve/UX.md, "The reaction key and its fan";
// ReactionKeyFan). The stage draws that open row and nothing else of the room: the
// letter row above it, quieted, says where it lives.
//
// Built from the room's own pieces: the frames are SolveLayout's (the reaction key and
// `fanSlots`, laid out for the stage's width the way the room lays them out for the
// screen's), every key wears the deck's glass (KeySurface on DeckKeyShape, one
// GlassEffectContainer at the deck's spacing), and the letter row is DeckLayout's. The
// selected emoji takes the room's hold-slide highlight (the ink coat and the 1.22 lift)
// plus an ink ring, so the replace target reads at a glance.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct ReactionsStage: View {
    let slots: [String]
    let selected: Int
    let saving: Bool
    let ground: GridGround
    let onSelect: (Int) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// The stage's width, read from layout; the first frame assumes a small phone.
    @State private var width: CGFloat = 340

    /// Space above the letter row and below the verb row, inside the stage's canvas.
    private static let pad: CGFloat = 14

    var body: some View {
        let layout = Self.layout(width: width)
        let shift = Self.pad - layout.letterRows[2].minY
        return container {
            ZStack(alignment: .topLeading) {
                Color.clear
                letterRow(layout: layout, shift: shift)
                reactionKey
                    .frame(width: layout.reactionKey.width, height: layout.reactionKey.height)
                    .position(x: layout.reactionKey.midX, y: layout.reactionKey.midY + shift)
                let keys = layout.fanSlots(count: slots.count)
                ForEach(Array(zip(slots.indices, keys)), id: \.0) { index, frame in
                    emojiKey(index: index, frame: frame)
                        .position(x: frame.midX, y: frame.midY + shift)
                }
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: Self.height(layout))
        .background(
            GeometryReader { geo in
                Color.clear
                    .onAppear { width = geo.size.width }
                    .onChange(of: geo.size.width) { _, new in width = new }
            }
        )
        .background(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(Color(rgb: ground.tokens.canvas)))
    }

    /// The room's layout at the stage's width: the stage is a phone-wide slice of the
    /// deck, so SolveLayout places its keys exactly as the room would, at the key
    /// height its device class gives that width.
    static func layout(width: CGFloat) -> SolveLayout {
        SolveLayout.make(
            screen: CGSize(width: max(width, 1), height: 844),
            safeArea: SolveSafeArea(top: 0, bottom: 0))
    }

    /// The stage's height: the letter row and the verb row on the layout's pitch.
    static func height(_ layout: SolveLayout) -> CGFloat {
        pad + layout.metrics.rowPitch + layout.metrics.keyHeight + pad
    }

    // MARK: - The pieces

    @ViewBuilder
    private func container<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        #if os(iOS)
            if #available(iOS 26.0, *) {
                GlassEffectContainer(spacing: DeckLayout.keySpacing) { content() }
            } else {
                content()
            }
        #else
            content()
        #endif
    }

    /// The third letter row (REBUS, Z to M, backspace), quieted: context, not a control.
    private func letterRow(layout: SolveLayout, shift: CGFloat) -> some View {
        let row = layout.letterRows[2]
        let deckWidth = row.width
        return HStack(spacing: DeckLayout.keySpacing) {
            ForEach(DeckLayout.keys(row: 2), id: \.self) { key in
                keyFace(key)
                    .frame(width: width(of: key, deckWidth: deckWidth), height: row.height)
                    .modifier(KeySurface(ground: ground, pressed: false))
            }
        }
        .frame(width: row.width, height: row.height)
        .position(x: row.midX, y: row.midY + shift)
        .accessibilityHidden(true)
    }

    private func width(of key: DeckKey, deckWidth: CGFloat) -> CGFloat {
        switch key {
        case .letter: return DeckLayout.keyWidth(deckWidth: deckWidth)
        case .backspace, .rebus: return DeckLayout.specialKeyWidth(deckWidth: deckWidth)
        }
    }

    @ViewBuilder
    private func keyFace(_ key: DeckKey) -> some View {
        let ink = Color(rgb: ground.tokens.ink).opacity(0.35)
        switch key {
        case .letter(let character):
            Text(String(character))
                .font(.system(size: 19, weight: Font.Weight(cssAxis: ground.glyphWeight)))
                .foregroundStyle(ink)
        case .backspace:
            Image(systemName: "delete.left")
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(ink)
        case .rebus:
            Text(verbatim: Copy.solve.rebus.legend)
                .textCase(.uppercase)
                .font(.system(size: 10, weight: .semibold))
                .tracking(0.8)
                .foregroundStyle(ink)
        }
    }

    /// The reaction key in its open face, as it stands while the fan is out.
    private var reactionKey: some View {
        Image(systemName: "face.smiling.inverse")
            .font(.system(size: 19, weight: .medium))
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .modifier(KeySurface(ground: ground, pressed: false))
            .accessibilityHidden(true)
    }

    private func emojiKey(index: Int, frame: CGRect) -> some View {
        let isSelected = index == selected
        let emoji = slots[index]
        let ink = Color(rgb: ground.tokens.ink)
        return Button {
            onSelect(index)
        } label: {
            ZStack {
                Text(verbatim: emoji)
                    .font(.system(size: 25))
                    .scaleEffect(isSelected && !reduceMotion ? 1.22 : 1)
                    .opacity(isSelected && saving ? 0.25 : 1)
                if isSelected && saving {
                    ProgressView().tint(ink)
                }
            }
            .frame(width: frame.width, height: frame.height)
            .background(
                DeckKeyShape.shape
                    .fill(ink.opacity(isSelected ? 0.10 : 0)))
            .overlay {
                if isSelected {
                    DeckKeyShape.shape.strokeBorder(ink, lineWidth: 2)
                }
            }
            .contentShape(DeckKeyShape.shape)
            .modifier(KeySurface(ground: ground, pressed: isSelected))
        }
        .buttonStyle(.plain)
        .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: isSelected)
        .accessibilityLabel(
            Text(verbatim: Copy.settings.reactions.position(position: index + 1, emoji: emoji)))
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}
