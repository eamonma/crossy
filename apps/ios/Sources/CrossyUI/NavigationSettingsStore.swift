// The per-device Solving preferences, persisted in UserDefaults (personal-settings
// slice 1; the board's mark style joined in 17.3). Client-local and off the wire
// entirely: these knobs shape where this device's cursor lands, how its swipes read, and
// how its own board paints, so they never touch the shared board (INV-6 is unaffected;
// nothing here is a game mutation). The first local-prefs surface in the
// iOS app, so it sets the convention: an @Observable store over the standard defaults,
// injected once at the app root and read live, so a change in Settings reaches an open
// room without a restart (the store's `prefs` closure is re-read on every keystroke).
//
// The iOS defaults: skip filled cells, wrap to the word's first blank, and Backspace on
// an empty first square moves into the previous word (on, as on the NYT mobile player;
// owner ruling 2026-12-05). AD-2 holds: the store maps to BoardNavigation's plain prefs,
// never to a CrossyEngine type.

import CrossyStore
import Foundation
import Observation

@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class NavigationSettingsStore {
    /// The defaults keys. Namespaced so a future prefs surface never collides. The Solving
    /// registry (SolvingSettingsRegistry) binds each setting to its key; a shipped key never
    /// changes, so a choice already made survives.
    enum Key {
        static let skipFilledInWord = "nav.skipFilledInWord"
        static let endOfWordIsNextClue = "nav.endOfWordIsNextClue"
        static let backspaceIntoPreviousWord = "nav.backspaceIntoPreviousWord"
        static let spaceSwitchesDirection = "nav.spaceSwitchesDirection"
        static let skipFinishedClues = "nav.skipFinishedClues"
        static let swipeSensitivity = "input.swipeSensitivity"
        static let makesRoom = "board.makeRoom"
        static let outlinedBoardMarks = "board.outlinedMarks"
        static let plainGrid = "board.plainGrid"
    }

    @ObservationIgnored private let defaults: UserDefaults

    /// On (the NYT default, and the pre-slice iOS behavior): typing advances past
    /// already-filled cells to the next blank inside the word. Off: advance to the
    /// immediately next cell of the word regardless of fill.
    public var skipFilledInWord: Bool {
        didSet { defaults.set(skipFilledInWord, forKey: Key.skipFilledInWord) }
    }

    /// True selects "move to the next clue" the moment the word fills; false (the
    /// pre-slice default) keeps the wrap-to-first-blank behavior. Stored as the boolean
    /// the picker toggles, mapped to `EndOfWord` at the boundary.
    public var endOfWordIsNextClue: Bool {
        didSet { defaults.set(endOfWordIsNextClue, forKey: Key.endOfWordIsNextClue) }
    }

    /// On (the iOS default, as on the NYT mobile player): Backspace on an empty first
    /// square moves to the end of the previous clue and clears that square. Off:
    /// Backspace stops at the start of the word (owner ruling 2026-12-05). The Solving
    /// page's Backspace switch writes it.
    public var backspaceIntoPreviousWord: Bool {
        didSet {
            defaults.set(backspaceIntoPreviousWord, forKey: Key.backspaceIntoPreviousWord)
        }
    }

    /// Off (the default everywhere): Space clears the square and advances. On: Space
    /// toggles across/down in place and writes nothing, as the NYT player does (owner
    /// ruling 2026-12-15). Stored as a boolean, mapped to `BoardNavigation.Space` at the
    /// boundary. The Solving page's Space switch writes it.
    public var spaceSwitchesDirection: Bool {
        didSet { defaults.set(spaceSwitchesDirection, forKey: Key.spaceSwitchesDirection) }
    }

    /// On (the default everywhere, the behavior before it was a choice): Tab, Next clue and
    /// the clue swipes pass over clues whose squares are all filled. Off: they take the
    /// adjacent clue, full or not (owner ruling 2026-12-19). The Solving page's Skip
    /// finished clues switch writes it.
    public var skipFinishedClues: Bool {
        didSet { defaults.set(skipFinishedClues, forKey: Key.skipFinishedClues) }
    }

    /// How readily a swipe on the grid turns the page (root DESIGN.md §5): Relaxed
    /// accepts shorter, looser swipes, Precise waits for a deliberate one. Standard is
    /// the pre-preference behavior. Stored as the raw case string, mapped to the pure
    /// SwipeTuning at the board's boundary (`swipeTuning`).
    public var swipeSensitivity: SwipeSensitivity {
        didSet { defaults.set(swipeSensitivity.rawValue, forKey: Key.swipeSensitivity) }
    }

    /// On (the default everywhere): while your clue names another clue, friends' marks and the
    /// stickers step back and that word comes forward (design/solve/SALIENCE.md Y4). The
    /// Solving page's Make room for cross-references switch writes it, and an open room's
    /// board follows on its next render.
    public var makesRoom: Bool {
        didSet { defaults.set(makesRoom, forKey: Key.makesRoom) }
    }

    /// The Solving page's other Board switch, Outline cursors and words: off (the default)
    /// draws the board's tint marks, on draws the outlined ones (owner ruling
    /// 2026-12-05). The room resolves it with iOS Increase Contrast through
    /// BoardMarkStyle.effective, so this stores only what the person chose. It lives here,
    /// beside swipe sensitivity, because this is the Solving page's one per-device store:
    /// every room already reads it live, so the switch reaches an open board on its next
    /// render with no new seam.
    public var outlinedBoardMarks: Bool {
        didSet { defaults.set(outlinedBoardMarks, forKey: Key.outlinedBoardMarks) }
    }

    /// Off (the default everywhere): a maker's picture is drawn on the board (PROTOCOL.md section 12, "A
    /// picture on the board"). On, it is left out, on this device alone. The switch is in the room, on the facts
    /// sheet of a puzzle that has a picture, and not on the Solving page.
    public var plainGrid: Bool {
        didSet { defaults.set(plainGrid, forKey: Key.plainGrid) }
    }

    /// Reads any persisted values, else the pre-slice defaults. `UserDefaults.bool`
    /// returns false for an absent key, so an unset device would read `skipFilledInWord`
    /// and `backspaceIntoPreviousWord` false by mistake; the presence check restores the
    /// true defaults explicitly.
    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.skipFilledInWord =
            defaults.object(forKey: Key.skipFilledInWord) as? Bool ?? true
        self.endOfWordIsNextClue = defaults.bool(forKey: Key.endOfWordIsNextClue)
        self.backspaceIntoPreviousWord =
            defaults.object(forKey: Key.backspaceIntoPreviousWord) as? Bool ?? true
        self.spaceSwitchesDirection = defaults.bool(forKey: Key.spaceSwitchesDirection)
        self.skipFinishedClues =
            defaults.object(forKey: Key.skipFinishedClues) as? Bool ?? true
        // Absent (an unset device) or an unrecognized string both resolve to the
        // standard preset, the pre-preference behavior; only a stored, recognized
        // case moves off it.
        self.swipeSensitivity =
            (defaults.string(forKey: Key.swipeSensitivity)).flatMap(SwipeSensitivity.init)
            ?? .standard
        // `bool` reads a launch line's `-board.makeRoom NO` too.
        self.makesRoom =
            defaults.object(forKey: Key.makesRoom) == nil || defaults.bool(forKey: Key.makesRoom)
        self.outlinedBoardMarks = defaults.bool(forKey: Key.outlinedBoardMarks)
        self.plainGrid = defaults.bool(forKey: Key.plainGrid)
    }

    /// The store's prefs re-expressed for the navigation layer (BoardNavigation owns the
    /// plain type; AD-2 keeps the engine's out of these upper layers).
    public var navigationPrefs: BoardNavigation.NavigationPrefs {
        BoardNavigation.NavigationPrefs(
            skipFilledInWord: skipFilledInWord,
            endOfWord: endOfWordIsNextClue ? .nextClue : .firstBlank,
            backspaceIntoPreviousWord: backspaceIntoPreviousWord,
            space: spaceSwitchesDirection ? .switchDirection : .clearAndAdvance,
            skipFinishedClues: skipFinishedClues)
    }

    /// The stored preference resolved to the board's swipe thresholds, the one bridge
    /// SolveScreen reads into CrossyGridView (the navigationPrefs pattern for the grid's
    /// gesture layer).
    public var swipeTuning: SwipeTuning { swipeSensitivity.tuning }
}
