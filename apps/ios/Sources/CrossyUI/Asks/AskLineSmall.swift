// The line that says somebody asked, once the reader has gone on typing (design/solve/ASKING.md A25): whoever
// asked over the clue's tag, on a tile at the end of the clue bar. The bar's words keep clear of it, so it
// covers no letter, no clue and no key, and it is the far end of the bar from the keys.

import CrossyCopy
import CrossyDesign
import SwiftUI

extension AskWords {
    /// The first of the names, where there is no room for all of them.
    static func cut(_ names: String, to count: Int) -> String {
        guard names.count > count else { return names }
        return names.prefix(count).trimmingCharacters(in: .whitespaces) + "\u{2026}"
    }
}

/// Where the tile stands, from the bar's frame and its type alone.
struct AskLineTile: Equatable {
    static let inset: CGFloat = 5
    static let gap: CGFloat = 8
    static let face: CGFloat = 20
    /// A finger.
    static let narrowest: CGFloat = 46

    let slot: CGRect
    let width: CGFloat

    init(_ showing: AskLine.Showing, more: Int, slot: CGRect, type: SlotTypeScale) {
        self.slot = slot
        let faces = AskFaces.width(of: AskMark(people: showing.people), diameter: Self.face)
        var words = ClueSlotMeasure.labelWidth(showing.clue.tag, size: type.tag)
        if more > 0 {
            words += 4 + ClueSlotMeasure.labelWidth(Copy.room.overflow(count: more), size: type.tag)
        }
        width = max(Self.narrowest, ceil(max(faces, words)) + 12)
    }

    var frame: CGRect {
        CGRect(
            x: slot.maxX - Self.inset - width, y: slot.minY + Self.inset, width: width,
            height: slot.height - Self.inset * 2)
    }

    /// How much narrower the bar's words are, which have air of their own at the end.
    var reserve: CGFloat { slot.maxX - frame.minX + Self.gap - ClueSlotContent.horizontalPadding }
}

struct AskLineSmall: View {
    let showing: AskLine.Showing
    let more: Int
    let ground: GridGround
    let slotType: SlotTypeScale
    let size: CGSize
    let onOpen: () -> Void

    private var mark: AskMark { AskMark(people: showing.people) }

    var body: some View {
        Button(action: onOpen) {
            VStack(spacing: 2) {
                AskFaces(mark: mark, diameter: AskLineTile.face)
                HStack(spacing: 4) {
                    Text(verbatim: showing.clue.tag)
                        .tracking(ClueSlotMeasure.labelTracking)
                        .foregroundStyle(Color(rgb: ground.tokens.ink))
                    if more > 0 {
                        Text(verbatim: Copy.room.overflow(count: more))
                            .foregroundStyle(ground.crewQuiet)
                    }
                }
                .font(.system(size: slotType.tag, weight: .semibold))
                .monospacedDigit()
                .lineLimit(1)
                .fixedSize()
            }
            .frame(width: size.width, height: size.height)
            .background {
                RoundedRectangle(cornerRadius: ChromeLayout.clueSlotCornerRadius - AskLineTile.inset, style: .continuous)
                    .fill(Color(rgb: ground.tokens.ink).opacity(ground.isDark ? 0.14 : 0.08))
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .accessibilityLabel(
            Text(verbatim: Copy.asking.asked(names: mark.names, label: showing.clue.spokenName)))
    }
}
