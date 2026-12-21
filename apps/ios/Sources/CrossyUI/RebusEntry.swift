// The rebus entry (design/solve/REBUS.md): several letters composed for one square, as pure
// state the selection model holds while it is open. The Swift twin of apps/web/src/input/rebus.ts.
// It opens holding what the square holds, selected, so the first letter replaces it and Backspace
// clears it, as any text field does (R5). Letters grow it to the wire's cap of 10 (R9; PROTOCOL.md
// section 3). Every way out but emptying it writes what it shows; an entry that ends where it began
// writes nothing, so opening one by accident costs nothing (R14, R16).

/// One rebus entry in flight.
public struct RebusEntry: Equatable, Sendable {
    /// The wire's value cap (PROTOCOL.md section 3): 1 to 10 characters.
    public static let cap = 10

    /// The square being composed for.
    public let cell: Int
    /// What the square held when the entry opened; empty for an empty square.
    public let seed: String
    /// What the entry shows, ASCII uppercase A-Z0-9.
    public private(set) var letters: String
    /// The opening value is selected: the next letter replaces it, Backspace clears it.
    public private(set) var selected: Bool

    /// Open an entry on `cell` holding `value`, the square's rendered value (INV-10), or nil.
    public static func open(cell: Int, value: String?) -> RebusEntry {
        let seed = value ?? ""
        return RebusEntry(cell: cell, seed: seed, letters: seed, selected: !seed.isEmpty)
    }

    /// What a typed character does to the entry.
    public enum Typing: Equatable, Sendable {
        case grew(RebusEntry)
        /// An eleventh letter, refused (R9): the room shows and says the cap.
        case full
        /// Outside A-Z0-9: held, so it never reaches the board.
        case ignored
    }

    /// A typed character, folded ASCII-only (INV-1).
    public func typing(_ character: Character) -> Typing {
        guard let glyph = InputActions.deckValue(String(character)) else { return .ignored }
        var next = self
        if selected {
            next.letters = glyph
            next.selected = false
            return .grew(next)
        }
        guard letters.count < Self.cap else { return .full }
        next.letters += glyph
        return .grew(next)
    }

    /// Backspace: clears a selected value, trims one letter, or, already empty, closes: nil (R15).
    public func backspace() -> RebusEntry? {
        var next = self
        if selected {
            next.letters = ""
            next.selected = false
            return next
        }
        guard !letters.isEmpty else { return nil }
        next.letters.removeLast()
        return next
    }

    /// A tap on the lens or its square: keep the opening value and add to it (R18).
    public func kept() -> RebusEntry {
        var next = self
        next.selected = false
        return next
    }

    /// What leaving the entry writes: its letters, or nothing when it is empty or unchanged (R14).
    public var write: (cell: Int, value: String)? {
        guard !letters.isEmpty, letters != seed else { return nil }
        return (cell, letters)
    }
}
