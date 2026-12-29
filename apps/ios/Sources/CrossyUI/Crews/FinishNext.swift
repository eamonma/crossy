// The next puzzle, on the finished room's timeline after what everyone was like: a row of the page in the
// page's own type, with the crew pages' buttons under it and nothing to close, because it covers nothing. What it offers,
// to whom, and what became of a press are FinishOfferModel's. The twin of the website's.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import SwiftUI

@MainActor
struct FinishNext: FinishRow {
    enum Press: Hashable, Sendable {
        /// New game, with these people.
        case next
        /// The form that makes a crew.
        case make
        /// Ask whoever is new into the crew.
        case add
        case join, notNow
        /// An invitation that has ended goes.
        case done
        /// The puzzle that was solved, into this crew.
        case addPuzzle(String)
        /// Out again, at once.
        case undoPuzzle
        /// Out of its crew, after a question.
        case removePuzzle
    }

    struct Choice: Equatable {
        let press: Press
        let title: String
    }

    let room: FinishedRoom
    let finish: CrewFinishRoom
    let model: FinishOfferModel
    let offer: FinishOfferModel.Offer

    nonisolated var place: FinishPlace { .next }
    var shown: FinishShown { .next(offer) }
    private var said: CrewSaid { model.said(offer, at: room) }
    var title: String { said.title }
    var asks: Bool { true }
    /// What became of the last press, or what else there is to say.
    var lines: [String] { (model.problem ?? said.line).map { [$0] } ?? [] }

    /// Unless this puzzle comes first, or all there is to do is to put the row away.
    var main: Press? {
        guard let first = choices.first?.press, first != .done, !model.asksOfPuzzle(at: room) else { return nil }
        return first
    }

    var isBusy: Bool {
        if case .invitation(let row) = offer { return model.crews.busy.contains(row.id) }
        return model.isBusy
    }

    /// What can be pressed, the first of them first.
    var choices: [Choice] {
        let words = Copy.crews.finish.self
        switch offer {
        case .invitation(let row) where row.isEnded: return [Choice(press: .done, title: Copy.crews.waiting.done)]
        case .invitation(let row):
            return [
                Choice(press: .join, title: row.joinTitle), Choice(press: .notNow, title: Copy.crews.waiting.notNow),
            ]
        case .make: return [Choice(press: .make, title: words.keep), Choice(press: .next, title: words.pick)]
        case .crew(_, let toAdd) where toAdd.isEmpty: return [Choice(press: .next, title: words.next)]
        case .again(let makes):
            return [Choice(press: .next, title: words.next)] + (makes ? [Choice(press: .make, title: words.newCrew)] : [])
        case .crew:
            return [
                Choice(press: .add, title: model.mainTitle(offer) ?? ""), Choice(press: .next, title: words.next),
                Choice(press: .make, title: words.newCrew),
            ]
        }
    }

    func act(_ press: Press) {
        guard !isBusy else { return }
        switch (press, offer) {
        case (.next, _): finish.onNext(model.next(offer, at: room))
        case (.make, _): model.isMaking = true
        case (.add, .crew(let crew, let toAdd)): Task { await model.add(toAdd, to: crew, at: room) }
        case (.join, .invitation(let row)): Task { await model.crews.join(invitation: row.id) }
        case (.notNow, .invitation(let row)): Task { await model.crews.notNow(row.id) }
        case (.done, .invitation(let row)): model.crews.clear(row.id)
        default: break
        }
    }
}

extension CrewFinishRoom {
    /// The form that makes a crew is done with.
    @MainActor func made(_ made: MakeCrewModel.Made?, _ model: FinishOfferModel) {
        model.isMaking = false
        switch made {
        case .crew(let crewId): onCrew(crewId)
        case .kept: model.say(CrewsFailure(.code(.crewKept)))
        case nil: break
        }
    }
}

