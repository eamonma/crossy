// The chosen look (Settings, Colours; vectors/themes), applied app-wide without a relaunch. One
// source of truth: this device's UserDefaults. Appearance (`AppearancePreference`) picks light or
// dark, System by default; the day theme and the night theme (`ThemePreference`) are chosen
// apart. The composition root reads them once through `.deviceTheme()`, which puts the pair in
// the environment, and sets its windows' style from the appearance (UIKit, the app target: a
// SwiftUI preferredColorScheme set and then cleared leaves a presented sheet in the old scheme,
// measured on the simulator); every view that draws paper reads
// `\.gridGround`, the theme for the mode on screen, so no view branches on the theme. A tap on
// the Colours page writes a value and every screen repaints in place.
//
// Per device, never the account (copy: "Applies to this device"). The Live Activity, the widgets
// and the app icon are drawn outside the app and keep following the system.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// Light, Dark or System, stored on this device.
public enum AppearancePreference: String, CaseIterable, Sendable {
    case system
    case light
    case dark

    /// The UserDefaults key. `-appearance dark` on the launch line sets it for a run.
    public static let key = "appearance"

    /// The stored choice; nothing stored, or a value this build does not know, reads System.
    public static func stored(_ defaults: UserDefaults = .standard) -> AppearancePreference {
        parse(defaults.string(forKey: key))
    }

    public static func parse(_ raw: String?) -> AppearancePreference {
        raw.flatMap(AppearancePreference.init(rawValue:)) ?? .system
    }

    /// The scheme it asks for (previews and stills): none under System, so the device's own
    /// applies.
    public var colorScheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }

    /// Its name in Settings.
    public var name: String {
        switch self {
        case .system: return Copy.settings.appearance.system
        case .light: return Copy.settings.appearance.light
        case .dark: return Copy.settings.appearance.dark
        }
    }
}

/// The day theme and the night theme this device chose, and whether it has unlocked the
/// hidden ones.
public enum ThemePreference {
    /// The day theme's id. `-themeDay pink` on the launch line sets it for a run.
    public static let dayKey = "themeDay"
    /// The night theme's id. `-themeNight oled` on the launch line sets it for a run.
    public static let nightKey = "themeNight"
    /// The one id stored before the day and night split. Read, never written: with no day or
    /// night id stored yet it stands for both, so an earlier choice carries over unchanged.
    public static let legacyKey = "theme"
    /// Whether this device has unlocked the hidden themes (Crosstopher on the Colours page).
    /// Off by default. `-themesUnlocked YES` on the launch line sets it for a run.
    public static let unlockedKey = "themesUnlocked"

    /// The stored id for one mode: its own key, else the pre-split one.
    public static func storedID(dark: Bool, _ defaults: UserDefaults = .standard) -> String? {
        defaults.string(forKey: dark ? nightKey : dayKey) ?? defaults.string(forKey: legacyKey)
    }

    /// The theme for one mode. Nothing stored, an unknown id, or a theme that does not offer
    /// the mode reads as Studio.
    public static func theme(dark: Bool, _ defaults: UserDefaults = .standard) -> Theme {
        Theme.resolve(id: storedID(dark: dark, defaults), dark: dark)
    }

    /// Both, as the environment carries them.
    public static func choice(_ defaults: UserDefaults = .standard) -> ThemeChoice {
        ThemeChoice(day: theme(dark: false, defaults), night: theme(dark: true, defaults))
    }

    /// Store a choice for one mode. A theme that does not offer the mode is refused: the
    /// picker never lists it there.
    public static func set(_ theme: Theme, dark: Bool, _ defaults: UserDefaults = .standard) {
        guard theme.offers(dark: dark) else { return }
        defaults.set(theme.id, forKey: dark ? nightKey : dayKey)
    }

    public static func unlocked(_ defaults: UserDefaults = .standard) -> Bool {
        defaults.bool(forKey: unlockedKey)
    }

    /// Unlock or hide the hidden themes. Hiding them leaves a day or night choice that names
    /// one in place: it keeps painting, and stays listed in its picker until changed.
    public static func setUnlocked(_ on: Bool, _ defaults: UserDefaults = .standard) {
        defaults.set(on, forKey: unlockedKey)
    }
}

/// The two looks this device paints with: one for light mode, one for dark.
public struct ThemeChoice: Hashable, Sendable {
    public var day: Theme
    public var night: Theme

    public init(day: Theme, night: Theme) {
        self.day = day
        self.night = night
    }

    /// The same theme for both modes (a theme that does not offer one paints Studio there).
    public init(_ theme: Theme) {
        self.init(
            day: theme.offers(dark: false) ? theme : .studio,
            night: theme.offers(dark: true) ? theme : .studio)
    }

    public static let studio = ThemeChoice(day: .studio, night: .studio)

    /// The look for one mode.
    public func theme(dark: Bool) -> Theme { dark ? night : day }
}

extension Theme {
    /// Its name, from copy/settings.yaml through the key the theme carries. A key the
    /// Settings table lacks (ThemeVectorTests fails first) falls back to the id.
    public var name: String {
        CopyLookup.string(nameKey, table: "Settings") ?? id
    }
}

private struct ThemeChoiceKey: EnvironmentKey {
    static let defaultValue: ThemeChoice = .studio
}

extension EnvironmentValues {
    /// The looks this device chose for the day and the night. Studio until the root says
    /// otherwise.
    public var themeChoice: ThemeChoice {
        get { self[ThemeChoiceKey.self] }
        set { self[ThemeChoiceKey.self] = newValue }
    }

    /// The ground a view draws on: the theme for the mode on screen, in that mode. The one
    /// helper every `colorScheme == .dark ? .observatory : .studio` site became.
    public var gridGround: GridGround {
        let dark = colorScheme == .dark
        return GridGround(theme: themeChoice.theme(dark: dark), dark: dark)
    }
}

/// Reads the stored themes and hands them down, live: a change on the Colours page lands here
/// through @AppStorage and repaints every screen under it.
private struct DeviceTheme: ViewModifier {
    @AppStorage(ThemePreference.dayKey) private var dayID: String?
    @AppStorage(ThemePreference.nightKey) private var nightID: String?
    @AppStorage(ThemePreference.legacyKey) private var legacyID: String?

    func body(content: Content) -> some View {
        content
            .environment(
                \.themeChoice,
                ThemeChoice(
                    day: Theme.resolve(id: dayID ?? legacyID, dark: false),
                    night: Theme.resolve(id: nightID ?? legacyID, dark: true))
            )
    }
}

extension View {
    /// The composition root's call for the looks: the device's chosen themes, in the
    /// environment. The appearance is the root's to apply to its windows.
    public func deviceTheme() -> some View {
        modifier(DeviceTheme())
    }
}
