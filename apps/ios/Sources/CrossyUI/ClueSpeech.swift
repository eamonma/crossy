// What VoiceOver says on the solve screen (design/solve/ACCESSIBILITY.md, "VoiceOver: a
// way to solve"). Words first: the clue slot is the hub, and its value carries the word's
// number, direction and length, the clue, the pattern of filled and empty squares and the
// square you are on. Every spoken string on the screen lives here, pinned verbatim by
// ClueSpeechTests, and is built from whole-sentence templates so it can be localized as
// sentences, not fragments. Copy follows design/post-game/RETHINK.md section 5: counts as
// digits, no praise, no em dashes.

public enum ClueSpeech {
    // MARK: The slot

    /// The slot's name: short and stable, so Voice Control answers to it and VoiceOver
    /// reads the clue as the value.
    public static let slotLabel = "Clue"
    public static let slotInputLabels = ["Clue", "Clue list"]

    public static func slotHint(listOpen: Bool) -> String {
        listOpen ? "Hides the clue list." : "Shows all clues."
    }

    /// The slot's value for a word: "6 Across, 8 letters. <clue>. P, 5 blank, T, blank.
    /// Square 2." `squares` are the word's values in reading order (nil for an empty
    /// square); `cursor` is the cursor's index in the word, nil when it is elsewhere.
    public static func slotValue(
        number: Int, isAcross: Bool, clue: String, squares: [String?], cursor: Int?
    ) -> String {
        let heading = wordHeading(number: number, isAcross: isAcross, length: squares.count)
        let body = "\(heading) \(sentence(clue)) \(pattern(squares))."
        guard let cursor else { return body }
        return "\(body) Square \(cursor + 1)."
    }

    /// The slot's value for a clue on the board: `value` reads a square's rendered value
    /// (INV-10's composite), `cursorCell` is the cursor's square.
    public static func slotValue(
        entry: ClueEntry, value: (Int) -> String?, cursorCell: Int?
    ) -> String {
        slotValue(
            number: entry.number, isAcross: entry.isAcross, clue: entry.text,
            squares: entry.cells.map(value),
            cursor: cursorCell.flatMap { entry.cells.firstIndex(of: $0) })
    }

    /// "6 Across, 8 letters."
    static func wordHeading(number: Int, isAcross: Bool, length: Int) -> String {
        let letters = length == 1 ? "1 letter" : "\(length) letters"
        return "\(number) \(directionName(isAcross: isAcross)), \(letters)."
    }

    /// The word's squares as VoiceOver reads them: letters spelled one by one, a run of
    /// empty squares as a count, a rebus square as its whole value, an empty word as
    /// "Empty". Sentence case, since it starts a sentence.
    public static func pattern(_ squares: [String?]) -> String {
        guard squares.contains(where: { $0 != nil }) else { return "Empty" }
        var parts: [String] = []
        var blanks = 0
        func flush() {
            guard blanks > 0 else { return }
            parts.append(blanks == 1 ? "blank" : "\(blanks) blank")
            blanks = 0
        }
        for square in squares {
            if let square {
                flush()
                parts.append(square)
            } else {
                blanks += 1
            }
        }
        flush()
        return capitalizedFirst(parts.joined(separator: ", "))
    }

    public static let noWord = "No word here."

    public static func rebusValue(buffer: String) -> String {
        buffer.isEmpty ? "Rebus entry, empty." : "Rebus entry, \(buffer)."
    }

    // MARK: The slot's custom actions

    public static func switchDirectionAction(isAcross: Bool) -> String {
        isAcross ? "Switch to Down" : "Switch to Across"
    }

    public static let rebusAction = "Rebus"
    public static let clueListAction = "Clue list"

    // MARK: The direction key

    /// The verb row's direction key: a stable name, the axis as its value.
    public static let directionKeyLabel = "Direction"
    public static let directionKeyInputLabels = ["Direction", "Across", "Down", "Switch direction"]

    public static func directionName(isAcross: Bool) -> String {
        isAcross ? "Across" : "Down"
    }

    public static func directionKeyHint(isAcross: Bool) -> String {
        isAcross ? "Switches to Down." : "Switches to Across."
    }

    // MARK: The deck and the verb row

    /// A deck key's name: its letter, or its act.
    public static func deckKeyLabel(_ key: DeckKey, rebusOpen: Bool) -> String {
        switch key {
        case .letter(let character): return String(character)
        case .backspace: return "Delete"
        case .rebus: return rebusOpen ? "Commit rebus" : "Rebus"
        }
    }

    public static let previousClueKey = "Previous clue"
    public static let nextClueKey = "Next clue"
    public static let reactKey = "React"

    public static func reactKeyValue(open: Bool) -> String { open ? "Open" : "" }

    /// An emoji key of the open fan. VoiceOver speaks the emoji's name.
    public static func reactWith(_ emoji: String) -> String { "React with \(emoji)" }

    // MARK: The clue list

    /// A list row: "6 Across, <clue>", the number and direction in full where the eye
    /// reads the tag ("6A").
    public static func listRow(number: Int, isAcross: Bool, clue: String) -> String {
        "\(number) \(directionName(isAcross: isAcross)), \(clue)"
    }

    // MARK: Helpers

    /// A clue as a sentence: its own closing punctuation kept, a full stop otherwise.
    static func sentence(_ text: String) -> String {
        guard let last = text.last else { return text }
        return ".?!".contains(last) ? text : text + "."
    }

    /// ASCII-only capitalization of the first character (INV-1: no locale casing).
    static func capitalizedFirst(_ text: String) -> String {
        guard let first = text.unicodeScalars.first, first.value >= 0x61, first.value <= 0x7A
        else { return text }
        return String(Character(Unicode.Scalar(first.value - 0x20)!)) + text.dropFirst()
    }
}
