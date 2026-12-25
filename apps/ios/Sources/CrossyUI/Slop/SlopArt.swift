// The posters' faces, pictures and colours (Resources/Slop, the web's own files). Loaded when a screen of Slop's
// comes up, and never before.

#if os(iOS)
    import CoreText
    import SwiftUI
    import UIKit

    enum SlopFace: String {
        case anton = "SlopAnton", bowlby = "SlopBowlby", saira = "SlopSaira"

        var postScript: String {
            switch self {
            case .anton: "Anton-Regular"
            case .bowlby: "BowlbyOne-Regular"
            case .saira: "SairaExtraCondensed-ExtraBold"
            }
        }
        /// The three faces, for this process and no longer.
        static let ready: Void = {
            for face in [SlopFace.anton, .bowlby, .saira] {
                guard let url = SlopArt.file(face.rawValue, "ttf") else { continue }
                CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            }
        }()
        /// Latin alone is cast in metal. Other alphabets and emoji would come out as blanks.
        static func canCast(_ text: String) -> Bool {
            text.unicodeScalars.allSatisfy { scalar in
                (0x20...0x7e).contains(scalar.value) || (0xc0...0xff).contains(scalar.value)
                    || "‘’“”…".unicodeScalars.contains(scalar)
            }
        }
    }

    extension Font {
        static func slop(_ size: CGFloat) -> Font {
            _ = SlopFace.ready
            return .custom(SlopFace.saira.postScript, fixedSize: size)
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

    /// A picture in a gilt frame.
    struct SlopPicture: View {
        let name: String
        var gilt: CGFloat = 5
        var body: some View {
            Image(uiImage: SlopArt.image(name))
                .resizable()
                .scaledToFill()
                .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity)
                .clipped()
                .padding(gilt)
                .background {
                    LinearGradient(
                        colors: [.slopGold0, .slopGold2, .slopGold3, .slopGold1, .slopGold2],
                        startPoint: .topLeading, endPoint: .bottomTrailing)
                }
                .overlay { Rectangle().strokeBorder(Color.slopOx, lineWidth: 1) }
                .accessibilityHidden(true)
        }
    }

    extension Color {
        static let slopGold0 = Color(red: 1, green: 0.984, blue: 0.878)
        static let slopGold1 = Color(red: 1, green: 0.894, blue: 0.361)
        static let slopGold2 = Color(red: 0.965, green: 0.663, blue: 0.059)
        static let slopGold3 = Color(red: 0.651, green: 0.329, blue: 0.008)
        static let slopOx = Color(red: 0.29, green: 0.02, blue: 0.035)
        static let slopRed = Color(red: 0.70, green: 0.07, blue: 0.18)
    }
#endif