/// Where a finger presses the row.
enum FinishNextTarget {
    /// With one thing to press the whole row is it. With more, a press on the question is the first's and
    /// one among them is the nearest's.
    /// `floor` is the lowest a line may stand and be pressed (PersonalityTarget.hit), so the question is no
    /// press while what it would do is out of sight. `isButtonsOnly` is a row whose words are no press at all:
    /// adding a puzzle shows it to people who were not there, so only the button that says so does.
    static func hit(
        _ point: CGPoint, row: CGRect, choices all: [(press: FinishNext.Press, frame: CGRect)],
        isButtonsOnly: Bool = false, floor: CGFloat = .infinity
    ) -> FinishNext.Press? {
        let choices = all.filter { !EndgamePaperPage.isCovered(middle: $0.frame.midY, floor: floor) }
        if isButtonsOnly { return choices.first { $0.frame.insetBy(dx: -4, dy: -4).contains(point) }?.press }
        guard choices.first?.press == all.first?.press || point.y >= (choices.first?.frame.minY ?? .infinity) else {
            return nil
        }
        guard row.insetBy(dx: 0, dy: -4).contains(CGPoint(x: row.midX, y: point.y)), let first = choices.first
        else { return nil }
        if choices.count == 1 || point.y < first.frame.minY { return first.press }
        return choices.min { far(point, $0.frame) < far(point, $1.frame) }?.press
    }

    private static func far(_ p: CGPoint, _ r: CGRect) -> CGFloat {
        hypot(max(r.minX - p.x, 0, p.x - r.maxX), max(r.minY - p.y, 0, p.y - r.maxY) * 4)
    }
}

struct FinishRowView: View {
    let row: any FinishRow
    let ground: GridGround
    let scale: CGFloat
    /// The page as a finger moves it, where the page reads a press.
    var scroll: EndgamePageScroll? = nil
    /// Where each press stands, in `TailSpace`; nil where the row's own buttons take it.
    var onTargets: (([FinishNext.Press: CGRect]) -> Void)? = nil
    var focus: AccessibilityFocusState<TailFocus?>.Binding? = nil

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        let choices = row.choices
        VStack(alignment: .leading, spacing: 0) {
            let size = EndgameType.prose * scale
            Group {
                Text(verbatim: row.title).fontWeight(row.asks ? .semibold : .regular).foregroundStyle(ink)
                    .tailFocus(focus, at: .question(row.place))
                ForEach(row.lines, id: \.self) { line in
                    Text(verbatim: line).foregroundStyle(ink.opacity(EndgameType.quiet)).padding(.top, 2)
                        .transition(.opacity)
                }
            }
            .font(.system(size: size))
            .lineSpacing(EndgameType.leading(size, .prose))
            .fixedSize(horizontal: false, vertical: true)
            if !choices.isEmpty {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) { ForEach(choices, id: \.press) { choice($0).fixedSize() } }
                    VStack(alignment: .leading, spacing: 8) { ForEach(choices, id: \.press) { choice($0) } }
                }
                .padding(.top, 12 * scale)
                .opacity(row.isBusy ? 0.45 : 1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .animation(.easeOut(duration: 0.2), value: row.isBusy)
        .accessibilityElement(children: .contain)
        .onPreferenceChange(FinishNextFrames.self) { [onTargets] found in
            guard let onTargets else { return }
            MainActor.assumeIsolated { onTargets(found) }
        }
    }

    @ViewBuilder private func choice(_ choice: FinishNext.Choice) -> some View {
        let label = TailButton(
            title: choice.title, isMain: choice.press == row.main, ground: ground, scale: scale, target: .next(choice.press),
            scroll: scroll)
        if onTargets == nil {
            Button { row.act(choice.press) } label: { label }
                .buttonStyle(CrewPressStyle())
                .disabled(row.isBusy)
        } else {
            label
                .background {
                    GeometryReader { proxy in
                        Color.clear.preference(
                            key: FinishNextFrames.self,
                            value: [choice.press: proxy.frame(in: .named(TailSpace.name))])
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: choice.title))
                .accessibilityAddTraits(.isButton)
                .accessibilityRespondsToUserInteraction(!row.isBusy)
                .accessibilityAction { row.act(choice.press) }
                .tailFocus(focus, at: .next(choice.press))
        }
    }
}

private struct FinishNextFrames: PreferenceKey {
    static let defaultValue: [FinishNext.Press: CGRect] = [:]
    static func reduce(
        value: inout [FinishNext.Press: CGRect], nextValue: () -> [FinishNext.Press: CGRect]
    ) {
        value.merge(nextValue()) { $1 }
    }
}
