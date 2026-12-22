// The iOS Solving registry (vectors/settings/solving.json; its README says what adding a
// setting takes). One entry per setting iOS carries, binding the manifest's id to its
// UserDefaults key and its NavigationSettingsStore property, and one per section with its
// demo. SettingsSolvingPage renders from here, so a new setting is one entry plus its store
// property. SolvingSettingsRegistryTests pins it to the manifest.
//
// Copy is held by catalog key, as the manifest names it, and read through CopyLookup, so the
// registry and the manifest compare key for key.

import CrossyCopy
import Foundation

/// The demo that leads a section (the manifest's `demo`).
enum SolvingDemo: String, Sendable {
    /// The CROSS trace (SolvingTrace).
    case route
    /// The clue hop (ClueHopTrace).
    case clueHop
    /// The swipe test pad (SwipeTestPad).
    case swipePad
    /// The board making room for a clue that names another (MakeRoomPicture).
    case makeRoom
}

/// A section of the Solving page.
struct SolvingGroup: Equatable, Sendable {
    let id: String
    /// The section title's copy key.
    let title: String
    let demo: SolvingDemo?
    /// The section footer's copy key, if it has its own (the page footer closes the last).
    let footer: String?
}

/// One setting on the Solving page.
@MainActor
struct SolvingSetting {
    struct Option: Equatable {
        /// The manifest's option value.
        let value: String
        /// Copy keys.
        let label: String
        let explanation: String?
    }

    enum Kind: Equatable {
        case toggle
        case choice([Option])
    }

    /// How the page reads and writes the store.
    enum Access {
        case toggle(ReferenceWritableKeyPath<NavigationSettingsStore, Bool>)
        /// The value as the manifest's option value.
        case choice(
            get: (NavigationSettingsStore) -> String,
            set: (NavigationSettingsStore, String) -> Void)
    }

    let id: String
    let group: String
    let kind: Kind
    /// Copy keys: `title`, plus `on` and `off` for a switch.
    let copy: [String: String]
    /// The UserDefaults key NavigationSettingsStore keeps it under.
    let storedKey: String
    let access: Access
    /// The demo that plays its steps when it changes, or nil.
    let replays: SolvingDemo?
    /// iOS may hold the switch on whatever is stored (Increase Contrast holds the board's
    /// outlined marks); the page shows the effective value and disables the switch.
    var heldBySystem: Bool = false
}

@MainActor
enum SolvingSettingsRegistry {
    static let groups: [SolvingGroup] = [
        SolvingGroup(
            id: "withinWord", title: "settings.solving.group.withinWord", demo: .route,
            footer: nil),
        SolvingGroup(
            id: "betweenClues", title: "settings.solving.group.betweenClues", demo: .clueHop,
            footer: nil),
        SolvingGroup(
            id: "touch", title: "settings.solving.group.touch", demo: .swipePad,
            footer: "settings.solving.swipe.footer"),
        SolvingGroup(
            id: "board", title: "settings.solving.board.title", demo: .makeRoom, footer: nil),
    ]

    private typealias Key = NavigationSettingsStore.Key

    /// A switch whose copy keys are `<prefix>.title`, `.on` and `.off`.
    private static func toggle(
        _ id: String, group: String, copy prefix: String, storedKey: String,
        _ keyPath: ReferenceWritableKeyPath<NavigationSettingsStore, Bool>,
        replays: SolvingDemo?, heldBySystem: Bool = false
    ) -> SolvingSetting {
        SolvingSetting(
            id: id, group: group, kind: .toggle,
            copy: ["title": "\(prefix).title", "on": "\(prefix).on", "off": "\(prefix).off"],
            storedKey: storedKey, access: .toggle(keyPath), replays: replays,
            heldBySystem: heldBySystem)
    }

    /// Every setting iOS carries, in page order (section by section).
    static let all: [SolvingSetting] = [
        toggle(
            "skipFilledInWord", group: "withinWord", copy: "settings.solving.skipFilled",
            storedKey: Key.skipFilledInWord, \.skipFilledInWord, replays: .route),
        SolvingSetting(
            id: "endOfWord", group: "withinWord",
            kind: .choice([
                .init(
                    value: "firstBlank", label: "settings.solving.endOfWord.firstBlank",
                    explanation: "settings.solving.endOfWord.firstBlankExplanation"),
                .init(
                    value: "nextClue", label: "settings.solving.endOfWord.nextClue",
                    explanation: "settings.solving.endOfWord.nextClueExplanation"),
            ]),
            copy: ["title": "settings.solving.endOfWord.title"],
            storedKey: Key.endOfWordIsNextClue,
            access: .choice(
                get: { $0.endOfWordIsNextClue ? "nextClue" : "firstBlank" },
                set: { $0.endOfWordIsNextClue = $1 == "nextClue" }),
            replays: .route),
        toggle(
            "spaceSwitchesDirection", group: "withinWord", copy: "settings.solving.space",
            storedKey: Key.spaceSwitchesDirection, \.spaceSwitchesDirection, replays: nil),
        toggle(
            "skipFinishedClues", group: "betweenClues", copy: "settings.solving.skipFinished",
            storedKey: Key.skipFinishedClues, \.skipFinishedClues, replays: .clueHop),
        toggle(
            "backspaceIntoPreviousWord", group: "betweenClues",
            copy: "settings.solving.backspace", storedKey: Key.backspaceIntoPreviousWord,
            \.backspaceIntoPreviousWord, replays: .clueHop),
        SolvingSetting(
            id: "swipeSensitivity", group: "touch",
            kind: .choice(
                SwipeSensitivity.allCases.map {
                    .init(
                        value: $0.rawValue, label: "settings.solving.swipe.\($0.rawValue)",
                        explanation: nil)
                }),
            copy: ["title": "settings.solving.swipe.title"],
            storedKey: Key.swipeSensitivity,
            access: .choice(
                get: { $0.swipeSensitivity.rawValue },
                set: { store, value in
                    if let preset = SwipeSensitivity(rawValue: value) {
                        store.swipeSensitivity = preset
                    }
                }),
            replays: nil),
        // It replays nothing: the switch moves its picture directly (MakeRoomPictureView).
        toggle(
            "makeRoom", group: "board", copy: "settings.solving.board.makeRoom",
            storedKey: Key.makesRoom, \.makesRoom, replays: nil),
        toggle(
            "outlinedBoardMarks", group: "board", copy: "settings.solving.board.outline",
            storedKey: Key.outlinedBoardMarks, \.outlinedBoardMarks, replays: nil,
            heldBySystem: true),
    ]

    /// The settings in one section, in order.
    static func settings(in group: String) -> [SolvingSetting] {
        all.filter { $0.group == group }
    }

    /// The entry for a manifest id, nil for one iOS does not carry.
    static func setting(_ id: String) -> SolvingSetting? {
        all.first { $0.id == id }
    }

    /// A copy key's text in the Settings table, "" when absent (the tests hold every key).
    static func text(_ key: String) -> String {
        CopyLookup.string(key, table: "Settings") ?? ""
    }
}
