import XCTest

@testable import CrossyUI

/// The signed-in shell's places (DESIGN.md §4, "the tab bar"): two tabs, Rooms and Puzzles.
/// Settings is no tab: the person's avatar at the top of Rooms opens it as a sheet. The
/// `-i3Tab` launch fact still lands on each place, Settings as the sheet over Rooms.
final class ShellLaunchTests: XCTestCase {
    func test_theShellHasTwoTabs_RoomsThenPuzzles() {
        XCTAssertEqual(ShellTab.allCases, [.rooms, .puzzles])
    }

    func test_aPlainLaunchLandsOnRooms_withSettingsClosed() {
        XCTAssertEqual(ShellLaunch(i3Tab: nil), ShellLaunch(tab: .rooms, settingsOpen: false))
        XCTAssertEqual(ShellLaunch(i3Tab: "nonsense"), ShellLaunch(tab: .rooms, settingsOpen: false))
    }

    func test_thePuzzlesFact_landsOnPuzzles() {
        XCTAssertEqual(ShellLaunch(i3Tab: "puzzles"), ShellLaunch(tab: .puzzles, settingsOpen: false))
    }

    func test_theSettingsFact_opensSettingsOverRooms() {
        XCTAssertEqual(ShellLaunch(i3Tab: "settings"), ShellLaunch(tab: .rooms, settingsOpen: true))
    }
}
