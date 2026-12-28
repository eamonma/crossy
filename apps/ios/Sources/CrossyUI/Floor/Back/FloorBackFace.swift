// Words the cut letters cannot say, さくら, in the phone's own face: how wide they are, and a picture of them for the
// baker to cut as deep as the rest. Safe off the main thread, where it is used.

import CoreGraphics
import CoreText
import CrossyLongPlayer
import Foundation

#if canImport(UIKit)
    import UIKit
#else
    import AppKit
#endif

enum FloorBackFace {
    /// Measured this large, for all sizes.
    private static let scale = 100.0
    /// Drawn finer than the back is, and smoothed down.
    private static let finer = 2

    private static func line(_ words: String, _ size: Double) -> CTLine {
        let weight = CGFloat(LongPlayer.numbers.ownFace.weight)
        // The web's hundreds, on the scale the system has.
        #if canImport(UIKit)
            let font = UIFont.systemFont(ofSize: size, weight: weight >= 500 ? .medium : .regular)
        #else
            let font = NSFont.systemFont(ofSize: size, weight: weight >= 500 ? .medium : .regular)
        #endif
        let white = CGColor(gray: 1, alpha: 1)
        let dress: [NSAttributedString.Key: Any] = [
            .font: font, NSAttributedString.Key(kCTForegroundColorAttributeName as String): white,
        ]
        return CTLineCreateWithAttributedString(NSAttributedString(string: words, attributes: dress))
    }

    /// In their own heights.
    @Sendable static func width(_ words: String) -> Double {
        let made = line(words, LongPlayer.numbers.ownFace.size * scale)
        return CTLineGetTypographicBounds(made, nil, nil, nil) / scale
    }

    /// A picture of each of the words of a back that are drawn this way.
    static func faces(_ plan: Plan) -> [OwnFace] {
        plan.words.filter(\.own).compactMap { draw($0.words, $0.high) }
    }

    private static func draw(_ words: String, _ high: Double) -> OwnFace? {
        let k = Double(LongPlayer.numbers.points) / 1000
        let width = width(words) * high
        let (x, y) = ((high * k * 0.3).rounded(.up), (high * k * 1.5).rounded(.up))
        let wide = Int((width * k).rounded(.up) + 2 * x)
        let tall = Int(y + (high * k * 0.6).rounded(.up))
        let (w, h) = (wide * finer, tall * finer)
        guard
            let g = CGContext(
                data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue)
        else { return nil }
        g.setShouldSmoothFonts(false)
        // Its foot from below, as the picture is drawn.
        g.textPosition = CGPoint(x: x * Double(finer), y: (Double(tall) - y) * Double(finer))
        CTLineDraw(line(words, high * LongPlayer.numbers.ownFace.size * k * Double(finer)), g)
        guard let drawn = g.data?.assumingMemoryBound(to: UInt8.self) else { return nil }
        var ink = [UInt8](repeating: 0, count: wide * tall)
        for j in 0..<tall {
            for i in 0..<wide {
                var sum = 0
                for v in 0..<finer {
                    for u in 0..<finer { sum += Int(drawn[(j * finer + v) * w + i * finer + u]) }
                }
                ink[j * wide + i] = UInt8(sum / (finer * finer))
            }
        }
        return OwnFace(words: words, high: high, k: k, wide: wide, tall: tall, x: x, y: y, width: width, ink: ink)
    }
}
