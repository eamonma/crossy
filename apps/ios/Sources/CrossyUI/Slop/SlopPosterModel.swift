// Asking on the poster, in two steps: the words, then what is chosen under them.

import Observation

@MainActor
@Observable
final class SlopPosterModel {
    enum Step: Equatable { case typing, choosing }

    let ask: SlopAskModel
    private(set) var step = Step.typing

    init(ask: SlopAskModel) { self.ask = ask }

    /// Friends in the waiting room can read the prompt.
    var showsPrompt: Bool {
        get { !ask.keepsWords }
        set { ask.keepsWords = !newValue }
    }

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
    func make() async { if canMake { await ask.make() } }
}
