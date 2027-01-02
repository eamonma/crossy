// In place, drawn (apps/ios/DESIGN.md section 4): what was pressed turns over and says what came of the press, at
// its own size and in its own spot, and nothing on the page moves for it. The words are the size of the words
// they stand in for, and Undo is the size of the message, as Dismiss is of a note.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The words over themselves as they change: the old go up and the new come from below, in one place.
struct PlaceTurn: ViewModifier {
    let isIn: Bool

    func body(content: Content) -> some View {
        content.offset(y: isIn ? 0 : 12).opacity(isIn ? 1 : 0).blur(radius: isIn ? 0 : 3)
    }

    static func transition(_ reduceMotion: Bool) -> AnyTransition {
        guard !reduceMotion else { return .opacity }
        return .asymmetric(
            insertion: .modifier(active: PlaceTurn(isIn: false), identity: PlaceTurn(isIn: true)),
            removal: .offset(y: -12).combined(with: .opacity))
    }

    static func animation(_ reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.15) : .crossyChrome
    }
}

/// What each place's words are set in, which is what the words they stand in for are set in.
enum PlaceType {
    /// A note's own line, and its Dismiss (AskedNote). A crew's name under its picture is the same.
    static let note = Font.footnote.weight(.semibold)
    /// A sentence of the page's own (ListNote).
    static let page = Font.system(size: 14)
    /// The clue, and the clue's number (ClueSlotContent).
    static func clue(_ scale: SlotTypeScale) -> Font { .system(size: scale.clue, weight: .medium) }
    static func tag(_ scale: SlotTypeScale) -> Font { .system(size: scale.tag, weight: .semibold) }
}

/// The button beside a message, in the message's own size and weight: what it takes from being a button is 44
/// points to press and no more.
struct PlaceButton: View {
    let places: Places
    let place: Place
    let said: PlaceMessage
    let font: Font
    /// False for a finger that has moved the message with the button under it.
    var isPress: () -> Bool = { true }
    /// What Hold is set in, on a button that is held.
    var holdFont = PlaceType.note
    /// Drawn in place of the button's words, which are still what is read out.
    var mark: String?
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        if said.isHeld, let way = said.way {
            HoldToProposeButton(title: way, ground: ground, reduceMotion: reduceMotion, inLine: (font, holdFont), mark: mark) {
                if isPress() { places.press(place) }
            }
            .fixedSize(horizontal: true, vertical: false)
            .frame(minHeight: 44)
            .standsWhileFocused(places, place)
        } else {
            pressed
        }
    }

    private var pressed: some View {
        Button { if isPress() { places.press(place) } } label: {
            Group {
                if let mark { Image(systemName: mark) } else { Text(verbatim: said.way ?? place.undo) }
            }
                .font(font).lineLimit(1).fixedSize()
                .foregroundStyle(ground.crewQuiet)
                .padding(.horizontal, 14).frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .disabled(places.said[place]?.isTooLate == true)
        .opacity(places.said[place]?.isTooLate == true ? 0.4 : 1)
        .standsWhileFocused(places, place)
        .accessibilityLabel(Text(verbatim: said.way ?? place.undo))
        // Several messages can stand at once.
        .accessibilityHint(Text(verbatim: said.text))
    }
}

/// The focus on a message's button stops its time.
private struct StandsWhileFocused: ViewModifier {
    let places: Places
    let place: Place
    @AccessibilityFocusState private var isFocused: Bool

    func body(content: Content) -> some View {
        content
            .accessibilityFocused($isFocused)
            .onChange(of: isFocused) { _, on in places.hold(place, on, by: .focus) }
            .onDisappear { places.hold(place, false, by: .focus) }
    }
}

extension View {
    func standsWhileFocused(_ places: Places, _ place: Place) -> some View {
        modifier(StandsWhileFocused(places: places, place: place))
    }
}

/// A finger on a message stops its time, and a swipe puts it away.
private struct PlaceHeld: ViewModifier {
    let places: Places
    let place: Place

    func body(content: Content) -> some View {
        content
            .contentShape(Rectangle())
            .crewSwipeAway(onHeld: { places.hold(place, $0, by: .finger) }, { places.finish(place) })
            .onDisappear { places.hold(place, false, by: .finger) }
    }
}

extension Place {
    /// What the button is called there.
    var undo: String {
        switch self {
        case .note, .room: return Copy.asking.dismiss.undo
        default: return Copy.crews.said.undo
        }
    }
}

extension GridGround {
    /// What a thing that has turned over lies on, which is what a note lies on.
    var turnedPaper: Color { Color(rgb: tokens.ink).opacity(isDark ? 0.12 : 0.07) }
}

// MARK: - A thing that has turned over

