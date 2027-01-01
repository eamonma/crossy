// Whether the letter keys are on the screen of a wide window: three facts, and one answer worked out from them
// (design/solve/UX.md, "The keys on a wide window"). Each room has one, and nothing else decides it. A layout is told
// the answer and never the reason, so a new way of putting letters in is a new event here and nothing more. Pure, and
// the twin of the web's `wideKeys.ts`, which has to guess what an iPad is told: whether a keyboard is attached.

struct LetterKeys: Equatable, Sendable {
    enum Event: Equatable, Sendable {
        /// The system's report of a keyboard. It may come again unchanged.
        case keyboard(isAttached: Bool)
        /// A letter typed on a keyboard, reported or not.
        case hardwareLetter
        case penWrites
        case fingerOnBoard
        /// The keys button.
        case button
        case voiceOver(isOn: Bool)
    }

    private enum Keyboard: Equatable, Sendable {
        case none
        /// The system reports none, and somebody typed on one.
        case typedOn
        case reported
    }

    private var keyboard: Keyboard
    private var isPenWriting = false
    private var hasVoiceOver = false
    /// What the button was last pressed for. It holds until a keyboard comes or goes.
    private var asked: Bool?

    init(isKeyboardAttached: Bool = false) {
        keyboard = isKeyboardAttached ? .reported : .none
    }

    var areShown: Bool {
        if let asked { return asked }
        if keyboard != .none { return false }
        return hasVoiceOver || !isPenWriting
    }

    func after(_ event: Event) -> LetterKeys {
        var next = self
        switch event {
        case .keyboard(isAttached: true):
            if keyboard == .none { next.turn(to: .reported) } else { next.keyboard = .reported }
        case .keyboard(isAttached: false):
            if keyboard == .reported { next.turn(to: .none) }
        case .hardwareLetter:
            if keyboard == .none { next.turn(to: .typedOn) }
        case .penWrites:
            next.isPenWriting = true
        case .fingerOnBoard:
            next.isPenWriting = false
        case .button:
            next.asked = !areShown
        case .voiceOver(let isOn):
            next.hasVoiceOver = isOn
        }
        return next
    }

    /// A keyboard came or went, and everything before it is forgotten.
    private mutating func turn(to keyboard: Keyboard) {
        self.keyboard = keyboard
        isPenWriting = false
        asked = nil
    }
}
