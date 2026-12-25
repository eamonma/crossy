// The posters' faces and what they can write (Resources/Slop, the web's own files).

import CoreText
import Foundation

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
            guard let url = Bundle.module.url(forResource: face.rawValue, withExtension: "ttf", subdirectory: "Slop") else { continue }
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

enum SlopLetters {
    /// Capitals, by the ASCII and Latin rule and no phone's own language.
    static func capitals(_ text: String) -> String { text.uppercased(with: Locale(identifier: "en_US_POSIX")) }
}
