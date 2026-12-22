// What VoiceOver says on the solve screen (design/solve/ACCESSIBILITY.md, "VoiceOver: a
// way to solve"). Words first: the clue slot is the hub, and its value carries the word's
// number, direction and length, the clue, the pattern of filled and empty squares and the
// square you are on. The words are in copy/solve.yaml and copy/room.yaml; this composes
// them, and every spoken line is one whole catalog message with args, never joined
// fragments (docs/design/copy-catalog.md §8), so a translator can order it freely. The one
// rule kept in code: a clue gets a full stop unless it already ends in punctuation, since
// clue text is the puzzle's own. CopyRatchetTests fails on an English literal here.

import CrossyCopy

public enum ClueSpeech {
    // MARK: The slot

    /// The slot's name: short and stable, so Voice Control answers to it and VoiceOver
    /// reads the clue as the value.
    public static var slotLabel: String { Copy.solve.slot.name }
    public static var slotInputLabels: [String] { [Copy.solve.slot.name, Copy.solve.clueList.name] }

    public static func slotHint(listOpen: Bool) -> String {
        listOpen ? Copy.solve.clueList.hide : Copy.solve.clueList.show
    }

    /// The slot's value for a word (solve.speech.word, or .wordAtSquare when the cursor is
    /// in it). `squares` are the word's values in reading order (nil for an empty square);
    /// `cursor` is the cursor's index in the word, nil when it is elsewhere.
    public static func slotValue(
        number: Int, isAcross: Bool, clue: String, squares: [String?], cursor: Int?
    ) -> String {
        let label = Copy.solve.clueName(
            number: number, direction: CopyDirection(isAcross: isAcross).rawValue)
        let spelled = pattern(squares)
        guard let cursor else {
            return Copy.solve.speech.word(
                label: label, letters: squares.count, clue: sentence(clue), pattern: spelled)
        }
        return Copy.solve.speech.wordAtSquare(
            label: label, letters: squares.count, clue: sentence(clue), pattern: spelled,
            square: cursor + 1)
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

    /// The word's squares as VoiceOver reads them (solve.speech.pattern): letters spelled
    /// one by one, a run of empty squares as a count (the run that opens the pattern starts
    /// the sentence), a rebus square as its whole value, a word with no letters as its own
    /// message. The pieces join as a list read in a row.
    public static func pattern(_ squares: [String?]) -> String {
        guard squares.contains(where: { $0 != nil }) else {
            return Copy.solve.speech.pattern.empty
        }
        var parts: [String] = []
        var blanks = 0
        func flush() {
            guard blanks > 0 else { return }
            parts.append(
                parts.isEmpty
                    ? Copy.solve.speech.pattern.blanksFirst(count: blanks)
                    : Copy.solve.speech.pattern.blanks(count: blanks))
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
        return CopyList.series(parts)
    }

    public static var noWord: String { Copy.solve.speech.noWord }

    // MARK: The rebus entry (design/solve/REBUS.md R25 to R27)

    /// An entry's spoken value: what it holds, or that it is empty.
    public static func rebusValue(buffer: String) -> String {
        buffer.isEmpty
            ? Copy.solve.rebus.speech.empty : Copy.solve.rebus.speech.value(letters: buffer)
    }

    /// What opening an entry speaks, in order: the entry, then the first-time line when it shows.
    /// Two whole lines, never joined.
    public static func rebusOpening(letters: String, hint: Bool) -> [String] {
        [rebusValue(buffer: letters)] + (hint ? [rebusHint] : [])
    }

    /// The first-time line (R25).
    public static var rebusHint: String { Copy.solve.rebus.hint }
    /// The cap's line (R9), shown and spoken when an eleventh letter is refused.
    public static var rebusFull: String { Copy.solve.rebus.full(count: RebusEntry.cap) }
    /// The lens's name (R27).
    public static var rebusLensLabel: String { Copy.solve.rebus.start }
    /// The lens's one action (R27): write the entry, as the Done key does.
    public static var rebusDoneAction: String { Copy.solve.rebus.commit }

    // MARK: The slot's custom actions

    /// Names the direction the action switches to.
    public static func switchDirectionAction(isAcross: Bool) -> String {
        Copy.solve.switchDirection(direction: CopyDirection(isAcross: !isAcross).rawValue)
    }

    public static var rebusAction: String { Copy.solve.rebus.start }
    public static var clueListAction: String { Copy.solve.clueList.name }

    // MARK: The direction key

    /// The verb row's direction key: a stable name, the axis as its value.
    public static var directionKeyLabel: String { Copy.solve.directionKey.name }
    /// The pencil key's name and hint (D33). Its on or off is the toggle trait's to speak.
    public static var pencilKeyLabel: String { Copy.solve.pencil.name }
    public static var pencilKeyHint: String { Copy.solve.pencil.hint }
    public static var directionKeyInputLabels: [String] {
        [
            Copy.solve.directionKey.name, directionName(isAcross: true),
            directionName(isAcross: false), Copy.solve.directionKey.alias,
        ]
    }

    public static func directionName(isAcross: Bool) -> String {
        Copy.solve.direction.name(direction: CopyDirection(isAcross: isAcross).rawValue)
    }

    /// Names the direction a tap switches to.
    public static func directionKeyHint(isAcross: Bool) -> String {
        Copy.solve.directionKey.hint(direction: CopyDirection(isAcross: !isAcross).rawValue)
    }

    // MARK: The deck and the verb row

    /// A deck key's name: its letter, or its act.
    public static func deckKeyLabel(_ key: DeckKey, rebusOpen: Bool) -> String {
        switch key {
        case .letter(let character): return String(character)
        case .backspace: return Copy.solve.keys.delete
        case .rebus: return rebusOpen ? Copy.solve.rebus.commit : Copy.solve.rebus.start
        }
    }

    public static var previousClueKey: String { Copy.solve.previousClue }
    public static var nextClueKey: String { Copy.solve.nextClue }
    public static var reactKey: String { Copy.room.reactions.react }

    /// The React key's value: open while the fan stands, nothing while it is closed.
    public static func reactKeyValue(open: Bool) -> String {
        open ? Copy.room.reactions.isOpen : ""
    }

    /// An emoji key of the open fan. VoiceOver speaks the emoji's name.
    public static func reactWith(_ emoji: String) -> String {
        Copy.room.reactions.send(emoji: emoji)
    }

    /// Where a reaction will land in the endgame, which shows no cursor: the ringed square, by
    /// its row and column counted from 1.
    public static func reactLandsOn(cell: Int, cols: Int) -> String {
        let width = max(1, cols)
        return Copy.room.reactions.landsOn(row: cell / width + 1, column: cell % width + 1)
    }

    // MARK: The clue list

    /// A list row (solve.speech.clue): the clue's spoken name, where the eye reads the tag.
    public static func listRow(number: Int, isAcross: Bool, clue: String) -> String {
        Copy.solve.speech.clue(
            label: Copy.solve.clueName(
                number: number, direction: CopyDirection(isAcross: isAcross).rawValue),
            clue: clue)
    }

    /// The same for a row of the live list, which says when your clue names it: what the row's
    /// tint shows (solve.speech.linkedClue; design/solve/SALIENCE.md Y20).
    public static func listRow(_ row: ClueBrowserList.Row) -> String {
        let clue = row.clue
        guard row.isReferenced else {
            return listRow(number: clue.number, isAcross: clue.isAcross, clue: clue.text)
        }
        return Copy.solve.speech.linkedClue(
            label: Copy.solve.clueName(
                number: clue.number, direction: CopyDirection(isAcross: clue.isAcross).rawValue),
            clue: clue.text)
    }

    // MARK: Helpers

    /// A clue as a sentence: its own closing punctuation kept, a full stop otherwise.
    static func sentence(_ text: String) -> String {
        guard let last = text.last else { return text }
        return ".?!".contains(last) ? text : text + "."
    }
}
