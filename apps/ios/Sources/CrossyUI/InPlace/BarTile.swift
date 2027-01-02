// What is left of a line once its reader goes on solving (design/solve/ASKING.md A25, A27, FLARE.md F10): a tile at
// the end of the clue bar. It is whoever asked or called, over the clue's tag, or the way back, over the tag of the
// clue the reader left. The bar's words keep clear of it, so it covers no letter, no clue and no key, and it is the
// far end of the bar from the keys.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// What it says, and where it stands, from the bar's frame and its type alone.
struct BarTile: Equatable {
    enum Face: Equatable {
        case people([RosterMember])
        case back
    }

    static let inset: CGFloat = 5
    static let gap: CGFloat = 8
    static let face: CGFloat = 20
    /// A finger.
    static let narrowest: CGFloat = 46

    let face: Face
    let tag: String
    /// Other clues it stands for.
    let more: Int
    /// What a screen reader says of it.
    let label: String
    /// False where there is nothing to do: the reader is on the clue already.
    let leads: Bool
    let slot: CGRect
    let width: CGFloat

    init(
        _ face: Face, tag: String, more: Int = 0, label: String, leads: Bool = true, slot: CGRect, type: SlotTypeScale
    ) {
        (self.face, self.tag, self.more, self.label, self.leads) = (face, tag, more, label, leads)
        self.slot = slot
        var words = ClueSlotMeasure.labelWidth(tag, size: type.tag)
        if more > 0 {
            words += 4 + ClueSlotMeasure.labelWidth(Copy.room.overflow(count: more), size: type.tag)
        }
        let faces =
            switch face {
            case .people(let people): AskFaces.width(of: AskMark(people: people), diameter: Self.face)
            case .back: Self.face
            }
        width = max(Self.narrowest, ceil(max(faces, words)) + 12)
    }

    /// The way back to the clue the reader left. Nil where no clue is.
    static func back(to left: GridSelection, clues: ClueBook, slot: CGRect, type: SlotTypeScale) -> BarTile? {
        clues.clue(at: left.cell, isAcross: left.isAcross).map {
            BarTile(.back, tag: $0.tag, label: Copy.room.flare.back(label: $0.spokenName), slot: slot, type: type)
        }
    }

    var frame: CGRect {
        CGRect(
            x: slot.maxX - Self.inset - width, y: slot.minY + Self.inset, width: width,
            height: slot.height - Self.inset * 2)
    }

    /// How much narrower the bar's words are, which have air of their own at the end.
    var reserve: CGFloat { slot.maxX - frame.minX + Self.gap - ClueSlotContent.horizontalPadding }
}

struct BarTileView: View {
    let tile: BarTile
    let ground: GridGround
    let slotType: SlotTypeScale
    let onPress: () -> Void

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        Button(action: onPress) {
            VStack(spacing: 2) {
                face
                HStack(spacing: 4) {
                    Text(verbatim: tile.tag)
                        .tracking(ClueSlotMeasure.labelTracking)
                        .foregroundStyle(ink)
                    if tile.more > 0 {
                        Text(verbatim: Copy.room.overflow(count: tile.more))
                            .foregroundStyle(ground.crewQuiet)
                    }
                }
                .font(.system(size: slotType.tag, weight: .semibold))
                .monospacedDigit()
                .lineLimit(1)
                .fixedSize()
            }
            .frame(width: tile.frame.width, height: tile.frame.height)
            .background {
                RoundedRectangle(cornerRadius: ChromeLayout.clueSlotCornerRadius - BarTile.inset, style: .continuous)
                    .fill(ink.opacity(ground.isDark ? 0.14 : 0.08))
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .allowsHitTesting(tile.leads)
        .accessibilityRemoveTraits(tile.leads ? [] : .isButton)
        .accessibilityLabel(Text(verbatim: tile.label))
        .position(x: tile.frame.midX, y: tile.frame.midY)
    }

    @ViewBuilder private var face: some View {
        switch tile.face {
        case .people(let people): AskFaces(mark: AskMark(people: people), diameter: BarTile.face)
        case .back:
            Image(systemName: "arrow.uturn.backward")
                .font(.system(size: slotType.tag, weight: .semibold))
                .foregroundStyle(ink)
                .frame(height: BarTile.face)
        }
    }
}
