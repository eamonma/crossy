// The menu of one clue (design/solve/ASKING.md A1, A3), as data: which clue a held square is about, and the
// items, section and submenu the system draws. Nothing here draws or times anything (AskMenuSystem).

import CrossyCopy

struct AskMenu: Equatable, Sendable {
    enum Choice: Hashable, Sendable {
        /// `asking.menu.everyone`.
        case everyone
        case person(String)
    }

    struct Item: Equatable, Sendable {
        let title: String
        let choice: Choice
        /// Nil for the call to everyone.
        let face: RosterMember?
        let isOn: Bool
    }

    enum Element: Equatable, Sendable {
        case item(Item)
        case section(title: String, [Element])
        case submenu(title: String, [Element])
    }

    let clue: ClueEntry
    let elements: [Element]

    /// The clue's name, and its text in full under it.
    var title: String { clue.text.isEmpty ? clue.spokenName : "\(clue.spokenName)\n\(clue.text)" }

    /// Nil with nobody to ask. `isResting` is the call button's own rest (A7).
    init?(clue: ClueEntry, people: AskPeople, isResting: Bool) {
        guard !people.isEmpty else { return nil }
        self.clue = clue
        var elements: [Element] = []
        if people.everyone {
            elements.append(
                .item(Item(title: Copy.asking.menu.everyone, choice: .everyone, face: nil, isOn: !isResting)))
        }
        if !people.room.isEmpty {
            elements.append(.section(title: Copy.asking.menu.people, people.room.map(Self.item)))
        }
        if !people.crews.isEmpty {
            let crews = Element.section(title: Copy.asking.crews.note, people.crews.map(Self.item))
            elements.append(.submenu(title: Copy.asking.menu.crews, [crews]))
        }
        self.elements = elements
    }

    private static func item(_ person: RosterMember) -> Element {
        .item(
            Item(
                title: AskWords.name(person.displayName), choice: .person(person.userId),
                face: person.atFullStrength, isOn: true))
    }
}

/// A square of the board, held, and the menu of its clue.
struct HeldSquare: Equatable, Sendable {
    let cell: Int
    let menu: AskMenu

    /// Where the cursor goes as the menu opens: the held square, in the clue's own direction.
    var selection: GridSelection { GridSelection(cell: cell, isAcross: menu.clue.isAcross) }

    /// The word through the square the way the reader is going. One that is filled in, or no word at all,
    /// gives way to the word that crosses it (A1). Both filled in is no clue (A4).
    static func clue(at cell: Int, isAcross: Bool, clues: ClueBook, filled: Set<Int>) -> ClueEntry? {
        [isAcross, !isAcross].lazy
            .compactMap { clues.clue(at: cell, isAcross: $0) }
            .first { !ClueBrowserList.isFilled($0, filled: filled) }
    }
}

/// What holding a square of the board does. The room's, handed down to the board.
@MainActor
struct BoardHold {
    /// Nil where the square has no menu now.
    let held: (Int) -> HeldSquare?
    /// The menu is up.
    let onOpen: (HeldSquare) -> Void
    let onChoose: (AskMenu.Choice, ClueEntry) -> Void

    /// The clue was filled in, or the puzzle ended, under an open menu (A4).
    func stillStands(_ square: HeldSquare) -> Bool {
        held(square.cell)?.menu.clue.id == square.menu.clue.id
    }
}
