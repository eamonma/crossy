// The app icons a person can choose (Settings > App icon): Crosstopher at home in his grid, then
// in six other rooms. The list is data. Adding a room is one entry in `AppIconCatalog.all` plus
// its art: an `AppIcon-<Id>.appiconset` with light, dark and tinted in the app's Assets.xcassets
// (rendered by docs/design/logo/app-icon/alternates/render.sh), the preview previews.py makes from
// it here, and its name as a branch of `settings.appIcon.name` in copy/settings.yaml. The app
// target compiles every appiconset as an alternate (ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS),
// so no build setting changes. AppIconCatalogTests holds each of those pieces.
//
// AD-2: the store sees the system through a port (`AppIconPort`); the composition root adapts
// UIApplication's alternate icon API to it.

import CrossyCopy
import Foundation
import Observation

/// One icon on the selector.
public struct AppIconChoice: Identifiable, Hashable, Sendable {
    /// Stable, lower camel: the copy select's branch and the root of every asset name.
    public let id: String

    public init(id: String) {
        self.id = id
    }

    /// The name iOS knows the icon by: `AppIcon-` and the id in upper camel case, the
    /// appiconset's name. nil for the primary icon, which iOS names by its absence.
    public var alternateName: String? {
        guard id != AppIconCatalog.defaultID else { return nil }
        return "\(AppIconCatalog.primaryIconName)-\(Self.asciiUpperFirst(id))"
    }

    /// The selector's picture of it, in CrossyUI's preview catalog.
    public var previewAssetName: String {
        "Preview-\(alternateName ?? AppIconCatalog.primaryIconName)"
    }

    /// Its name, from copy/settings.yaml.
    public var name: String { Copy.settings.appIcon.name(icon: id) }

    /// The first letter in upper case, ASCII only (INV-1): an id is a code, never text.
    private static func asciiUpperFirst(_ value: String) -> String {
        guard let first = value.unicodeScalars.first, ("a"..."z").contains(first),
            let upper = Unicode.Scalar(first.value - 32)
        else { return value }
        return String(Character(upper)) + String(value.unicodeScalars.dropFirst())
    }
}

public enum AppIconCatalog {
    /// The app target's primary appiconset (ASSETCATALOG_COMPILER_APPICON_NAME).
    public static let primaryIconName = "AppIcon"
    /// The preview catalog in CrossyUI's resources.
    static let previewCatalog = "AppIconPreviews"
    static let defaultID = "studio"

    /// Every choice, the default first.
    public static let all: [AppIconChoice] = [
        AppIconChoice(id: defaultID),
        AppIconChoice(id: "firstSnow"),
        AppIconChoice(id: "orbit"),
        AppIconChoice(id: "library"),
        AppIconChoice(id: "drift"),
        AppIconChoice(id: "windfall"),
        AppIconChoice(id: "onsen"),
    ]

    public static var defaultChoice: AppIconChoice { all[0] }

    /// The choice iOS is showing, from its alternate icon name. A name this build does not
    /// know (an icon a later build dropped) reads as the default, which is also what iOS
    /// falls back to when the set is gone.
    public static func choice(forAlternateName name: String?) -> AppIconChoice {
        all.first { $0.alternateName == name } ?? defaultChoice
    }

    /// The bundle that carries the previews.
    static var bundle: Bundle { .module }
}

/// The system's alternate icon API, as the store needs it.
@MainActor
public protocol AppIconPort: AnyObject {
    var supportsAlternateIcons: Bool { get }
    var alternateIconName: String? { get }
    /// Change the icon. iOS shows its own alert saying so; the app adds nothing to it.
    func setAlternateIconName(_ name: String?) async throws
}

/// The icon this device shows, and the change to another.
@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class AppIconStore {
    @ObservationIgnored private let port: AppIconPort

    /// The icon on the Home Screen. Moves to a choice at once and back if iOS refuses.
    public private(set) var current: AppIconChoice
    /// The last change failed; the page says so until the next one succeeds.
    public private(set) var failed = false

    public init(port: AppIconPort) {
        self.port = port
        current = AppIconCatalog.choice(forAlternateName: port.alternateIconName)
    }

    /// Whether this device can change its icon at all. When not, Settings shows no row.
    public var isAvailable: Bool { port.supportsAlternateIcons }

    public func choose(_ choice: AppIconChoice) async {
        guard choice != current else { return }
        let previous = current
        current = choice
        do {
            try await port.setAlternateIconName(choice.alternateName)
            failed = false
        } catch {
            current = previous
            failed = true
        }
    }
}
