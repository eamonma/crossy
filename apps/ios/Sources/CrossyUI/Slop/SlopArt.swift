// The posters' faces, pictures and colours (Resources/Slop, the web's own files). Loaded when a screen of Slop's
// comes up, and never before.

#if os(iOS)
    import SwiftUI
    import UIKit

    extension Font {
        static func slop(_ size: CGFloat) -> Font {
            _ = SlopFace.ready
            return .custom(SlopFace.saira.postScript, fixedSize: size)
        }
        /// The face has no italic of its own.
        static func slopLeaning(_ size: CGFloat) -> Font {
            _ = SlopFace.ready
            var lean = CGAffineTransform(a: 1, b: 0, c: 0.2, d: 1, tx: 0, ty: 0)
            return Font(CTFontCreateWithName(SlopFace.saira.postScript as CFString, size, &lean))
        }
    }

    enum SlopArt {
        static func file(_ name: String, _ kind: String) -> URL? {
            Bundle.module.url(forResource: name, withExtension: kind, subdirectory: "Slop")
        }
        /// The system lets go of these when memory is short.
        private nonisolated(unsafe) static let cache = NSCache<NSString, UIImage>()
        static func image(_ name: String) -> UIImage {
            if let known = cache.object(forKey: name as NSString) { return known }
            guard let url = file(name, "webp"), let read = UIImage(contentsOfFile: url.path) else { return UIImage() }
            let image = read.preparingForDisplay() ?? read
            cache.setObject(image, forKey: name as NSString)
            return image
        }
    }

    extension Color {
        static let slopGold0 = Color(red: 1, green: 0.984, blue: 0.878)
        static let slopGold1 = Color(red: 1, green: 0.894, blue: 0.361)
        static let slopGold2 = Color(red: 0.965, green: 0.663, blue: 0.059)
        static let slopGold3 = Color(red: 0.651, green: 0.329, blue: 0.008)
        static let slopOx = Color(red: 0.29, green: 0.02, blue: 0.035)
        static let slopRed = Color(red: 0.70, green: 0.07, blue: 0.18)
        /// The news: its red, and the gold along its top.
        static let slopNews = Color(red: 0.690, green: 0.024, blue: 0.118)
        static let slopNewsOnDark = Color(red: 1, green: 0.416, blue: 0.455)
        static let slopNewsEdge = Color(red: 1, green: 0.847, blue: 0.302)
    }
#endif
