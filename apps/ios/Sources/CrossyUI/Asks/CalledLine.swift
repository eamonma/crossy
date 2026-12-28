// The room was called, and somebody of it is away (design/solve/ASKING.md A8). The caller's own line stays
// longer and has their faces under it, the most recently here first and as many as fit. Pressing one asks
// that person about the clue just called. Most people find out here that one person can be asked, so each
// face is a button with the whole name on it, under the menu's own words for it: without them the names
// read as whoever was called.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

struct CalledLine: View {
    let text: String
    let clue: ClueName
    let away: [RosterMember]
    let ground: GridGround
    /// A finger or the focus is on the line, or has gone from it.
    let onHeld: (Bool) -> Void
    let onAsk: (RosterMember) -> Void
    @AccessibilityFocusState private var focused: String?
    @GestureState private var isTouched = false

    private static let radius: CGFloat = 24

    var body: some View {
        VStack(spacing: 4) {
            Text(verbatim: text)
                .font(.subheadline.weight(.semibold))
                .multilineTextAlignment(.center)
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 10)
            VStack(spacing: 2) {
                Text(verbatim: Copy.asking.menu.people)
                    .font(.footnote)
                    .foregroundStyle(ground.crewQuiet)
                fitting
            }
        }
        .padding(.horizontal, 8)
        .padding(.top, 11)
        .padding(.bottom, 6)
        .modifier(NoticePaper(ground: ground, cornerRadius: Self.radius))
        .contentShape(RoundedRectangle(cornerRadius: Self.radius, style: .continuous))
        .simultaneousGesture(DragGesture(minimumDistance: 0).updating($isTouched) { _, on, _ in on = true })
        .onChange(of: isTouched) { _, on in onHeld(on || focused != nil) }
        .onChange(of: focused) { _, on in onHeld(on != nil || isTouched) }
        .accessibilityElement(children: .contain)
    }

    /// As many as fit on one line, and the last one alone however long the name.
    private var fitting: some View {
        ViewThatFits(in: .horizontal) {
            ForEach(Array((1...max(1, min(away.count, 4))).reversed()), id: \.self) { count in
                HStack(spacing: 2) { ForEach(away.prefix(count)) { face($0) } }
            }
        }
    }

    private func face(_ person: RosterMember) -> some View {
        Button { onAsk(person) } label: {
            HStack(spacing: 8) {
                RosterPuckView(member: person.atFullStrength, ground: ground, diameter: 30)
                Text(verbatim: AskWords.name(person.displayName))
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .lineLimit(1)
            }
            .padding(.leading, 5)
            .padding(.trailing, 13)
            .padding(.vertical, 5)
            .background(Color(rgb: ground.tokens.ink).opacity(0.08), in: Capsule())
            .padding(.vertical, 3)
            .padding(.horizontal, 2)
            .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .accessibilityFocused($focused, equals: person.userId)
        .accessibilityLabel(
            Text(
                verbatim: Copy.asking.menu.person(
                    name: AskWords.name(person.displayName), label: AskWords.label(clue))))
    }
}
