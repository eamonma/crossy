// The line (design/solve/FLARE.md F11, F12, F18): who is here and where, outside the board
// and the keys, moving nothing. On iOS the one place outside both on every phone is the clue
// slot, a constant frame (design/solve/UX.md, Home Row), so the line stands in the slot's
// frame for the flare's life the way a rebus entry does, and the clue returns when it goes.
// The slot is glass and the line is a message that passes, so the line brings its own paper.
// It is people moving under L3, not chrome: it arrives on its own, and leaves on its own.
//
// Two rows, set like the slot's own words: the callers' pucks and "Mara is here", then the
// clue's label and its text cut to one line. A tap goes there (F12); after going, the same
// line offers the way back. The close mark dismisses it on this screen only. VoiceOver
// reaches it right after the clue slot, with its action and Dismiss (F18).

import CrossyCopy
import CrossyDesign
import SwiftUI

@MainActor
struct FlareLineView: View {
    let line: FlareLine
    let ground: GridGround
    let slotType: SlotTypeScale
    let labelColumn: CGFloat
    let size: CGSize
    let onAction: () -> Void
    let onDismiss: () -> Void

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var quiet: Color { ground.crewQuiet }

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 8) {
                    pucks
                    Text(verbatim: line.here)
                        .font(.system(size: slotType.clue, weight: .semibold))
                        .foregroundStyle(ink)
                        .lineLimit(1)
                }
                where_
            }
            .padding(.leading, ClueSlotContent.horizontalPadding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
            .onTapGesture { if line.action != .none { onAction() } }
            dismiss
        }
        .frame(width: size.width, height: size.height)
        .background {
            // Touches beside the words still reach the slot.
            Color.clear.modifier(
                NoticePaper(ground: ground, cornerRadius: ChromeLayout.clueSlotCornerRadius)
            )
            .allowsHitTesting(false)
        }
        // One element after the clue slot (F18): the announcement's whole sentence as its
        // label, the go or the way back as its action, and Dismiss.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: line.announcement))
        .accessibilityHint(Text(verbatim: line.actionLabel ?? ""))
        .accessibilityAddTraits(line.action == .none ? [] : .isButton)
        .modifier(LineAction(label: line.actionLabel, perform: onAction))
        .accessibilityAction(named: Text(verbatim: Copy.room.flare.dismiss)) { onDismiss() }
    }

    /// The second row: the clue's label and text, or after going, the way back.
    @ViewBuilder
    private var where_: some View {
        if case .back = line.action, let label = line.actionLabel {
            HStack(spacing: 6) {
                Image(systemName: "arrow.uturn.backward")
                    .font(.system(size: slotType.tag, weight: .semibold))
                Text(verbatim: label)
                    .font(.system(size: slotType.clue, weight: .medium))
                    .lineLimit(1)
            }
            .foregroundStyle(ink)
        } else {
            HStack(spacing: 0) {
                Text(verbatim: line.tag)
                    .font(.system(size: slotType.tag, weight: .semibold))
                    .tracking(ClueSlotMeasure.labelTracking)
                    .monospacedDigit()
                    .foregroundStyle(quiet)
                    .frame(width: labelColumn, alignment: .leading)
                Text(verbatim: line.clue)
                    .font(.system(size: slotType.clue, weight: .medium))
                    .foregroundStyle(ink)
                    .lineLimit(1)
                    .truncationMode(.tail)
                if case .go = line.action {
                    Image(systemName: "arrow.right")
                        .font(.system(size: slotType.tag, weight: .semibold))
                        .foregroundStyle(quiet)
                        .padding(.leading, 6)
                }
            }
        }
    }

    /// Everyone calling, their pucks overlapping a little, oldest under newest.
    private var pucks: some View {
        let diameter = (slotType.clue * 1.25).rounded()
        let shown = Array(line.callers.suffix(3))
        return ZStack(alignment: .leading) {
            ForEach(Array(shown.enumerated()), id: \.element.userId) { index, caller in
                FlareLinePuck(caller: caller, ground: ground, diameter: diameter)
                    .offset(x: CGFloat(index) * diameter * 0.62)
            }
        }
        .frame(
            width: diameter + CGFloat(max(0, shown.count - 1)) * diameter * 0.62,
            height: diameter, alignment: .leading)
    }

    /// The close mark: small, quiet, a full touch target.
    private var dismiss: some View {
        Button(action: onDismiss) {
            Image(systemName: "xmark")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(quiet)
                .frame(width: 44, height: max(44, size.height))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

}

/// One caller's puck: their initial on their colour, and their picture over it once the room's cache has it
/// (PROTOCOL.md §4), inside a rim of that colour.
private struct FlareLinePuck: View {
    let caller: FlareLine.Puck
    let ground: GridGround
    let diameter: CGFloat
    @Environment(\.avatarImageCache) private var cache

    private static let edge: CGFloat = 1.5

    var body: some View {
        let color = ground.rosterColor(caller.identity)
        ZStack {
            Circle().fill(Color(rgb: color))
            Text(verbatim: caller.initial)
                .font(.system(size: diameter * 0.52, weight: .bold))
                .foregroundStyle(Color(rgb: FlarePaint.glyph(on: color, ground: ground)))
            if let url = caller.avatarUrl, let picture = cache?.image(for: url) {
                // The paper edge lies wholly inside this puck and half inside the roster's, so the picture
                // gives up that half too and as much of the colour shows on both.
                let side = diameter - PersonRim.width(diameter) * 2 - Self.edge
                picture.resizable().scaledToFill().frame(width: side, height: side).clipShape(Circle())
            }
        }
        .frame(width: diameter, height: diameter)
        .overlay(Circle().strokeBorder(Color(rgb: ground.board.cell), lineWidth: Self.edge))
        .task(id: caller.avatarUrl) { if let url = caller.avatarUrl { cache?.load(url) } }
    }
}

/// The line's default action for assistive tech: go, or back; none when the word is already
/// the viewer's.
private struct LineAction: ViewModifier {
    let label: String?
    let perform: () -> Void

    func body(content: Content) -> some View {
        if let label {
            content
                .accessibilityAction { perform() }
                .accessibilityAction(named: Text(verbatim: label)) { perform() }
        } else {
            content
        }
    }
}
