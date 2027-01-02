// A room's heading is its clue bar, and what the room has to say is said there. The clue steps aside for the
// words, in the bar's own glass, and is back at the next key: whoever types has their clue, and an Undo that is
// still open is small at the end of the bar. For what is over and done with the clue never steps aside.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The dynamic clue bar: the clue is its content, and everything else is a guest (design/solve/ASKING.md A27). This is
/// the message in it: whether it has the words (ClueBarWords), or stands small at the end.
@MainActor
@Observable
final class DynamicClueBar {
    /// The message has the words.
    private(set) var isSaying = false
    /// How much of the bar's end a small message takes.
    private(set) var tile: CGFloat = 0
    /// The message the person went on from, which stands small.
    private var wentOnFrom: PlaceMessage.ID?
    /// The clue is under a message that a finger is taking away, and is back before it has gone.
    @ObservationIgnored private var isLeaving = false

    static let small: CGFloat = 60

    /// The message in the bar is another, or none.
    func stand(_ said: PlaceMessage?) {
        isLeaving = false
        tell(said)
    }

    func isSmall(_ said: PlaceMessage) -> Bool { said.standsAside || said.id == wentOnFrom }

    /// The person pressed a key or took up something else that is said in the bar. Words with nothing to press are
    /// done; a button, or why something failed, stays small. Answers whether the message is over.
    func goOn(from said: PlaceMessage) -> Bool {
        guard !isSmall(said) else { return false }
        guard said.hasButton || said.isFailure else { return true }
        wentOnFrom = said.id
        tell(said)
        return false
    }

    func open(_ said: PlaceMessage) {
        wentOnFrom = nil
        tell(said)
    }

    func take(_ said: PlaceMessage, by far: CGFloat) {
        let leaves = abs(far) >= 60
        guard leaves != isLeaving else { return }
        isLeaving = leaves
        tell(said)
    }

    private func tell(_ said: PlaceMessage?) {
        let isSmall = said.map(isSmall) ?? false
        let says = said != nil && !isSmall && !isLeaving
        let end = isSmall ? Self.small + 6 : 0
        if isSaying != says { isSaying = says }
        if tile != end { tile = end }
    }
}

struct ClueBarSays: View {
    let places: Places
    let gameId: String
    let bar: DynamicClueBar
    let slot: CGRect
    let slotType: SlotTypeScale
    /// What else stands at the bar's end.
    var end: CGFloat = 0
    /// Somebody's line, or the clue list, stands where this does. Whoever cannot see Undo has no time to press it.
    let isAside: Bool
    let onAsk: (RosterMember, ClueName) -> Void
    /// The words were pressed, for the clue under them.
    let onGoOn: () -> Void
    @State private var glide = FingerGlide()
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    /// What a message is drawn as where its button's words have no room.
    private static let mark = "checkmark.circle"

    var body: some View {
        let now = places.heading(inRoom: gameId)
        let small = CGRect(
            x: slot.maxX - 5 - end - DynamicClueBar.small, y: slot.minY + 5, width: DynamicClueBar.small,
            height: slot.height - 10)
        let isSmall = now.map { bar.isSmall($0.said) } ?? false
        let frame = isSmall ? small : slot
        ZStack {
            if let now {
                Group { if isSmall { tile(now.said, now.place) } else { words(now.said, now.place) } }
                    .frame(width: frame.width, height: frame.height)
                    .contentShape(Rectangle())
                    .offset(glide.at)
                    .opacity(1 - min(0.8, abs(glide.at.width) / 300))
                    .position(x: frame.midX, y: frame.midY)
                    .id("\(now.said.id) \(isSmall)")
                    .transition(PlaceTurn.transition(reduceMotion))
            }
        }
        .animation(PlaceTurn.animation(reduceMotion), value: now?.said.id)
        .animation(PlaceTurn.animation(reduceMotion), value: isSmall)
        .onChange(of: now?.said.id, initial: true) {
            glide.put(.zero, presence: 1)
            bar.stand(now?.said)
        }
        .onChange(of: Stands(id: now?.said.id, place: now?.place, isAside: isAside), initial: true) { was, now in
            if let place = was.place { places.hold(place, false, by: .aside) }
            if let place = now.place { places.hold(place, now.isAside, by: .aside) }
        }
        .onDisappear {
            if let now { places.hold(now.place, false, by: .aside) }
            bar.stand(nil)
        }
        .opacity(isAside ? 0 : 1)
        .allowsHitTesting(!isAside)
        .accessibilityHidden(isAside)
    }

