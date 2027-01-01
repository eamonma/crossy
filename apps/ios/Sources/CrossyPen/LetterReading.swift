// What a letter was taken for, and who takes it for that. A reader is given a letter's lines and nothing else: not the
// clue, not the letters it crosses, and never an answer (INV-6).

public struct LetterReading: Equatable, Sendable {
    /// The likeliest first. Never empty.
    public let choices: [Character]
    /// Nobody has to be asked.
    public let isSure: Bool

    public var letter: Character { choices[0] }

    public init(_ letter: Character, others: [Character] = [], isSure: Bool) {
        choices = [letter] + others.filter { $0 != letter }
        self.isSure = isSure
    }

    // MARK: Settling two

    /// How many times nearer one letter has to be than the other for a split to be settled.
    static let clear = 1.25

    /// Letters that Apple's reader takes for others even where it says the same twice: O is where a G hides.
    static let weak: [Character: [Character]] = [
        "O": ["G", "Q", "D"], "V": ["U"], "U": ["V"], "E": ["F", "K"], "S": ["J"], "M": ["N"], "D": ["O"], "H": ["K"],
        "G": ["O"],
    ]

    /// Two readings of one letter. Where they say the same, that is it. Where they differ it is the nearer, and only one of
    /// those two. `far` is how far the letter is from each letter as it is known to be written.
    static func settle(_ first: Character?, _ second: Character?, far: (Character) -> Double) -> LetterReading {
        // Each asked for once: it is the slow part.
        let all = Dictionary(uniqueKeysWithValues: MadeUpLetters.alphabet.map { ($0, far($0)) })
        func distance(_ letter: Character) -> Double { all[letter] ?? 9 }
        func nearest(_ letters: [Character]) -> [Character] { letters.sorted { distance($0) < distance($1) } }
        var choices: [Character] = []
        func add(_ letters: [Character]) { for one in letters where !choices.contains(one) { choices.append(one) } }
        var isSure = false
        if let first, first == second {
            let rivals = (weak[first] ?? []).filter { distance($0) < distance(first) }
            add([first])
            add(nearest(rivals))
            isSure = rivals.isEmpty
        } else {
            let said = nearest([first, second].compactMap { $0 })
            add(said)
            isSure = said.count == 2 && distance(said[1]) >= distance(said[0]) * clear
        }
        if let top = choices.first { add(weak[top] ?? []) }
        add(Array(nearest(MadeUpLetters.alphabet).prefix(4)))
        return LetterReading(choices[0], others: choices, isSure: isSure)
    }
}

/// One letter to what it was taken for.
public protocol LetterReader: Sendable {
    /// In squares from its square's corner.
    func read(_ letter: [PenStroke]) async -> LetterReading
}

/// Lines to text: what an iPad's own recogniser does.
public protocol PageReader: Sendable {
    /// The lines as they stand, on a sheet measured in points. Nil where it makes nothing of them.
    func read(_ page: [PenStroke]) async -> String?
}

/// Somebody's own letters, which settle what they wrote better than anybody's. Nobody keeps any yet.
public protocol OwnLetters: Sendable {
    func shapes(of letter: Character) -> [LetterShape]
    /// They said that these lines are this letter.
    func putRight(_ letter: [PenStroke], as value: Character)
}

public struct NoOwnLetters: OwnLetters {
    public init() {}
    public func shapes(of letter: Character) -> [LetterShape] { [] }
    public func putRight(_ letter: [PenStroke], as value: Character) {}
}
