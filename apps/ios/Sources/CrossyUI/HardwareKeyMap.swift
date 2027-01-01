// The hardware keyboard map (design/solve/ACCESSIBILITY.md A8): a Bluetooth or Smart
// keyboard solves on iOS by the same keyboard map the web runs (apps/web/src/input/
// actions.ts keyEffect, root DESIGN.md section 5). The map is pure: a key press and the
// room's open surfaces in, one action out, so the macOS test host pins it and the
// navigation vectors run through it (HardwareKeyVectorTests). Every cursor rule stays in
// the engine: the actions land on SelectionModel, which goes through InputActions and
// BoardNavigation exactly as the deck does, with the person's navigation prefs.
//
// Where the web answers null (Enter, a Cmd, Ctrl or Option chord, a character outside
// A-Z0-9) the map answers nil and the system keeps the key. The iOS additions are the
// room's own surfaces and the rebus entry (design/solve/REBUS.md R3, R11 to R13): Escape
// closes the fan or the clue list, topmost first, and with nothing open it opens an entry,
// as Insert does. An open entry takes letters and digits, Backspace trims it, Return
// and Escape write it, the moves write it and then move (the model's job), and Space is
// held.

import Foundation

/// One hardware key, platform-neutral so the macOS host runs the map.
public enum HardwareKey: Hashable, Sendable {
    /// A key that produces text: its characters with Shift applied.
    case character(String)
    /// The key labelled delete on Apple keyboards, Backspace on others.
    case backspace
    /// Forward delete (fn-delete). The web aliases Delete to Backspace; so does the map.
    case deleteForward
    case leftArrow, rightArrow, upArrow, downArrow
    case tab
    case space
    case escape
    /// Insert, on keyboards that have it: opens a rebus entry, as on Across Lite (R3).
    case insert
    case returnKey

    /// Whether holding the key repeats it. UIKit sends one press for a held key outside a
    /// text field, so the room repeats the keys a solver holds: delete and the arrows.
    public var repeatsWhenHeld: Bool {
        switch self {
        case .backspace, .deleteForward, .leftArrow, .rightArrow, .upArrow, .downArrow:
            return true
        case .character, .tab, .space, .escape, .insert, .returnKey:
            return false
        }
    }
}

/// A key and the modifiers that decide whether it is the board's.
public struct HardwareKeyPress: Hashable, Sendable {
    public let key: HardwareKey
    public let shift: Bool
    public let command: Bool
    public let control: Bool
    public let option: Bool

    public init(key: HardwareKey, shift: Bool, command: Bool, control: Bool, option: Bool) {
        self.key = key
        self.shift = shift
        self.command = command
        self.control = control
        self.option = option
    }

    /// A UIKit key press (UIKey) as the map's, read by its HID usage (USB HID Usage Tables,
    /// keyboard page), never by its characters, which vary by keyboard and layout for the
    /// non-text keys. Caps Lock and the numeric pad flags are not chords, so only Shift,
    /// Command, Control and Option carry through.
    public init(
        hidUsage: Int, characters: String, shift: Bool, command: Bool, control: Bool,
        option: Bool
    ) {
        let mapped: HardwareKey
        switch hidUsage {
        case 0x28, 0x58: mapped = .returnKey  // Return, keypad Enter
        case 0x29: mapped = .escape
        case 0x2A: mapped = .backspace
        case 0x2B: mapped = .tab
        case 0x2C: mapped = .space
        case 0x49: mapped = .insert
        case 0x4C: mapped = .deleteForward
        case 0x4F: mapped = .rightArrow
        case 0x50: mapped = .leftArrow
        case 0x51: mapped = .downArrow
        case 0x52: mapped = .upArrow
        default: mapped = .character(characters)
        }
        self.init(key: mapped, shift: shift, command: command, control: control, option: option)
    }
}

/// The room's surfaces a key can act on, topmost first for Escape.
public struct HardwareKeyContext: Equatable, Sendable {
    public var rebusOpen: Bool
    public var fanOpen: Bool
    public var clueListOpen: Bool
    /// Whether this seat may open a rebus entry: a host or solver in an ongoing room (R4).
    /// When it may not, Escape and Insert stay the system's.
    public var canCompose: Bool
    /// A wide window, which has another layout to change to (Wide/).
    public var canChangeLayout: Bool

    public init(
        rebusOpen: Bool = false, fanOpen: Bool = false, clueListOpen: Bool = false,
        canCompose: Bool = true, canChangeLayout: Bool = false
    ) {
        self.rebusOpen = rebusOpen
        self.fanOpen = fanOpen
        self.clueListOpen = clueListOpen
        self.canCompose = canCompose
        self.canChangeLayout = canChangeLayout
    }
}

