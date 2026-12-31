import Observation
import SwiftUI
import XCTest

@testable import CrossyStore
@testable import CrossyUI

// The per-device navigation-preferences store (personal-settings slice 1): the persistence
// convention this slice sets on iOS. An unset device must read the iOS defaults (skip
// filled on, wrap to first blank, backspace into previous word on), each write must
// survive a fresh read of the same defaults, and the mapping to BoardNavigation's plain
// prefs must be exact. A private, per-test suite keeps these off the real standard
// defaults.

@MainActor
final class NavigationSettingsStoreTests: XCTestCase {
    private var suiteName = ""
    private var defaults: UserDefaults!

    override func setUp() {
        super.setUp()
        suiteName = "test.nav.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suiteName)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suiteName)
        super.tearDown()
    }

    func test_unsetDevice_readsTheIOSDefaults_backspaceIntoPreviousWordOn() {
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertTrue(store.skipFilledInWord)
        XCTAssertFalse(store.endOfWordIsNextClue)
        // iOS defaults it on, as the NYT mobile player does (owner ruling 2026-12-05).
        XCTAssertTrue(store.backspaceIntoPreviousWord)
    }

    func test_skipFinishedClues_defaultsOn_persists_andReachesTheNavigationPrefs() {
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertTrue(store.skipFinishedClues)
        XCTAssertTrue(store.navigationPrefs.skipFinishedClues)
        store.skipFinishedClues = false
        XCTAssertEqual(defaults.object(forKey: "nav.skipFinishedClues") as? Bool, false)
        let fresh = NavigationSettingsStore(defaults: defaults)
        XCTAssertFalse(fresh.skipFinishedClues)
        XCTAssertFalse(fresh.navigationPrefs.skipFinishedClues)
    }

    func test_defaultMappedPrefs_areSkipOnFirstBlankBackspaceOn() {
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertEqual(
            store.navigationPrefs,
            BoardNavigation.NavigationPrefs(
                skipFilledInWord: true, endOfWord: .firstBlank,
                backspaceIntoPreviousWord: true))
    }

    func test_writes_persistAcrossAFreshRead_perDevice() {
        let first = NavigationSettingsStore(defaults: defaults)
        first.skipFilledInWord = false
        first.endOfWordIsNextClue = true
        first.backspaceIntoPreviousWord = false

        let second = NavigationSettingsStore(defaults: defaults)
        XCTAssertFalse(second.skipFilledInWord)
        XCTAssertTrue(second.endOfWordIsNextClue)
        XCTAssertFalse(second.backspaceIntoPreviousWord)
        XCTAssertEqual(
            second.navigationPrefs,
            BoardNavigation.NavigationPrefs(
                skipFilledInWord: false, endOfWord: .nextClue,
                backspaceIntoPreviousWord: false))
    }

    func test_endOfWordBoolean_mapsToBehavior() {
        let store = NavigationSettingsStore(defaults: defaults)
        store.endOfWordIsNextClue = true
        XCTAssertEqual(store.navigationPrefs.endOfWord, .nextClue)
        store.endOfWordIsNextClue = false
        XCTAssertEqual(store.navigationPrefs.endOfWord, .firstBlank)
    }

    // MARK: - Space (owner ruling 2026-12-15; space-switch-direction.json)

    func test_unsetDevice_spaceClearsAndAdvances_theDefaultEverywhere() {
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertFalse(store.spaceSwitchesDirection)
        XCTAssertEqual(store.navigationPrefs.space, .clearAndAdvance)
    }

    func test_spaceSwitchesDirection_persistsAndMapsToTheBehavior() {
        let first = NavigationSettingsStore(defaults: defaults)
        first.spaceSwitchesDirection = true
        XCTAssertEqual(first.navigationPrefs.space, .switchDirection)

        let second = NavigationSettingsStore(defaults: defaults)
        XCTAssertTrue(second.spaceSwitchesDirection)
        XCTAssertEqual(second.navigationPrefs.space, .switchDirection)
    }

    /// The Space switch writes through the same binding SettingsScreen hands the Solving
    /// page (`$typingPrefs.spaceSwitchesDirection`): flipping it lands in the store,
    /// reaches the mapped prefs an open room reads, and survives a fresh read.
    func test_theSpaceSwitchBinding_writesThroughAndPersists_settingsUX() {
        let store = NavigationSettingsStore(defaults: defaults)
        let toggle = Bindable(store).spaceSwitchesDirection
        XCTAssertFalse(toggle.wrappedValue)

        toggle.wrappedValue = true
        XCTAssertTrue(store.spaceSwitchesDirection)
        XCTAssertEqual(store.navigationPrefs.space, .switchDirection)
        XCTAssertTrue(NavigationSettingsStore(defaults: defaults).spaceSwitchesDirection)

        toggle.wrappedValue = false
        XCTAssertEqual(store.navigationPrefs.space, .clearAndAdvance)
        XCTAssertFalse(NavigationSettingsStore(defaults: defaults).spaceSwitchesDirection)
    }

    // MARK: - The Backspace switch (design/settings/UX.md, Solving; 16.6b)