    private struct Stands: Equatable {
        let id: PlaceMessage.ID?
        let place: Place?
        let isAside: Bool
    }

    private func words(_ said: PlaceMessage, _ place: Place) -> some View {
        HStack(spacing: 0) {
            Text(verbatim: said.text)
                .font(PlaceType.clue(slotType)).foregroundStyle(ink)
                // A sentence with a whole name in it is never cut.
                .lineLimit(6).minimumScaleFactor(0.5)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .onTapGesture(perform: onGoOn)
            if said.hasButton {
                PlaceButton(
                    places: places, place: place, said: said, font: PlaceType.clue(slotType),
                    isPress: { glide.travelled < 8 }, holdFont: PlaceType.tag(slotType),
                    // In the narrowest bar the words have the width.
                    mark: said.opensFirst && slot.width < 260 ? Self.mark : nil
                )
                .padding(.vertical, said.isHeld ? 5 : 0)
                .padding(.leading, said.isHeld ? 8 : 0)
            } else if let away = said.away {
                AwayFaces(away: away, slotType: slotType, onFocus: { places.hold(place, $0, by: .focus) }) { person in
                    guard glide.travelled < 8 else { return }
                    places.finish(place)
                    onAsk(person, away.clue)
                }
                .layoutPriority(1)
            }
        }
        .padding(.leading, ClueSlotContent.horizontalPadding)
        .padding(.trailing, said.isHeld ? 5 : said.hasButton ? 2 : said.away != nil ? 6 : ClueSlotContent.horizontalPadding)
        .accessibilityElement(children: .contain)
        .modifier(BarHeld(grab: { grab(place) }, drag: { drag($0, said) }, release: { release($0, said, place) }))
        // The words can go from under the finger, as somebody types with another.
        .onDisappear { places.hold(place, false, by: .finger) }
    }

