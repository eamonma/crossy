import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// The chosen look's one source of truth (ThemeEnvironment.swift): an id in this device's
// UserDefaults, read into the environment at the root, and the one helper every view reads
// its ground through. The system still picks the mode (ID-3); the theme picks the paper.

final class ThemePreferenceTests: XCTestCase {
    private func defaults() -> UserDefaults {
        let name = "ThemePreferenceTests.\(name)"
        let defaults = UserDefaults(suiteName: name)!
        defaults.removePersistentDomain(forName: name)
        return defaults
    }

    func test_nothingStored_readsStudio_ID6() {
        XCTAssertEqual(ThemePreference.theme(defaults()), .studio)
    }

    func test_aStoredId_readsItsTheme_andAnUnknownIdReadsStudio_ID6() {
        let store = defaults()
        for theme in Theme.all {
            store.set(theme.id, forKey: ThemePreference.key)
            XCTAssertEqual(ThemePreference.theme(store), theme)
        }
        store.set("tangerine", forKey: ThemePreference.key)
        XCTAssertEqual(ThemePreference.theme(store), .studio)
    }

    @MainActor
    func test_theEnvironmentsGround_isTheThemeInTheSystemsMode_ID3() {
        var environment = EnvironmentValues()
        XCTAssertEqual(environment.crossyTheme, .studio, "Studio until the root says otherwise")
        for theme in Theme.all {
            environment.crossyTheme = theme
            environment.colorScheme = .light
            XCTAssertEqual(environment.gridGround, GridGround(theme: theme, dark: false))
            environment.colorScheme = .dark
            XCTAssertEqual(environment.gridGround, GridGround(theme: theme, dark: true))
        }
        environment.crossyTheme = .studio
        environment.colorScheme = .dark
        XCTAssertEqual(environment.gridGround, .observatory)
    }
}