    /// The switch writes through the same binding SettingsScreen hands the Solving page
    /// (`$typingPrefs.backspaceIntoPreviousWord`): flipping it lands in the store,
    /// reaches the mapped prefs an open room reads, and survives a fresh read.
    func test_theBackspaceSwitchBinding_writesThroughAndPersists_settingsUX() {
        let store = NavigationSettingsStore(defaults: defaults)
        let toggle = Bindable(store).backspaceIntoPreviousWord
        XCTAssertTrue(toggle.wrappedValue)

        toggle.wrappedValue = false
        XCTAssertFalse(store.backspaceIntoPreviousWord)
        XCTAssertFalse(store.navigationPrefs.backspaceIntoPreviousWord)
        XCTAssertFalse(NavigationSettingsStore(defaults: defaults).backspaceIntoPreviousWord)

        toggle.wrappedValue = true
        XCTAssertTrue(NavigationSettingsStore(defaults: defaults).backspaceIntoPreviousWord)
    }

    /// The store publishes the change, so the page's explanation and any open room's
    /// prefs re-read it without a restart.
    func test_flippingBackspace_publishesToObservers_settingsUX() {
        let store = NavigationSettingsStore(defaults: defaults)
        let heard = Heard()
        withObservationTracking {
            _ = store.navigationPrefs
        } onChange: {
            heard.value = true
        }
        store.backspaceIntoPreviousWord = false
        XCTAssertTrue(heard.value)
    }

    /// onChange is @Sendable; it fires synchronously on this thread during the write.
    private final class Heard: @unchecked Sendable {
        var value = false
    }

    // MARK: - Swipe sensitivity (root DESIGN §5: the per-device preset)

    func test_unsetDevice_readsStandardSwipeSensitivity_rootDesign5() {
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertEqual(store.swipeSensitivity, .standard)
        XCTAssertEqual(store.swipeTuning, .standard)
    }

    func test_swipeSensitivity_persistsAcrossAFreshRead_rootDesign5() {
        let first = NavigationSettingsStore(defaults: defaults)
        first.swipeSensitivity = .precise

        let second = NavigationSettingsStore(defaults: defaults)
        XCTAssertEqual(second.swipeSensitivity, .precise)
        XCTAssertEqual(second.swipeTuning, .precise)
    }

    // MARK: - Make room for cross-references (design/settings/UX.md, Solving: Board)

    /// On for an unset device (design/solve/SALIENCE.md Y4), and off survives a fresh read.
    func test_Y4_makesRoom_defaultsOn_persistsOff_andPublishes() {
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertTrue(store.makesRoom)
        let heard = Heard()
        withObservationTracking {
            _ = store.makesRoom
        } onChange: {
            heard.value = true
        }
        store.makesRoom = false
        XCTAssertTrue(heard.value, "an open room hears of the change")
        XCTAssertEqual(defaults.object(forKey: "board.makeRoom") as? Bool, false)
        XCTAssertFalse(NavigationSettingsStore(defaults: defaults).makesRoom)
    }

    // MARK: - Plain grid (PROTOCOL.md section 12, "A picture on the board")

    /// Off for an unset device, kept on this device, and heard by an open room.
    func test_plainGrid_defaultsOff_persistsOn_andPublishes_PROTOCOL12() {
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertFalse(store.plainGrid)
        let heard = Heard()
        withObservationTracking {
            _ = store.plainGrid
        } onChange: {
            heard.value = true
        }
        store.plainGrid = true
        XCTAssertTrue(heard.value)
        XCTAssertEqual(defaults.object(forKey: "board.plainGrid") as? Bool, true)
        XCTAssertTrue(NavigationSettingsStore(defaults: defaults).plainGrid)
    }

    // MARK: - Outline cursors and words (design/settings/UX.md, Solving: Board; 17.3)

    /// Off on an unset device: the board's default is the tint (owner ruling 2026-12-05).
    func test_unsetDevice_readsOutlinedBoardMarksOff_settingsUX() {
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertFalse(store.outlinedBoardMarks)
    }

    func test_outlinedBoardMarksSwitch_writesThroughAndPersists_settingsUX() {
        let store = NavigationSettingsStore(defaults: defaults)
        let toggle = Bindable(store).outlinedBoardMarks
        toggle.wrappedValue = true
        XCTAssertTrue(store.outlinedBoardMarks)
        XCTAssertTrue(NavigationSettingsStore(defaults: defaults).outlinedBoardMarks)
        toggle.wrappedValue = false
        XCTAssertFalse(NavigationSettingsStore(defaults: defaults).outlinedBoardMarks)
    }

    /// The store publishes the change, so an open room's next render draws the new marks
    /// without a relaunch.
    func test_flippingOutlinedBoardMarks_publishesToObservers_settingsUX() {
        let store = NavigationSettingsStore(defaults: defaults)
        let heard = Heard()
        withObservationTracking {
            _ = store.outlinedBoardMarks
        } onChange: {
            heard.value = true
        }
        store.outlinedBoardMarks = true
        XCTAssertTrue(heard.value)
    }

    func test_unrecognizedStoredSwipeString_readsStandard_rootDesign5() {
        // A value the app no longer knows (a downgrade, a hand-edited default) must
        // degrade to the standard preset, never trap the person on a broken setting.
        defaults.set("turbo", forKey: "input.swipeSensitivity")
        let store = NavigationSettingsStore(defaults: defaults)
        XCTAssertEqual(store.swipeSensitivity, .standard)
    }
}
