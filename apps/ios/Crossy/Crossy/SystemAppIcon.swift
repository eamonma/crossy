// UIApplication's alternate icon API as CrossyUI's AppIconPort (AD-2: the Settings tree never
// touches UIKit's application object). iOS shows its own alert after every change; nothing
// here adds to it or tries to hide it.

import CrossyUI
import UIKit

@MainActor
final class SystemAppIcon: AppIconPort {
    var supportsAlternateIcons: Bool { UIApplication.shared.supportsAlternateIcons }

    var alternateIconName: String? { UIApplication.shared.alternateIconName }

    func setAlternateIconName(_ name: String?) async throws {
        try await UIApplication.shared.setAlternateIconName(name)
    }
}