/// A note, a card or a row that said something and may be gone, turned over: the same paper at the same height.
/// Once its time is over the paper goes and the room it had stays, until the page moves.
struct PlaceTurned: View {
    let place: Place
    let places: Places
    /// How tall the thing was.
    let height: CGFloat
    /// How much of it lies under something else at its top.
    var under: CGFloat = 0
    var cornerRadius: CGFloat = 14
    /// False where the thing lies on paper with others, which stays.
    var hasPaper = true
    /// Undo stands under the words where there is no width for both.
    var isNarrow = false
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let said = places.said[place]
        ZStack {
            Color.clear.frame(height: height)
            if let said {
                let stands = isNarrow || type.isAccessibilitySize
                let layout =
                    stands
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0)) : AnyLayout(HStackLayout(spacing: 4))
                layout {
                    Text(verbatim: said.text)
                        .font(PlaceType.note).foregroundStyle(Color(rgb: ground.tokens.ink))
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if said.hasButton {
                        PlaceButton(places: places, place: place, said: said, font: PlaceType.note)
                            .padding(.leading, stands ? -14 : 0)
                    }
                }
                .padding(.leading, 12).padding(.trailing, 6)
                .padding(.top, under + (stands ? 4 : 0))
                .frame(maxWidth: .infinity, minHeight: height)
                .background {
                    if hasPaper {
                        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous).fill(ground.turnedPaper)
                    }
                }
                .modifier(PlaceHeld(places: places, place: place))
                .accessibilityElement(children: .contain)
                .id(said.id)
                .transition(PlaceTurn.transition(reduceMotion))
            }
        }
        .animation(PlaceTurn.animation(reduceMotion), value: said?.id)
    }
}

/// A crew's picture on Rooms: the same cell, the picture stepped back to its paper, and Undo where the name was.
struct PlacePicture: View {
    let place: Place
    let places: Places
    let height: CGFloat
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let said = places.said[place]
        ZStack {
            Color.clear.frame(height: height)
            if let said {
                VStack(spacing: 0) {
                    Text(verbatim: said.text)
                        .font(PlaceType.note).foregroundStyle(Color(rgb: ground.tokens.ink))
                        .multilineTextAlignment(.center)
                        .minimumScaleFactor(0.9)
                        .frame(maxHeight: .infinity)
                        .padding(.horizontal, 8).padding(.top, 10)
                    if said.hasButton {
                        PlaceButton(places: places, place: place, said: said, font: PlaceType.note)
                    } else {
                        Color.clear.frame(height: 10)
                    }
                }
                // As far as the crew's own name grows.
                .dynamicTypeSize(...DynamicTypeSize.accessibility1)
                .frame(maxWidth: .infinity, minHeight: height, maxHeight: height)
                .background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(ground.turnedPaper) }
                .modifier(PlaceHeld(places: places, place: place))
                .accessibilityElement(children: .contain)
                .id(said.id)
                .transition(PlaceTurn.transition(reduceMotion))
            }
        }
        .animation(PlaceTurn.animation(reduceMotion), value: said?.id)
    }
}

/// A control that is still there says what its press came to, and is itself again after it, or at a press.
private struct PlaceOver: ViewModifier {
    let place: Place
    let places: Places
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        let said = places.said[place]
        ZStack {
            content.opacity(said == nil ? 1 : 0).allowsHitTesting(said == nil).accessibilityHidden(said != nil)
            if let said {
                HStack(spacing: 4) {
                    Text(verbatim: said.text)
                        .font(PlaceType.note).foregroundStyle(Color(rgb: ground.tokens.ink))
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if said.hasButton {
                        PlaceButton(places: places, place: place, said: said, font: PlaceType.note)
                    }
                }
                .modifier(PlaceHeld(places: places, place: place))
                .onTapGesture { if !said.hasButton { places.finish(place) } }
                .id(said.id)
                .transition(PlaceTurn.transition(reduceMotion))
            }
        }
        .animation(PlaceTurn.animation(reduceMotion), value: said?.id)
    }
}

extension View {
    /// Whatever this control's press came to is said over it.
    func says(_ place: Place, in places: Places) -> some View { modifier(PlaceOver(place: place, places: places)) }
}

// MARK: - The heading of a page

/// Where a page's title is on the screen now, nil while it is not there. A row of a list says so no other way.
@MainActor
@Observable
private final class PageTitleFrame {
    var frame: CGRect?
}

extension EnvironmentValues {
    @Entry fileprivate var pageTitleFrame: PageTitleFrame?
}

/// A page's own title: it says where the person is, and is not there while something else is said in its place.
private struct PageTitle: ViewModifier {
    let places: Places
    @Environment(\.pageTitleFrame) private var title

