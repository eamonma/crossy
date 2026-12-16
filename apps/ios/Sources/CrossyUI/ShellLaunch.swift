// The signed-in shell's places (DESIGN.md §4, "the tab bar"): the system tab bar carries two,
// Rooms and Puzzles. Settings is no tab (owner ruling 2026-12-16): the person's avatar at the top
// of Rooms opens it as a sheet, the account button of the App Store and Music. Pure, so the
// shell's shape and its launch fact are pinned in ShellLaunchTests.

/// The shell's tabs, in the bar's order.
public enum ShellTab: Hashable, CaseIterable, Sendable {
    case rooms, puzzles
}

/// Where the shell opens: a tab, and whether Settings stands open over it. Built from the
/// `-i3Tab puzzles|settings` launch fact (fixture demos and screenshots of a specific place):
/// `settings` opens the Settings sheet over Rooms, the home it rises from; absent or
/// unrecognized lands on Rooms.
public struct ShellLaunch: Equatable, Sendable {
    public let tab: ShellTab
    public let settingsOpen: Bool

    public init(tab: ShellTab, settingsOpen: Bool) {
        self.tab = tab
        self.settingsOpen = settingsOpen
    }

    public init(i3Tab: String?) {
        switch i3Tab {
        case "puzzles": self.init(tab: .puzzles, settingsOpen: false)
        case "settings": self.init(tab: .rooms, settingsOpen: true)
        default: self.init(tab: .rooms, settingsOpen: false)
        }
    }
}
