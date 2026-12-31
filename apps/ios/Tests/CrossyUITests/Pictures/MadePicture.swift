import CoreGraphics
import CrossyDesign
import Foundation
import ImageIO
import UniformTypeIdentifiers

@testable import CrossyUI

/// Pictures made for the tests, as the bytes of a file.
enum MadePicture {
    /// `frames` flat colours, one after another, each `width` by `height`.
    static func flat(
        _ frames: [CrossyDesign.RGBColor], alpha: Double = 1, width: Int = 60, height: Int = 60,
        type: UTType = .png
    ) -> Data {
        let data = NSMutableData()
        let file = CGImageDestinationCreateWithData(data, type.identifier as CFString, frames.count, nil)!
        for colour in frames {
            let context = CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpace(name: CGColorSpace.sRGB)!,
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            context.setFillColor(
                CGColor(srgbRed: colour.unitRed, green: colour.unitGreen, blue: colour.unitBlue, alpha: alpha))
            context.fill(CGRect(x: 0, y: 0, width: width, height: height))
            CGImageDestinationAddImage(file, context.makeImage()!, nil)
        }
        CGImageDestinationFinalize(file)
        return data as Data
    }

    static let red = CrossyDesign.RGBColor(0xC81E28)
    static let blue = CrossyDesign.RGBColor(0x1E3CC8)
    static let night = CrossyDesign.RGBColor(0x0C0C10)
}
