// An animal's picture for the floor: white porcelain under its clear glaze, whoever its title names
// (design/post-game/ENDGAME.md ruling 57), as it stands on the finished board, made once from the same stills.

import CoreGraphics
import Foundation
import simd

#if canImport(UIKit)
    import UIKit
#elseif canImport(AppKit)
    import AppKit
#endif

enum FloorPicture {
    static let side = 256

    /// Red, green, blue and how much of it there is, already mixed, from the top left. Nil for a kind with no
    /// stills.
    static func porcelain(_ kind: String) -> Data? {
        guard let stills = EndgameAnimalStills.shared.stills(kind),
            let space = CGColorSpace(name: CGColorSpace.sRGB),
            let g = CGContext(
                data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4, space: space,
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        let all = CGRect(x: 0, y: 0, width: side, height: side)
        g.interpolationQuality = .high
        g.draw(stills.bisque, in: all)
        // Lit up by itself, so its ink-dot eyes stay ink.
        g.setBlendMode(.screen)
        g.draw(stills.bisque, in: all)
        g.setBlendMode(.normal)
        g.setAlpha(0.35)
        g.draw(stills.shade, in: all)
        g.setAlpha(1)
        g.draw(stills.sheen, in: all)
        g.setBlendMode(.destinationIn)
        g.draw(stills.bisque, in: all)
        // A soft shade close round it, so a lit edge stands off a white board.
        g.setBlendMode(.destinationOver)
        g.setShadow(offset: .zero, blur: 0.03 * CGFloat(side), color: CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 0.5))
        g.draw(stills.bisque, in: all)
        guard let data = g.data else { return nil }
        return Data(bytes: data, count: side * side * 4)
    }
}
