// A picture's file, opened (PROTOCOL.md section 12, "A picture on the board"). Opening one takes many
// milliseconds, so it is done once, away from the main thread, into pixels that are ready to draw.

import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

enum PictureFile {
    /// The kinds the server keeps. Anything else is no picture, whatever the system could open.
    private static let kinds: Set<String> = [UTType.png, .gif, .webP].reduce(into: []) { $0.insert($1.identifier) }

    /// The first frame of a picture that lies `across` by `down` squares, or nil when it will not open. It has
    /// the pixels that the closest zoom shows on this display, and never more than the file has.
    static func open(_ data: Data, across: Double, down: Double, displayScale: CGFloat) -> CGImage? {
        let closest = GridCamera.maxCellPoints * displayScale
        return source(data).flatMap { open($0, 0, size: CGSize(width: across * closest, height: down * closest)) }
    }

    /// Nil for what the server never keeps.
    static func source(_ data: Data) -> CGImageSource? {
        guard let file = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
            let kind = CGImageSourceGetType(file) as String?, kinds.contains(kind)
        else { return nil }
        return file
    }

    /// One frame, whole, with the pixels that `size` asks for and never more than the file has.
    static func open(_ file: CGImageSource, _ frame: Int, size: CGSize) -> CGImage? {
        guard let image = CGImageSourceCreateImageAtIndex(file, frame, nil), image.width > 0, image.height > 0
        else { return nil }
        let scale = min(1, max(size.width / CGFloat(image.width), size.height / CGFloat(image.height)))
        let width = max(1, Int((CGFloat(image.width) * scale).rounded(.up)))
        let height = max(1, Int((CGFloat(image.height) * scale).rounded(.up)))
        return drawn(width: width, height: height) { context in
            context.interpolationQuality = .high
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        }?.makeImage()
    }

    /// What `draw` leaves on a clear ground: RGBA bytes, the colours multiplied by their strength, the top row
    /// first.
    static func pixels(width: Int, height: Int, draw: (CGContext) -> Void) -> [UInt8]? {
        drawn(width: width, height: height, draw: draw).flatMap { context in
            context.data.map { [UInt8](UnsafeRawBufferPointer(start: $0, count: width * height * 4)) }
        }
    }

    static func drawn(width: Int, height: Int, draw: (CGContext) -> Void) -> CGContext? {
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
            let context = CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        draw(context)
        return context
    }
}
