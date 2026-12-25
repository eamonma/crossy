// Letters cast once and lit for as long as they are on: each letter is drawn into a sheet as which way its
// surface faces, where its face is, and where the dark line round it is. The light is worked out again for
// every frame (SlopStage.swift), so tipping the phone moves it.

#if os(iOS)
import Accelerate
import CoreText
import Metal
import UIKit

enum SlopMetalKind: Int {
    case gold = 0, chrome = 1
    /// Gold in the chrome's narrow letters, for a prompt that would be small in the wide ones.
    case narrow = 2
}

extension SlopMetalKind {
    var face: SlopFace { self == .gold ? .bowlby : .anton }
}

final class SlopCast: @unchecked Sendable {
    /// Where one letter is on the sheet, in ems but for `uv`.
    struct Glyph {
        let uv: SIMD4<Float>
        let width: Float
        let height: Float
        let advance: Float
        /// From the top of the cell to the top of a capital.
        let capTop: Float
    }

    static let em: CGFloat = 256
    static let pad: CGFloat = 32
    /// The sheet, and three copies of it, each half as large as the last. Every cell starts and ends on a
    /// multiple of 8, so no copy mixes two letters.
    static let levels = 4
    let kind: SlopMetalKind
    let texture: MTLTexture
    let capHeight: Float
    private let font: CTFont
    private let cellHeight: Int
    private let above: CGFloat
    private var known: [Character: Glyph] = [:]
    private var pen = (x: 0, y: 0)
    private let lock = NSLock()
    /// Held while a letter is cast, so that asking what is cast already never waits for one.
    private let casting = NSLock()

    init?(kind: SlopMetalKind, device: MTLDevice) {
        _ = SlopFace.ready
        self.kind = kind
        font = CTFontCreateWithName(
            kind.face.postScript as CFString, Self.em, nil)
        let cap = CTFontGetCapHeight(font)
        capHeight = Float(cap / Self.em)
        above = Self.em * 0.26
        cellHeight = (Int(cap + above + Self.em * 0.22 + Self.pad * 2) + 7) / 8 * 8
        let sheet = MTLTextureDescriptor.texture2DDescriptor(
            pixelFormat: .rgba8Unorm, width: 2048, height: 3072, mipmapped: true)
        // Smaller copies of every letter, for type that is much smaller than the sheet.
        sheet.mipmapLevelCount = Self.levels
        sheet.usage = .shaderRead
        guard let texture = device.makeTexture(descriptor: sheet) else { return nil }
        self.texture = texture
    }

    /// Capitals, by the ASCII and Latin rule and no phone's own language.
    static func capitals(_ text: String) -> String { SlopLetters.capitals(text) }

    func width(_ text: String) -> Float {
        Self.capitals(text).reduce(0) { $0 + (glyph($1)?.advance ?? 0.3) }
    }

    func glyph(_ letter: Character) -> Glyph? {
        if let glyph = ready(letter) { return glyph }
        return casting.withLock {
            if let glyph = ready(letter) { return glyph }
            guard let made = cast(letter) else { return nil }
            lock.withLock { known[letter] = made }
            return made
        }
    }
    /// The letter if it is cast already. Never casts one, and never waits.
    func ready(_ letter: Character) -> Glyph? { lock.withLock { known[letter] } }

