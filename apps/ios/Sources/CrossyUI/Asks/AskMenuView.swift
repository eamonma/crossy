// The menu of a held clue (design/solve/ASKING.md A1, A3). The clue opens where it lies: its words stay
// under the finger and the people come out beneath them, over the keys, so the board stays in sight while
// somebody is chosen. Not the system's own menu, which draws a person as a small icon beside a line of text,
// lifts the clue off the page and dims the board that the choice is about. Everything the system's does with
// a hand is kept: the length of the hold, the knock, sliding on to an item and letting go there, a press
// outside to be rid of it. The paper is NoticePaper's, since faces have to keep their colours.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct AskMenuView: View {
    let menu: AskMenuModel
    let showing: AskMenuModel.Showing
    let people: AskPeople
    /// The reader's own face, which is the call button's (FLARE.md F1). Nil before the room knows them.
    let own: FlareCallFace?
    let ground: GridGround
    /// The width of what was held, and the part of the screen the menu may stand in.
    let width: CGFloat
    let room: CGRect
    let onChoose: (AskMenuItem) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isOpen = false
    /// How far below the menu's own top the clue was held.
    @State private var opensFrom: CGFloat?
    @AccessibilityFocusState private var isRead: Bool

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.black.opacity(isOpen ? (ground.isDark ? 0.28 : 0.1) : 0)
                .contentShape(Rectangle())
                .onTapGesture { menu.close() }
                .accessibilityHidden(true)
            AskMenuStand(held: showing.at, width: width, room: room) { card }
        }
        .onAppear { isRead = true }
        // Once the menu knows where it stands, it knows where the clue was: a frame after it is laid out.
        .task(id: opensFrom != nil) {
            guard opensFrom != nil else { return }
            withAnimation(reduceMotion ? nil : .spring(response: 0.34, dampingFraction: 0.86)) { isOpen = true }
        }
    }

    private var card: some View {
        AskMenuCard(
            menu: menu, clue: showing.clue, people: people, own: own, ground: ground, isRead: $isRead,
            onChoose: onChoose
        )
        .modifier(
            OpensFromClue(from: opensFrom ?? 0, height: showing.height, ground: ground, amount: isOpen ? 1 : 0))
        .onGeometryChange(for: CGFloat.self) { $0.frame(in: .named(ChromeLayout.roomSpace)).minY } action: {
            if opensFrom == nil { opensFrom = max(0, showing.at.y - $0) }
        }
        .opacity(opensFrom == nil ? 0 : 1)
        // Whatever stands behind is not there for VoiceOver until the menu has gone.
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape) { menu.close() }
    }

}

/// The paper opening out of the clue, and the clue's words riding up with it where the menu has to move up:
/// one number, so neither is ever ahead of the other.
private struct OpensFromClue: ViewModifier, Animatable {
    let from: CGFloat
    let height: CGFloat
    let ground: GridGround
    var amount: CGFloat

    nonisolated var animatableData: CGFloat {
        get { amount }
        set { amount = newValue }
    }

    func body(content: Content) -> some View {
        let outline = OpeningClue(from: from, height: height, amount: amount)
        content
            .offset(y: from * (1 - amount))
            .clipShape(outline)
            .background { AskMenuPaper(shape: outline, ground: ground) }
    }
}

/// The menu's outline from the clue it opens out of to its whole self.
struct OpeningClue: Shape {
    let from: CGFloat
    let height: CGFloat
    var amount: CGFloat

    var animatableData: CGFloat {
        get { amount }
        set { amount = newValue }
    }

    func path(in rect: CGRect) -> Path {
        let top = from * (1 - amount)
        let tall = height + (rect.height - height) * amount
        let shown = CGRect(x: rect.minX, y: rect.minY + top, width: rect.width, height: max(1, tall))
        let radius = min(ChromeLayout.panelCornerRadius, shown.height / 2)
        return Path(roundedRect: shown, cornerRadius: radius, style: .continuous)
    }
}

private struct AskMenuPaper: View {
    let shape: OpeningClue
    let ground: GridGround

    var body: some View {
        shape.fill(Color(rgb: ground.noticeFill))
            .overlay { shape.stroke(Color(rgb: ground.noticeEdge).opacity(0.6), lineWidth: 0.5) }
            .shadow(color: .black.opacity(ground.isDark ? 0.5 : 0.2), radius: 24, y: 10)
    }
}

/// Stands its one view where AskMenuPlace says, at the height the view wants.
private struct AskMenuStand: Layout {
    let held: CGPoint
    let width: CGFloat
    let room: CGRect

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions(by: room.size)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let card = subviews.first else { return }
        let offered = AskMenuPlace.offered(width: width, in: room)
        let size = card.sizeThatFits(ProposedViewSize(offered))
        let frame = AskMenuPlace.frame(held: held, size: size, in: room)
        card.place(
            at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
            proposal: ProposedViewSize(size))
    }
}

