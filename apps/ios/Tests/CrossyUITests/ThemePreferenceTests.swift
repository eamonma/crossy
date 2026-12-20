import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// The chosen look's one source of truth (ThemeEnvironment.swift): this device's UserDefaults,
// read into the environment at the root, and the one helper every view reads its ground through.
// Appearance picks light or dark (System by default); the day theme and the night theme are
// chosen apart (design/settings/UX.md, Appearance).

final class ThemePreferenceTests: XCTestCase {
    private func defaults(_ suffix: String = "") -> UserDefaults {
        let name = "ThemePreferenceTests.\(name)\(suffix)"
        let defaults = UserDefaults(suiteName: name)!
        defaults.removePersistentDomain(forName: name)
        return defaults
    }

    func test_nothingStored_readsStudioByDayAndByNight_andSystem_ID6() {
        let store = defaults()
        XCTAssertEqual(ThemePreference.choice(store), .studio)
        XCTAssertEqual(AppearancePreference.stored(store), .system)
        XCTAssertFalse(ThemePreference.unlocked(store))
    }

    func test_appearance_isSystemLightOrDark_andAnythingElseReadsSystem() {
        let store = defaults()
        for preference in AppearancePreference.allCases {
            store.set(preference.rawValue, forKey: AppearancePreference.key)
            XCTAssertEqual(AppearancePreference.stored(store), preference)
        }
        store.set("dusk", forKey: AppearancePreference.key)
        XCTAssertEqual(AppearancePreference.stored(store), .system)
        XCTAssertNil(AppearancePreference.system.colorScheme, "System leaves the device's scheme")
        XCTAssertEqual(AppearancePreference.light.colorScheme, .light)
        XCTAssertEqual(AppearancePreference.dark.colorScheme, .dark)
    }

    func test_theChoiceMadeBeforeTheSplit_readsAsTheSameThemeForBoth_ID6() {
        let store = defaults()
        store.set("pink", forKey: ThemePreference.legacyKey)
        XCTAssertEqual(ThemePreference.choice(store), ThemeChoice(day: .pink, night: .pink))
        store.set("tangerine", forKey: ThemePreference.legacyKey)
        XCTAssertEqual(ThemePreference.choice(store), .studio)
    }

    func test_dayAndNight_areStoredApart_andWinOverTheEarlierChoice_ID6() {
        let store = defaults()
        store.set("pink", forKey: ThemePreference.legacyKey)
        ThemePreference.set(.oled, dark: true, store)
        XCTAssertEqual(ThemePreference.choice(store), ThemeChoice(day: .pink, night: .oled))
        ThemePreference.set(.studio, dark: false, store)
        XCTAssertEqual(ThemePreference.choice(store), ThemeChoice(day: .studio, night: .oled))
        for theme in Theme.all where theme.offers(dark: false) {
            ThemePreference.set(theme, dark: false, store)
            XCTAssertEqual(ThemePreference.theme(dark: false, store), theme)
        }
    }

    func test_aNightOnlyTheme_cannotBeTheDayTheme() {
        let store = defaults()
        ThemePreference.set(.pink, dark: false, store)
        ThemePreference.set(.oled, dark: false, store)
        XCTAssertEqual(ThemePreference.theme(dark: false, store), .pink, "the pick is refused")
        store.set("oled", forKey: ThemePreference.dayKey)
        XCTAssertEqual(ThemePreference.theme(dark: false, store), .studio, "and reads Studio")
    }

    func test_theUnlock_persistsOnThisDevice_andAStoredHiddenThemeStillPaints() {
        let name = "ThemePreferenceTests.unlock"
        let first = UserDefaults(suiteName: name)!
        first.removePersistentDomain(forName: name)
        XCTAssertFalse(ThemePreference.unlocked(first))
        ThemePreference.setUnlocked(true, first)
        XCTAssertTrue(ThemePreference.unlocked(UserDefaults(suiteName: name)!), "it stays")

        // Stored without the flag (another build, a cleared flag), a hidden theme still paints.
        let store = defaults()
        store.set("straw", forKey: ThemePreference.dayKey)
        store.set("umber", forKey: ThemePreference.nightKey)
        XCTAssertEqual(ThemePreference.choice(store), ThemeChoice(day: .straw, night: .umber))
        first.removePersistentDomain(forName: name)
    }

    func test_hidingThePairAgain_keepsAChoiceThatNamesOne_listedUntilChanged() {
        let store = defaults()
        ThemePreference.setUnlocked(true, store)
        ThemePreference.set(.straw, dark: false, store)
        ThemePreference.set(.pink, dark: true, store)
        ThemePreference.setUnlocked(false, store)
        XCTAssertFalse(ThemePreference.unlocked(store))
        XCTAssertEqual(ThemePreference.choice(store), ThemeChoice(day: .straw, night: .pink))
        // Straw stays in the day list while it is the day's choice; Umber does not return.
        let day = Theme.listed(dark: false, unlocked: false, chosen: .straw)
        XCTAssertEqual(day, [.studio, .pink, .library, .blueprint, .straw])
        XCTAssertEqual(
            Theme.listed(dark: true, unlocked: false, chosen: .pink),
            [.studio, .pink, .library, .blueprint, .oled, .dusk])
        // Once changed, it goes.
        ThemePreference.set(.pink, dark: false, store)
        XCTAssertEqual(
            Theme.listed(dark: false, unlocked: false, chosen: ThemePreference.theme(dark: false, store)),
            [.studio, .pink, .library, .blueprint])
    }

    @MainActor
    func test_theEnvironmentsGround_isTheThemeForTheModeOnScreen_ID3() {
        var environment = EnvironmentValues()
        XCTAssertEqual(environment.themeChoice, .studio, "Studio until the root says otherwise")
        environment.themeChoice = ThemeChoice(day: .pink, night: .oled)
        environment.colorScheme = .light
        XCTAssertEqual(environment.gridGround, GridGround(theme: .pink, dark: false))
        environment.colorScheme = .dark
        XCTAssertEqual(environment.gridGround, GridGround(theme: .oled, dark: true))
        for theme in Theme.all {
            environment.themeChoice = ThemeChoice(theme)
            for dark in [false, true] where theme.offers(dark: dark) {
                environment.colorScheme = dark ? .dark : .light
                XCTAssertEqual(environment.gridGround, GridGround(theme: theme, dark: dark))
            }
        }
        environment.themeChoice = .studio
        environment.colorScheme = .dark
        XCTAssertEqual(environment.gridGround, .observatory)
    }
}
