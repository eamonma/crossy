// The puzzle that was just solved, on the finished room's timeline before the next one: add it to a crew of the
// reader's, or, once a crew has it, the way out. What it offers and what became of a press are
// FinishOfferModel's. The twin of the website's.

import CrossyCopy
import CrossyCrews

/// Which of the rows after what everyone was like.
enum FinishPlace: Hashable {
    /// The puzzle that was solved, and a crew.
    case puzzle
    /// The next puzzle.
    case next
}

/// What a row shows, for telling one from what it was.
enum FinishShown: Equatable {
    case puzzle(FinishOfferModel.PuzzleOffer)
    case next(FinishOfferModel.Offer)
}

/// One of the rows a finished room's timeline ends on: a sentence, what else there is to say, and what can be
/// pressed.
@MainActor
protocol FinishRow {
    nonisolated var place: FinishPlace { get }
    var shown: FinishShown { get }
    var title: String { get }
    /// The title asks something. Without a question it is a plain sentence of the page.
    var asks: Bool { get }
    /// Under it: what became of the last press, then what else there is to say.
    var lines: [String] { get }
    /// What can be pressed, the first of them first.
    var choices: [FinishNext.Choice] { get }
    /// The one that is filled, where one is.
    var main: FinishNext.Press? { get }
    var isBusy: Bool { get }
    func act(_ press: FinishNext.Press)
}

extension CrewFinishRoom {
    /// The rows as they stand, in order. None before it is known which crews the reader has.
    @MainActor func rows(_ room: FinishedRoom, _ model: FinishOfferModel) -> [any FinishRow] {
        var rows: [any FinishRow] = []
        if let offer = model.puzzleOffer(at: room) { rows.append(FinishPuzzle(room: room, model: model, offer: offer)) }
        if let offer = model.offer(at: room) {
            rows.append(FinishNext(room: room, finish: self, model: model, offer: offer))
        }
        return rows
    }
}

@MainActor
struct FinishPuzzle: FinishRow {
    let room: FinishedRoom
    let model: FinishOfferModel
    let offer: FinishOfferModel.PuzzleOffer

    nonisolated var place: FinishPlace { .puzzle }
    var shown: FinishShown { .puzzle(offer) }
    var isBusy: Bool { model.isMoving }

    private var you: String { model.crews.you }

    var title: String {
        switch offer {
        case .add(let crews) where crews.count == 1:
            return CrewWords.askToAdd(room.puzzle, to: crews[0].crew, you: you)
        case .add: return Copy.crews.finish.puzzle.titleMany(puzzle: room.puzzle)
        case .added(let crew), .isIn(let crew): return CrewWords.isIn(room.puzzle, crew.brief, you: you)
        case .over(let said): return said
        }
    }

    var asks: Bool { if case .add = offer { true } else { false } }

    var lines: [String] {
        if case .over = offer { return [] }
        return [model.puzzleSaid, whoWillSee].compactMap { $0 }
    }

    /// Whoever in the crew was not there will see who filled which square, so they are named before the press.
    private var whoWillSee: String? {
        guard case .add(let crews) = offer, crews.contains(where: { !$0.missing.isEmpty }) else { return nil }
        guard crews.count == 1, let only = crews.first else { return Copy.crews.finish.puzzle.bodyMany }
        return Copy.crews.finish.puzzle.body(
            names: CrewWords.people(only.missing, CrewWords.calledAtTable(only.crew.people)))
    }

    var choices: [FinishNext.Choice] {
        switch offer {
        case .add(let crews):
            return crews.map {
                .init(press: .addPuzzle($0.crew.crewId), title: CrewWords.add(to: $0.crew, you: you))
            }
        case .added(let crew) where crew.canRemovePuzzle:
            return [.init(press: .undoPuzzle, title: Copy.crews.said.undo)]
        case .isIn(let crew) where crew.canRemovePuzzle:
            return [.init(press: .removePuzzle, title: Copy.crews.page.removePuzzle)]
        case .added, .isIn, .over: return []
        }
    }

    /// Of several crews none is meant more than another.
    var main: FinishNext.Press? { model.asksOfPuzzle(at: room) ? choices.first?.press : nil }

    func act(_ press: FinishNext.Press) {
        guard !isBusy else { return }
        switch (press, offer) {
        case (.addPuzzle(let crewId), .add(let crews)):
            guard let crew = crews.first(where: { $0.crew.crewId == crewId })?.crew else { return }
            model.isMoving = true
            Task { await model.addPuzzle(to: crew, at: room) }
        case (.undoPuzzle, .added(let crew)):
            model.isMoving = true
            Task { await model.takePuzzleOut(of: crew, at: room) }
        case (.removePuzzle, .isIn(let crew)): model.askToRemove(from: crew, at: room)
        default: break
        }
    }
}
