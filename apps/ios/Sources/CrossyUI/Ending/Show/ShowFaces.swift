// The faces that a show cuts letters out of a magazine in (vectors/stage/README.md, "A letter on paper"). They are the
// website's own. Two are the posters' (Resources/Slop), and the rest are in Resources/Show, copied whole from
// packages/slop/src/node/faces with each face's licence, and a test holds the copies to them.

import CoreGraphics
import CoreText
import CrossyStage
import Foundation

enum ShowFaces {
    private static func file(_ face: StageFace) -> (folder: String, name: String) {
        switch face {
        case .serif: ("Show", "Newsreader-500-normal")
        case .tall: ("Slop", "SlopAnton")
        case .typed: ("Show", "GeistMono-500-normal")
        case .heavy: ("Slop", "SlopBowlby")
        case .italic: ("Show", "Newsreader-500-italic")
        case .plain: ("Show", "SchibstedGrotesk-600-normal")
        }
    }

    /// Read from its file and given to nobody else, so nothing has to be registered.
    static func font(_ face: StageFace, _ size: CGFloat) -> CTFont? {
        let (folder, name) = file(face)
        guard let url = Bundle.module.url(forResource: name, withExtension: "ttf", subdirectory: folder),
            let made = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor],
            let descriptor = made.first
        else { return nil }
        return CTFontCreateWithFontDescriptor(descriptor, size, nil)
    }

    /// The website's height of a capital, in ems, by which a letter stands in the middle of its scrap in every face.
    private static let capital = 0.7

    /// What a square holds, cut out in a face, about the middle of its scrap. Every letter of a rebus is there.
    static func outline(_ value: String, _ face: StageFace) -> CGPath {
        let all = CGMutablePath()
        let set = RebusFace.of(value)
        guard let font = font(face, set.size) else { return all }
        for (line, middle) in zip(set.lines, set.centres) {
            let path = PictureRims.outline(line, in: font, tracking: set.tracking, baseline: set.size * capital / 2)
            all.addPath(
                path, transform: CGAffineTransform(translationX: set.tracking / 2, y: middle - RebusFace.centreY))
        }
        return all
    }
}