    private func cast(_ letter: Character) -> Glyph? {
        let line = CTLineCreateWithAttributedString(
            NSAttributedString(string: String(letter), attributes: [
                .font: font, NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true,
            ]))
        let advance = CTLineGetTypographicBounds(line, nil, nil, nil)
        let wide = (Int(advance + Self.pad * 2) + 7) / 8 * 8
        let tall = cellHeight
        if pen.x + wide > texture.width {
            pen = (0, pen.y + tall)
        }
        guard pen.y + tall <= texture.height else { return nil }

        func draw(_ paint: (CGContext) -> Void) -> [UInt8] {
            var bytes = [UInt8](repeating: 0, count: wide * tall)
            bytes.withUnsafeMutableBytes { raw in
                guard
                    let context = CGContext(
                        data: raw.baseAddress, width: wide, height: tall, bitsPerComponent: 8, bytesPerRow: wide,
                        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
                else { return }
                context.setFillColor(gray: 1, alpha: 1)
                context.setStrokeColor(gray: 1, alpha: 1)
                context.setLineJoin(.round)
                context.textPosition = CGPoint(x: Self.pad, y: Self.pad + Self.em * 0.22)
                paint(context)
            }
            return bytes
        }
        let face = draw { CTLineDraw(line, $0) }
        let edge = draw {
            $0.setTextDrawingMode(.fillStroke)
            $0.setLineWidth(Self.em * 0.13)
            CTLineDraw(line, $0)
        }
        func soft(_ bytes: [UInt8], _ kernel: UInt32) -> [UInt8] {
            var from = bytes
            var to = [UInt8](repeating: 0, count: bytes.count)
            from.withUnsafeMutableBytes { a in
                to.withUnsafeMutableBytes { b in
                    var source = vImage_Buffer(
                        data: a.baseAddress, height: vImagePixelCount(tall), width: vImagePixelCount(wide),
                        rowBytes: wide)
                    var target = vImage_Buffer(
                        data: b.baseAddress, height: vImagePixelCount(tall), width: vImagePixelCount(wide),
                        rowBytes: wide)
                    vImageTentConvolve_Planar8(
                        &source, &target, nil, 0, 0, kernel, kernel, 0, vImage_Flags(kvImageEdgeExtend))
                }
            }
            return to
        }
        let near = soft(face, 11)
        let far = soft(face, 31)
        var pixels = [UInt8](repeating: 0, count: wide * tall * 4)
        // Its outermost pixels face the reader, as bare sheet does.
        for i in stride(from: 0, to: pixels.count, by: 4) { (pixels[i], pixels[i + 1]) = (128, 128) }
        near.withUnsafeBufferPointer { near in
            far.withUnsafeBufferPointer { far in
                face.withUnsafeBufferPointer { face in
                    edge.withUnsafeBufferPointer { edge in
                        pixels.withUnsafeMutableBufferPointer { out in
                            for y in 1..<(tall - 1) {
                                for x in 1..<(wide - 1) {
                                    let i = y * wide + x
                                    let dx = (Int(near[i + 1]) - Int(near[i - 1])) * 3
                                        + (Int(far[i + 1]) - Int(far[i - 1])) * 8
                                    let dy = (Int(near[i + wide]) - Int(near[i - wide])) * 3
                                        + (Int(far[i + wide]) - Int(far[i - wide])) * 8
                                    out[i * 4] = UInt8(max(0, min(255, 128 - dx)))
                                    out[i * 4 + 1] = UInt8(max(0, min(255, 128 - dy)))
                                    out[i * 4 + 2] = face[i]
                                    out[i * 4 + 3] = edge[i]
                                }
                            }
                        }
                    }
                }
            }
        }
        texture.replace(
            region: MTLRegionMake2D(pen.x, pen.y, wide, tall), mipmapLevel: 0, withBytes: pixels,
            bytesPerRow: wide * 4)
        var (half, w, h) = (pixels, wide, tall)
        for level in 1..<Self.levels {
            half = Self.halved(half, w, h)
            (w, h) = (w / 2, h / 2)
            texture.replace(
                region: MTLRegionMake2D(pen.x >> level, pen.y >> level, w, h), mipmapLevel: level, withBytes: half,
                bytesPerRow: w * 4)
        }
        let glyph = Glyph(
            uv: SIMD4(
                Float(pen.x) / Float(texture.width), Float(pen.y) / Float(texture.height),
                Float(pen.x + wide) / Float(texture.width), Float(pen.y + tall) / Float(texture.height)),
            width: Float(CGFloat(wide) / Self.em), height: Float(CGFloat(tall) / Self.em),
            advance: Float(advance / Double(Self.em)),
            capTop: Float((Self.pad + above) / Self.em))
        pen.x += wide
        return glyph
    }

    /// Each four pixels as one.
    private static func halved(_ from: [UInt8], _ wide: Int, _ tall: Int) -> [UInt8] {
        let (w, h) = (wide / 2, tall / 2)
        var to = [UInt8](repeating: 0, count: w * h * 4)
        from.withUnsafeBufferPointer { a in
            to.withUnsafeMutableBufferPointer { b in
                for y in 0..<h {
                    for x in 0..<w {
                        for c in 0..<4 {
                            let i = (y * 2 * wide + x * 2) * 4 + c
                            let sum = Int(a[i]) + Int(a[i + 4]) + Int(a[i + wide * 4]) + Int(a[i + wide * 4 + 4])
                            b[(y * w + x) * 4 + c] = UInt8((sum + 2) / 4)
                        }
                    }
                }
            }
        }
        return to
    }
}
#endif