// MARK: - What is on it

struct AskMenuCard: View {
    let menu: AskMenuModel
    let clue: ClueEntry
    let people: AskPeople
    let own: FlareCallFace?
    let ground: GridGround
    let isRead: AccessibilityFocusState<Bool>.Binding
    let onChoose: (AskMenuItem) -> Void

    var body: some View {
        ViewThatFits(in: .vertical) {
            page
            ScrollView { page }.scrollIndicators(.hidden)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private var page: some View {
        if menu.showsCrews {
            crewsPage
        } else {
            menuPage
        }
    }

    private var menuPage: some View {
        VStack(alignment: .leading, spacing: 0) {
            AskMenuHeading(clue: clue, ground: ground).accessibilityFocused(isRead)
            if people.everyone {
                rule
                AskEveryoneRow(menu: menu, own: own, ground: ground) { onChoose(.everyone) }
            }
            if !people.room.isEmpty {
                rule
                AskMenuTitle(text: Copy.asking.menu.people, ground: ground)
                faces(people.room)
            }
            if !people.crews.isEmpty {
                rule
                AskCrewsRow(menu: menu, ground: ground) { onChoose(.crews) }
            }
        }
        .padding(.bottom, people.crews.isEmpty ? 8 : 0)
    }

    private var crewsPage: some View {
        VStack(alignment: .leading, spacing: 0) {
            AskBackRow(menu: menu, title: Copy.asking.menu.ask(label: clue.spokenName), ground: ground) {
                onChoose(.back)
            }
            faces(people.crews)
            Text(verbatim: Copy.asking.crews.note)
                .font(.footnote)
                .foregroundStyle(ground.crewQuiet)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 18)
                .padding(.top, 2)
                .padding(.bottom, 16)
        }
    }

    private func faces(_ people: [RosterMember]) -> some View {
        AskPeopleGrid(menu: menu, people: people, label: clue.spokenName, ground: ground) {
            onChoose(.person($0))
        }
    }

    private var rule: some View {
        Rectangle().fill(Color(rgb: ground.tokens.ink).opacity(0.09)).frame(height: 1)
    }
}

/// The clue's name and its words, in full (A1).
private struct AskMenuHeading: View {
    let clue: ClueEntry
    let ground: GridGround
    @ScaledMetric(relativeTo: .body) private var size: CGFloat = 17

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: clue.spokenName)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(ground.crewQuiet)
            if !clue.text.isEmpty {
                Text(clueProse: clue, size: size, weight: .medium)
                    .font(.system(size: size, weight: .medium))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 18)
        .padding(.top, 13)
        .padding(.bottom, 12)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

private struct AskMenuTitle: View {
    let text: String
    let ground: GridGround

    var body: some View {
        Text(verbatim: text)
            .font(.footnote.weight(.semibold))
            .foregroundStyle(ground.crewQuiet)
            .padding(.horizontal, 18)
            .padding(.top, 13)
            .accessibilityAddTraits(.isHeader)
    }
}

/// Show everyone here: the call button in words, with the call button's own face, and at rest when it is.
private struct AskEveryoneRow: View {
    let menu: AskMenuModel
    let own: FlareCallFace?
    let ground: GridGround
    let action: () -> Void

    private var isResting: Bool { own?.resting ?? false }

    var body: some View {
        AskMenuRow(menu: menu, item: .everyone, isOn: !isResting, ground: ground, action: action) {
            if let own { OwnFace(face: own, ground: ground).frame(width: 30, height: 30) }
            Text(verbatim: Copy.asking.menu.everyone)
            Spacer(minLength: 0)
        }
    }
}

/// The reader's face as the call button wears it: whole, or a ring of their colour while it rests.
private struct OwnFace: View {
    let face: FlareCallFace
    let ground: GridGround

    var body: some View {
        ZStack {
            if face.resting {
                Circle().strokeBorder(Color(rgb: face.color), lineWidth: 2)
            } else {
                Circle().fill(Color(rgb: face.color))
            }
            Text(verbatim: face.initial)
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(Color(rgb: face.resting ? ground.tokens.ink : ground.initialInk(on: face.color)))
        }
        .accessibilityHidden(true)
    }
}

private struct AskCrewsRow: View {
    let menu: AskMenuModel
    let ground: GridGround
    let action: () -> Void

    var body: some View {
        AskMenuRow(menu: menu, item: .crews, ground: ground, action: action) {
            Text(verbatim: Copy.asking.menu.crews)
            Spacer(minLength: 8)
            Image(systemName: "chevron.forward")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(ground.crewQuiet)
                .accessibilityHidden(true)
        }
    }
}

private struct AskBackRow: View {
    let menu: AskMenuModel
    let title: String
    let ground: GridGround
    let action: () -> Void

