// A made-up moving picture for the lab (debug builds only), as the file a server would send: the moon comes up over the
// hills. It is drawn here, so that the app carries no picture for it.

#if DEBUG
    import CoreGraphics
    import Foundation
    import ImageIO
    import UniformTypeIdentifiers

    enum MoonriseFile {
        private static let side = 628
        private static let frames = 40

        static func bytes() -> Data? {
            let data = NSMutableData()
            guard
                let file = CGImageDestinationCreateWithData(
                    data, UTType.gif.identifier as CFString, frames, nil)
            else { return nil }
            // It says to repeat for ever, as these files do.
            let forever = [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFLoopCount: 0]]
            CGImageDestinationSetProperties(file, forever as CFDictionary)
            for i in 0..<frames {
                let t = Double(i) / Double(frames - 1)
                guard let image = draw(1 - (1 - t) * (1 - t))?.makeImage() else { return nil }
                let time = [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFUnclampedDelayTime: 0.08]]
                CGImageDestinationAddImage(file, image, time as CFDictionary)
            }
            return CGImageDestinationFinalize(file) ? data as Data : nil
        }

        /// `t` is how far up the moon is, 0 to 1.
        private static func draw(_ t: Double) -> CGContext? {
            PictureFile.drawn(width: side, height: side) { context in
                context.translateBy(x: 0, y: CGFloat(side))
                context.scaleBy(x: CGFloat(side), y: -CGFloat(side))
                func fill(_ hex: String, _ alpha: Double = 1) {
                    context.setFillColor(ShapePainter.color(hex, alpha))
                }
                func disc(_ x: Double, _ y: Double, _ r: Double) {
                    context.fillEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
                }
                for band in 0..<8 {
                    let hexes = ["#17204f", "#1d2759", "#242f63", "#2e386d", "#3a4277", "#4b4d80", "#615a88", "#7b688c"]
                    fill(hexes[band])
                    context.fill(CGRect(x: 0, y: Double(band) / 8, width: 1, height: 0.13))
                }
                for star in 0..<40 {
                    fill("#fff6d8", 0.9)
                    disc(Double((star * 37 + 11) % 100) / 100, Double((star * 53 + 29) % 60) / 100, 0.0022)
                }
                let y = 0.86 - 0.58 * t
                for ring in stride(from: 4, through: 1, by: -1) {
                    fill("#f6e7b8", 0.07)
                    disc(0.66, y, 0.12 + Double(ring) * 0.045)
                }
                fill("#f6e7b8")
                disc(0.66, y, 0.12)
                for (x, top, hex) in [(0.2, 0.7, "#1a2450"), (0.85, 0.76, "#121a40"), (0.45, 0.84, "#0a1030")] {
                    fill(hex)
                    context.fillEllipse(in: CGRect(x: x - 0.8, y: top, width: 1.6, height: 1))
                }
            }
        }
    }
#endif