    func body(content: Content) -> some View {
        let isSaying = places.said[.heading] != nil
        content
            .opacity(isSaying ? 0 : 1)
            .animation(.easeOut(duration: 0.15), value: isSaying)
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { title?.frame = $0 }
            .onDisappear { title?.frame = nil }
    }
}

/// A page and its heading: what has no place of its own on the page is said where its title is. Scrolled out of
/// sight, the title comes down for it to the top of the page, on paper.
private struct PageHeading: ViewModifier {
    let places: Places
    /// What stands at the end of the title's line.
    let trailing: CGFloat
    /// False while another page on the screen says it.
    let isSaying: Bool
    @State private var title = PageTitleFrame()

    func body(content: Content) -> some View {
        content
            .environment(\.pageTitleFrame, title)
            .overlay { Heading(places: places, title: title, trailing: trailing, isSaying: isSaying) }
            .modifier(PageMoves(places: places))
    }

    /// Its own view, so that a page being scrolled is not drawn again for where its title is.
    private struct Heading: View {
        let places: Places
        let title: PageTitleFrame
        let trailing: CGFloat
        let isSaying: Bool

        var body: some View {
            let said = isSaying ? places.heading(inRoom: nil) : nil
            GeometryReader { box in
                let origin = box.frame(in: .global).origin
                HeadingWords(
                    said: said, places: places,
                    title: said == nil ? nil : title.frame?.offsetBy(dx: -origin.x, dy: -origin.y), trailing: trailing)
            }
        }
    }
}

/// The person moves the page: whatever room was kept on it can close now, under their own movement.
private struct PageMoves: ViewModifier {
    let places: Places
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        #if os(iOS)
            content
                .onScrollPhaseChange { _, phase in
                    guard phase == .interacting, !places.spent.isEmpty else { return }
                    withAnimation(PlaceTurn.animation(reduceMotion)) { places.pageMoved() }
                }
                .onDisappear { places.pageMoved() }
        #else
            content
        #endif
    }
}

/// The words themselves, over the title or, with no title in sight, on paper at the top.
struct HeadingWords: View {
    let said: (place: Place, said: PlaceMessage)?
    let places: Places
    let title: CGRect?
    var trailing: CGFloat = 0
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// More words than the title has room for lie on paper too, from where the title is.
    private static let fits = 110

    var body: some View {
        let title = title.flatMap { $0.minY >= 0 ? $0 : nil }
        ZStack(alignment: .topLeading) {
            Color.clear.allowsHitTesting(false)
            if let said {
                let isTitle =
                    title != nil && said.said.text.count < Self.fits && !(type.isAccessibilitySize && said.said.hasButton)
                row(said.said, said.place, isTitle: isTitle)
                    .padding(.top, title.map { max(0, $0.midY - 24) } ?? 8)
                    .padding(.horizontal, isTitle ? 0 : 12)
                    .id(said.said.id)
                    .transition(PlaceTurn.transition(reduceMotion))
            }
        }
        .animation(PlaceTurn.animation(reduceMotion), value: said?.said.id)
    }

    private func row(_ said: PlaceMessage, _ place: Place, isTitle: Bool) -> some View {
        let stands = type.isAccessibilitySize && said.hasButton
        let layout =
            stands
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0)) : AnyLayout(HStackLayout(spacing: 4))
        return layout {
            Text(verbatim: said.text)
                .font(PlaceType.page).foregroundStyle(Color(rgb: ground.tokens.ink))
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            if said.hasButton {
                PlaceButton(places: places, place: place, said: said, font: PlaceType.page)
                    .padding(.leading, stands ? -14 : 0)
            }
        }
        .padding(.leading, 16).padding(.trailing, said.hasButton ? 2 : 16).padding(.vertical, 4)
        .frame(minHeight: 48)
        // The title itself is out of the way, so there the words need nothing behind them but the page.
        .background {
            if isTitle {
                Color(rgb: ground.tokens.canvas)
            } else {
                Color.clear.modifier(NoticePaper(ground: ground, cornerRadius: 18))
            }
        }
        .padding(.trailing, isTitle ? trailing : 0)
        .modifier(PlaceHeld(places: places, place: place))
        .accessibilityElement(children: .contain)
    }
}

extension View {
    /// This is the page's title, and what the page has to say stands here. Nothing without `places`.
    @ViewBuilder func pageTitle(_ places: Places?) -> some View {
        if let places { modifier(PageTitle(places: places)) } else { self }
    }

    /// `isSaying`: false for a list while the page beside it has a heading of its own.
    @ViewBuilder public func pageHeading(_ places: Places?, trailing: CGFloat = 0, isSaying: Bool = true) -> some View {
        if let places {
            modifier(PageHeading(places: places, trailing: trailing, isSaying: isSaying))
        } else {
            self
        }
    }
}