    var body: some View {
        AskMenuRow(menu: menu, item: .back, ground: ground, action: action) {
            Image(systemName: "chevron.backward")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(ground.crewQuiet)
                .accessibilityHidden(true)
            Text(verbatim: title).fontWeight(.semibold)
            Spacer(minLength: 0)
        }
        .accessibilityAddTraits(.isHeader)
    }
}

/// One line that can be pressed, or slid on to.
private struct AskMenuRow<Content: View>: View {
    let menu: AskMenuModel
    let item: AskMenuItem
    var isOn = true
    let ground: GridGround
    let action: () -> Void
    @ViewBuilder let content: Content

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) { content }
                .font(.body)
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .multilineTextAlignment(.leading)
                .padding(.horizontal, 18)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(AskWashStyle(isLit: menu.lit == item, ground: ground))
        .opacity(isOn ? 1 : 0.4)
        .disabled(!isOn)
        .modifier(AskMenuFrame(menu: menu, item: isOn ? item : nil))
    }
}

private struct AskWashStyle: ButtonStyle {
    let isLit: Bool
    let ground: GridGround

    func makeBody(configuration: Configuration) -> some View {
        let isOn = isLit || configuration.isPressed
        configuration.label.background(Color(rgb: ground.tokens.ink).opacity(isOn ? 0.07 : 0))
    }
}

/// Tells the menu where this stands, for a finger that slides on to it.
private struct AskMenuFrame: ViewModifier {
    let menu: AskMenuModel
    let item: AskMenuItem?

    func body(content: Content) -> some View {
        content.onGeometryChange(for: CGRect.self) {
            $0.frame(in: .named(ChromeLayout.roomSpace))
        } action: { frame in
            if let item { menu.frames[item] = frame }
        }
    }
}

// MARK: - The people

/// Everybody by face and whole name, spread over the menu's width as people sit at a table. At the largest
/// text a line each, so that no name is cut.
struct AskPeopleGrid: View {
    let menu: AskMenuModel
    let people: [RosterMember]
    /// The clue's name, for the spoken label.
    let label: String
    let ground: GridGround
    let onPress: (String) -> Void
    @Environment(\.dynamicTypeSize) private var type

    static func columns(for count: Int) -> Int { count == 5 || count == 6 ? 3 : min(4, max(1, count)) }

    var body: some View {
        if type.isAccessibilitySize {
            VStack(spacing: 0) { ForEach(people) { person($0, isLine: true) } }
                .padding(.vertical, 6)
        } else {
            let columns = Self.columns(for: people.count)
            Grid(alignment: .top, horizontalSpacing: 2, verticalSpacing: 2) {
                ForEach(Array(stride(from: 0, to: people.count, by: columns)), id: \.self) { start in
                    GridRow {
                        ForEach(people[start..<min(start + columns, people.count)]) { person($0, isLine: false) }
                    }
                }
            }
            .padding(.horizontal, 8)
            .padding(.top, 3)
            .padding(.bottom, 6)
        }
    }

    private func person(_ person: RosterMember, isLine: Bool) -> some View {
        AskPersonButton(
            person: person.atFullStrength, isLine: isLine, isLit: menu.lit == .person(person.userId),
            spoken: Copy.asking.menu.person(name: AskWords.name(person.displayName), label: label), ground: ground
        ) { onPress(person.userId) }
        .modifier(AskMenuFrame(menu: menu, item: .person(person.userId)))
    }
}

private struct AskPersonButton: View {
    let person: RosterMember
    let isLine: Bool
    let isLit: Bool
    let spoken: String
    let ground: GridGround
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            if isLine {
                HStack(spacing: 14) {
                    face(44)
                    name.frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 18)
                .padding(.vertical, 8)
                .contentShape(Rectangle())
            } else {
                VStack(spacing: 6) {
                    face(52)
                    name.multilineTextAlignment(.center)
                }
                .padding(.top, 8)
                .padding(.bottom, 7)
                .padding(.horizontal, 3)
                .frame(maxWidth: .infinity)
                .contentShape(Rectangle())
            }
        }
        .buttonStyle(AskFaceStyle(isLit: isLit, ground: ground))
        .accessibilityLabel(Text(verbatim: spoken))
    }

    private func face(_ diameter: CGFloat) -> some View {
        RosterPuckView(member: person, ground: ground, diameter: diameter)
    }

    private var name: some View {
        Text(verbatim: person.displayName)
            .font(isLine ? .body : .footnote.weight(.medium))
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// A face comes up a little to meet the finger.
private struct AskFaceStyle: ButtonStyle {
    let isLit: Bool
    let ground: GridGround
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        let isOn = isLit || configuration.isPressed
        let wash = Color(rgb: ground.tokens.ink).opacity(isOn ? 0.07 : 0)
        configuration.label
            .background(wash, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .scaleEffect(isOn && !reduceMotion ? 1.05 : 1)
            .animation(.easeOut(duration: 0.14), value: isOn)
    }
}
