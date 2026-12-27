// An animal's picture for the floor: white porcelain under its clear glaze, whoever its title names
// (design/post-game/ENDGAME.md ruling 57), as it stands on the finished board, made once from the same stills.

import CoreGraphics
import CoreText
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

/// What is pressed into the back of a puzzle.
struct FloorPressed: Equatable, Sendable {
    let date: String
    let names: [String]
    let foot: String
}

extension FloorPicture {
    static let wordsSide = 512

    /// The date and who was there, pressed into the clay while it was soft: dark, with a lit edge under each
    /// stroke. As `porcelain` is written.
    static func words(_ pressed: FloorPressed, look: FloorLook) -> Data? {
        let side = wordsSide
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
            let g = CGContext(
                data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4, space: space,
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        func colour(_ c: SIMD3<Float>, _ alpha: CGFloat = 1) -> CGColor {
            CGColor(srgbRed: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: alpha)
        }
        let deep = colour(look.pressed)
        let lit = colour(look.clay + (SIMD3(1, 1, 1) - look.clay) * (look.isDark ? 0.25 : 0.6))
        func press(_ text: String, middle y: CGFloat, size: CGFloat) {
            func line(_ size: CGFloat, _ colour: CGColor) -> (CTLine, CGFloat) {
                #if canImport(UIKit)
                    let font = UIFont.systemFont(ofSize: size, weight: .semibold)
                #else
                    let font = NSFont.systemFont(ofSize: size, weight: .semibold)
                #endif
                let made = CTLineCreateWithAttributedString(
                    NSAttributedString(string: text, attributes: [.font: font, .init(kCTForegroundColorAttributeName as String): colour]))
                return (made, CTLineGetTypographicBounds(made, nil, nil, nil))
            }
            let fits = min(size, size * 408 / max(1, line(size, deep).1))
            // Its foot from below, as the picture is drawn.
            let foot = CGFloat(side) - y - fits * 0.35
            for (colour, by) in [(lit, CGPoint(x: 1.5, y: -2)), (deep, .zero)] {
                let (made, wide) = line(fits, colour)
                g.textPosition = CGPoint(x: (CGFloat(side) - wide) / 2 + by.x, y: foot + by.y)
                CTLineDraw(made, g)
            }
        }
        press(pressed.date, middle: 92, size: 34)
        let size = min(62, 262 / CGFloat(max(1, pressed.names.count)))
        let top = 256 - CGFloat(pressed.names.count - 1) * size * 0.56
        for (index, name) in pressed.names.enumerated() { press(name, middle: top + CGFloat(index) * size * 1.12, size: size) }
        press(pressed.foot, middle: 424, size: 32)
        return g.data.map { Data(bytes: $0, count: side * side * 4) }
    }
}
