// The chosen look (Settings, Colors; vectors/themes), applied app-wide without a relaunch. One
// source of truth: the theme id in UserDefaults on this device (`ThemePreference.key`). The
// composition root reads it once through `.deviceTheme()` and puts the theme in the
// environment; every view that draws paper reads `\.gridGround`, the theme in the system's
// light or dark, so no view branches on the theme. A tap on the Colors page writes the id and
// every screen repaints in place.
//
// Per device, never the account (copy: "Applies to this device"). System light and dark still
// pick the mode; there is no Appearance setting on iOS.

import CrossyCopy
import CrossyDesign
import SwiftUI

public enum ThemePreference {
    /// The UserDefaults key. `-theme pink` on the launch line sets it for a run.
    public static let key = "theme"

    /// The stored choice; nothing stored, or an id this build does not carry, reads Studio.
    public static func theme(_ defaults: UserDefaults = .standard) -> Theme {
        Theme.resolve(id: defaults.string(forKey: key))
    }
}

extension Theme {
    /// Its name, from copy/settings.yaml through the key the theme carries. A key the
    /// Settings table lacks (ThemeVectorTests fails first) falls back to the id.
    public var name: String {
        CopyLookup.string(nameKey, table: "Settings") ?? id
    }
}

private struct CrossyThemeKey: EnvironmentKey {
    static let defaultValue: Theme = .studio
}

extension EnvironmentValues {
    /// The look this device chose. Studio until the root says otherwise.
    public var crossyTheme: Theme {
        get { self[CrossyThemeKey.self] }
        set { self[CrossyThemeKey.self] = newValue }
    }

    /// The ground a view draws on: the chosen theme in the system's light or dark. The one
    /// helper every `colorScheme == .dark ? .observatory : .studio` site became.
    public var gridGround: GridGround {
        GridGround(theme: crossyTheme, dark: colorScheme == .dark)
    }
}

/// Reads the stored theme and hands it down, live: a change on the Colors page lands here
/// through @AppStorage and repaints every screen under it.
private struct DeviceTheme: ViewModifier {
    @AppStorage(ThemePreference.key) private var themeID = Theme.studio.id

    func body(content: Content) -> some View {
        content.environment(\.crossyTheme, Theme.resolve(id: themeID))
    }
}

extension View {
    /// The composition root's one call: the device's chosen theme, in the environment.
    public func deviceTheme() -> some View {
        modifier(DeviceTheme())
    }
}