/// What a key does. The selection actions land on SelectionModel (`perform`); closing the
/// fan and the clue list is the room's.
public enum HardwareKeyAction: Equatable, Sendable {
    /// Letters, digits and Backspace: the deck's own path, so a rebus entry and the frozen
    /// rule behave exactly as they do under a finger.
    case deck(DeckKey)
    /// A letter typed with Shift held: placed in the other pencil mode, the mode itself
    /// unchanged (D33).
    case invertedLetter(Character)
    /// `.`: toggle pencil mode (D33), the web's shortcut.
    case togglePencil
    /// An arrow: along the current axis it moves one square, across it toggles in place.
    case arrow(isAcross: Bool, forward: Bool)
    /// Tab and Shift-Tab: the next or previous word.
    case word(forward: Bool)
    /// Space: clear the square and advance one square inside the word.
    case space
    /// One step of a held Delete: the deck's held Backspace (17.6), which never crosses
    /// into the previous word and reports when there is nothing left to do.
    case heldBackspace
    /// Escape or Insert with nothing open: a rebus entry on the cursor's square (R3).
    case openRebus
    /// Return or Escape on an open entry: write it and step on as a typed letter would (R12).
    case commitRebus
    case closeFan
    case closeClueList
    /// `\`: a wide window's other layout, the web's key for the clues. The room's, and no move on the board.
    case changeLayout
    /// Consumed with no effect: Space and Insert inside an open entry (R11).
    case hold

    /// A letter or a digit for the board.
    var isLetter: Bool {
        switch self {
        case .deck(.letter), .invertedLetter: true
        default: false
        }
    }
}

public enum HardwareKeyMap {
    /// The action for a key press in the room's current state, or nil when the key is
    /// not the board's and the system should keep it. `held` is a repeat of a key still
    /// down (HardwareKey.repeatsWhenHeld): Delete then takes the deck's held step.
    public static func action(
        for press: HardwareKeyPress, in context: HardwareKeyContext, held: Bool = false
    ) -> HardwareKeyAction? {
        // The web's first line: a Cmd, Ctrl or Option chord is never the board's.
        if press.command || press.control || press.option { return nil }
        let composing = context.rebusOpen
        switch press.key {
        case .character(" "), .space:
            return composing ? .hold : .space
        case .character("."):
            // The pencil toggle (D33). Inside an entry it flips the entry's mode (R11).
            return .togglePencil
        case .character("\\"):
            return context.canChangeLayout ? .changeLayout : nil
        case .character(let raw):
            // One ASCII letter or digit, folded ASCII-only (INV-1) by the deck's own
            // normalizer; anything else, accented letters included, is the system's.
            guard raw.utf8.count == 1, let value = InputActions.deckValue(raw),
                let glyph = value.first
            else { return nil }
            // Shift held inverts the pencil mode for this letter alone (D33); inside an
            // entry it is just a letter, since the entry is one value in one mode (R11).
            return press.shift && !composing ? .invertedLetter(glyph) : .deck(.letter(glyph))
        case .backspace, .deleteForward:
            return held ? .heldBackspace : .deck(.backspace)
        // The moves are the same inside an entry: the model writes it first, then moves (R13).
        case .leftArrow:
            return .arrow(isAcross: true, forward: false)
        case .rightArrow:
            return .arrow(isAcross: true, forward: true)
        case .upArrow:
            return .arrow(isAcross: false, forward: false)
        case .downArrow:
            return .arrow(isAcross: false, forward: true)
        case .tab:
            return .word(forward: !press.shift)
        case .returnKey:
            // The web's board leaves Enter alone; an open entry is written on it (R12).
            return composing ? .commitRebus : nil
        case .escape:
            // Topmost first (R3): an open entry is written, as on Return (R12), then the
            // fan closes, then the clue list; with nothing open, an entry opens.
            if composing { return .commitRebus }
            if context.fanOpen { return .closeFan }
            if context.clueListOpen { return .closeClueList }
            return context.canCompose ? .openRebus : nil
        case .insert:
            if composing { return .hold }
            return context.canCompose ? .openRebus : nil
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension SelectionModel {
    /// Performs a hardware key's selection action; false for the actions that belong to
    /// the room (closing the fan or the clue list), so the room can take them, and for a
    /// held Delete with nothing left to do, which ends the repeat.
    @discardableResult
    public func perform(_ action: HardwareKeyAction) -> Bool {
        switch action {
        case .heldBackspace:
            return repeatBackspace()
        case .deck(let key):
            press(key)
        case .invertedLetter(let glyph):
            press(.letter(glyph), invertsPencil: true)
        case .togglePencil:
            togglePencil()
        case .arrow(let isAcross, let forward):
            arrow(isAcross: isAcross, forward: forward)
        case .word(let forward):
            swipe(forward ? .nextWord : .previousWord)
        case .space:
            space()
        case .openRebus:
            openRebus()
        case .commitRebus:
            commitRebus()
        case .hold:
            break
        case .closeFan, .closeClueList, .changeLayout:
            return false
        }
        return true
    }
}
