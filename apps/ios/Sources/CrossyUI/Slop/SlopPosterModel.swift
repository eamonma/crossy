// Asking on the poster, in two steps: the words, then what is chosen under them.

import CrossyProtocol
import Observation

@MainActor
@Observable
final class SlopPosterModel {
    enum Step: Equatable { case typing, choosing }

    let ask: SlopAskModel
    private(set) var step = Step.typing
    private let known: CrewsModel
    /// Whom it is for, nil for just this person. Asking a crew notifies its people, so nobody is chosen here
    /// but by the person, or by the crew's page they came from.
    private var chosen: String?
    private let from: String?

    init(ask: SlopAskModel, crews: CrewsModel, from crewId: String? = nil) {
        self.ask = ask
        known = crews
        chosen = crewId
        from = crewId
    }

    // MARK: Whom for

    /// The crews there are to choose from. With none there is nothing to choose.
    var crews: [Crew] { known.toChoose(for: from) }
    var you: String { known.you }
    /// The crew that will be asked: one whose name is on the screen, or nobody.
    var crew: Crew? {
        chosen.map(known.idNow).flatMap { id in crews.first { $0.crewId == id } }
    }
    var crewName: String? { crew.map(name) }
    func name(_ crew: Crew) -> String { CrewWords.name(crew.brief, you: you) }
    func choose(_ crewId: String?) {
        chosen = crewId
        ask.crewId = crewId
    }

    // MARK: The steps

    /// Next leads somewhere, if only to what is wrong with the words.
    var canGoOn: Bool { step == .typing && !ask.words.isEmpty && !ask.isBlocked }
    /// From the words to the choices, unless the words cannot be taken: then why not is said over the keyboard.
    func goOn() {
        guard canGoOn, ask.takesWords() else { return }
        step = .choosing
    }
    /// The prompt was pressed under the whole poster.
    func goBack() { if !ask.isOpening, !ask.isBlocked { step = .typing } }

    /// A press on Make can lead to a waiting room.
    var canMake: Bool { step == .choosing && ask.canMake && !ask.isOpening }
    func make() async {
        guard canMake else { return }
        let whom = crew?.crewId
        await ask.make {
            guard whom == NewCrew.id else {
                ask.crewId = whom
                return nil
            }
            switch await known.keepNewCrew() {
            case .success(let made):
                ask.crewId = made.crewId
                return nil
            case .failure(let failure): return SlopFailure(.noCrew(CrewWords.whyNot(failure)))
            }
        }
        // They have left the crew, or been removed from it, since the crews were read.
        if ask.refused?.has(.crewNotFound) == true { await known.reload() }
    }
}