    private func tile(_ said: PlaceMessage, _ place: Place) -> some View {
        Button {
            if said.hasButton, !said.opensFirst { places.press(place) } else { bar.open(said) }
        } label: {
            VStack(spacing: 2) {
                Image(
                    systemName: said.hasUndo
                        ? "arrow.uturn.backward"
                        : said.opensFirst
                            ? Self.mark : said.way != nil ? "arrow.right" : "exclamationmark.triangle.fill")
                if said.hasUndo { Text(verbatim: place.undo) }
            }
            .font(PlaceType.tag(slotType))
            .minimumScaleFactor(0.7).lineLimit(1)
            .padding(.horizontal, 4)
            .foregroundStyle(ink).frame(maxWidth: .infinity, maxHeight: .infinity)
            .background {
                RoundedRectangle(cornerRadius: 13, style: .continuous).fill(ink.opacity(ground.isDark ? 0.14 : 0.08))
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .disabled(said.isTooLate)
        .opacity(said.isTooLate ? 0.4 : 1)
        .standsWhileFocused(places, place)
        .accessibilityLabel(
            Text(verbatim: said.opensFirst ? said.text : said.way ?? (said.hasUndo ? place.undo : said.text)))
        .accessibilityHint(Text(verbatim: said.hasButton && !said.opensFirst ? said.text : ""))
    }

    // MARK: - A finger on the words

    private func grab(_ place: Place) {
        glide.grab()
        places.hold(place, true, by: .finger)
    }

    private func drag(_ by: CGSize, _ said: PlaceMessage) {
        glide.drag(CGSize(width: by.width, height: 0))
        bar.take(said, by: by.width)
    }

    private func release(_ speed: CGSize, _ said: PlaceMessage, _ place: Place) {
        glide.release()
        let goes = FingerGlide.throwing(glide.at.width, speed.width)
        guard abs(goes) > 120 else {
            places.hold(place, false, by: .finger)
            bar.take(said, by: 0)
            return glide.go(to: .zero, presence: 1, speed: speed)
        }
        bar.take(said, by: goes)
        glide.go(
            to: CGSize(width: (goes > 0 ? 1.2 : -1.2) * slot.width, height: 0), presence: 1, speed: speed, response: 0.4)
        Task {
            try? await Task.sleep(for: .milliseconds(260))
            // Undo pressed on the way, or a newer message, has its own end.
            if places.said[place]?.id == said.id { places.finish(place) }
        }
    }
}

/// Whoever is away of a room that was just called, beside the words that say so (design/solve/ASKING.md A8), the
/// most recently here first and as many as fit. Without the line over them and their names, they read as whoever
/// was called.
private struct AwayFaces: View {
    let away: PlaceMessage.Away
    let slotType: SlotTypeScale
    let onFocus: (Bool) -> Void
    let onAsk: (RosterMember) -> Void
    @AccessibilityFocusState private var focused: String?
    @Environment(\.gridGround) private var ground

    var body: some View {
        VStack(alignment: .trailing, spacing: 1) {
            Text(verbatim: Copy.asking.menu.people)
                .font(PlaceType.tag(slotType)).foregroundStyle(ground.crewQuiet)
                .lineLimit(1)
                .padding(.trailing, 6)
            // The words beside them come first: two faces, or one with a longer name.
            ViewThatFits(in: .horizontal) {
                ForEach(Array((1...max(1, min(away.people.count, 3))).reversed()), id: \.self) { count in
                    HStack(spacing: 0) { ForEach(away.people.prefix(count)) { face($0) } }
                }
            }
        }
        .frame(maxWidth: 210, alignment: .trailing)
        .onChange(of: focused) { _, on in onFocus(on != nil) }
    }

    private func face(_ person: RosterMember) -> some View {
        Button { onAsk(person) } label: {
            HStack(spacing: 6) {
                RosterPuckView(member: person.atFullStrength, ground: ground, diameter: 24)
                Text(verbatim: AskWords.name(person.displayName))
                    .font(PlaceType.tag(slotType)).foregroundStyle(Color(rgb: ground.tokens.ink))
                    .lineLimit(1)
            }
            .padding(.leading, 4).padding(.trailing, 10).padding(.vertical, 3)
            .background(ground.turnedPaper, in: Capsule())
            .padding(.horizontal, 2).padding(.vertical, 7)
            .contentShape(Rectangle())
            .padding(.vertical, -7)
        }
        .buttonStyle(CrewPressStyle())
        .accessibilityFocused($focused, equals: person.userId)
        .accessibilityLabel(
            Text(
                verbatim: Copy.asking.menu.person(
                    name: AskWords.name(person.displayName), label: AskWords.label(away.clue))))
    }
}

/// A finger on the words: down stops their time and their motion, and up lets go at the finger's own speed.
private struct BarHeld: ViewModifier {
    let grab: () -> Void
    let drag: (CGSize) -> Void
    let release: (CGSize) -> Void
    /// It resets on a system cancel too, where a gesture's end never runs.
    @GestureState private var isDown = false
    @State private var wasDown = false

    func body(content: Content) -> some View {
        content
            .simultaneousGesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .global)
                    .updating($isDown) { _, down, _ in down = true }
                    .onChanged { value in
                        if !wasDown {
                            wasDown = true
                            grab()
                        }
                        drag(value.translation)
                    }
                    .onEnded { value in
                        wasDown = false
                        release(value.velocity)
                    }
            )
            .onChange(of: isDown) { _, down in
                guard !down else { return }
                // The gesture's own end comes first where there is one.
                Task { @MainActor in
                    guard wasDown else { return }
                    wasDown = false
                    release(.zero)
                }
            }
    }
}
