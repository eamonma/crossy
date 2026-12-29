// Whoever is pressed round the board, in the clue's place: who they are, their colour and how many squares
// are theirs, with Go to, and Remove for the host. Your own says your colour, or why there is none to
// change to. The clue comes back under it as they are let go of. It is a message that passes, so it is
// solid paper (NoticePaper) and never glass.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct AroundLine: View {
    let person: RosterMember
    let isSelf: Bool
    /// Somebody of the crew who has not come into the room.
    var isToCome = false
    let squares: Int
    /// The puzzle is solved, so its colours are settled and there is no square to go to.
    var isOver = false
    /// What is said of your own colour (YourColour.says).
    let yours: String
    let ground: GridGround
    let slotType: SlotTypeScale
    let size: CGSize
    /// Nil where they have no square to go to.
    let goTo: (() -> Void)?
    /// The host's, and nobody else's.
    let remove: (() -> Void)?
    /// For somebody watching who can come in.
    let joinIn: (() -> Void)?

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    private var slot: Int {
        IdentityRoster.slot(forWireColor: person.wireColor) ?? IdentityRoster.slot(for: person.userId)
    }
    private var title: String {
        if isSelf { return isOver ? Copy.room.you : Copy.room.around.yourColour }
        return person.displayName.isEmpty ? Copy.common.someone : person.displayName
    }

    private var facts: [String] {
        let count = squares > 0 ? [Copy.room.around.squares(count: squares)] : []
        guard !isSelf else { return isOver ? [ColourWords.title(slot)] + count : [yours] }
        return [isToCome ? Copy.room.around.toCome : RosterList.stateWord(person), ColourWords.title(slot)].compactMap { $0 } + count
    }

    var body: some View {
        HStack(spacing: 10) {
            RosterPuckView(member: person, ground: ground, diameter: 34)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: title)
                    .font(.system(size: slotType.clue, weight: .semibold))
                    .foregroundStyle(ink)
                    .lineLimit(1)
                Text(verbatim: facts.joined(separator: "  "))
                    .font(.system(size: slotType.tag, weight: .medium))
                    .foregroundStyle(ground.crewQuiet)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
                    .contentTransition(.opacity)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            if let goTo { button(Copy.room.roster.goTo, goTo) }
            if let remove { button(Copy.room.roster.remove.action, remove) }
            if let joinIn { button(Copy.room.spectator.joinIn, joinIn) }
        }
        .padding(.leading, 12)
        .padding(.trailing, 10)
        .frame(width: size.width, height: size.height)
        .modifier(NoticePaper(ground: ground, cornerRadius: ChromeLayout.clueSlotCornerRadius))
        .animation(.easeOut(duration: 0.18), value: facts)
    }

    private func button(_ title: String, _ act: @escaping () -> Void) -> some View {
        Button(action: act) {
            Text(verbatim: title)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .foregroundStyle(ink)
                .padding(.horizontal, 12)
                .frame(minHeight: 34)
                .background(ink.opacity(0.08), in: Capsule())
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .fixedSize()
    }
}
