// The kiln board drawn (EndgameFiring, EndgameAnimals): the whole board in one Canvas. Each glaze,
// its colours at a glaze level in twelfths, is composited once into a sprite at the board's pixel
// size and kept, as is each animal's glaze and each thrown frame; a frame is then one image a tile,
// its letter and number, the veil, and the animals. A view per tile cannot hold a 225-tile wave on
// a phone (the web prototype measured 56 ms a frame that way at a mid phone's pace, 12 to 15 ms in
// one canvas with cached sprites).
//
// The tile is the reveal's own porcelain (Resources/Kiln): the bisque, the glaze's shading and sheen,
// and the shadow, the colour a flat fill clipped to the tile. The glazes (the porcelain board's
// numbers): a solver's own colour thinned 60% over the bone body for the closing wave; blocks in
// Crosstopher's ink; the amber guard fires the ochre player toward umber, so a satin ochre never
// reads as the house gold. An animal's glaze is the figure's (post.py): the colour under its mask,
// a deeper glaze of the same hue under its shade, the satin over both.

import CrossyDesign
import QuartzCore
import SwiftUI
import os

/// What the kiln draws on a frame.
struct EndgameKilnScene {
    var tiles: [EndgameFiring.Tile]
    var light: EndgameFiring.Light = .none
    var animals: [EndgameAnimalDraw] = []
    /// The wave this frame belongs to, for the frame-time probe and Instruments' signposts.
    var wave: String? = nil
}

/// Frame times while a wave crosses the board: an Instruments signpost around every draw, and,
/// with `-endgameKilnProbe YES` in a debug build, each wave's draw time and the gap between its
/// frames printed when it ends.
final class KilnProbe: @unchecked Sendable {
    static let shared = KilnProbe()
    static let signposter = OSSignposter(subsystem: "app.crossy", category: "kiln")

    private let lock = NSLock()
    private var wave: String?
    private var last: Double?
    private var gaps: [Double] = []
    private var draws: [Double] = []

    var on: Bool {
        #if DEBUG
            return UserDefaults.standard.bool(forKey: "endgameKilnProbe")
        #else
            return false
        #endif
    }

    func frame(_ wave: String?, draw: Double, at now: Double) {
        guard on else { return }
        lock.lock()
        defer { lock.unlock() }
        if wave != self.wave {
            report()
            self.wave = wave
            last = nil
            gaps = []
            draws = []
        }
        guard wave != nil else { return }
        if let last { gaps.append((now - last) * 1000) }
        last = now
        draws.append(draw * 1000)
    }

    /// The wave's board has gone: say what it measured.
    func flush() { frame(nil, draw: 0, at: 0) }

    private func report() {
        guard let wave, gaps.count > 3 else { return }
        func line(_ xs: [Double]) -> String {
            let s = xs.sorted()
            let mean = s.reduce(0, +) / Double(s.count)
            return String(
                format: "mean %.1f p50 %.1f p95 %.1f worst %.1f", mean, s[s.count / 2],
                s[min(s.count - 1, Int(Double(s.count) * 0.95))], s.last!)
        }
        print("KILN_PROBE \(wave) frames \(gaps.count + 1) gap ms [\(line(gaps))] draw ms [\(line(draws))]")
    }
}

/// One animal to draw.
struct EndgameAnimalDraw: Equatable {
    enum Place: Equatable {
        /// On stage, standing on a square.
        case cell(Int)
        /// At rest, at four fifths size.
        case rest(EndgameAnimals.Spot)
    }

    let kind: String
    let place: Place
    /// The people it is glazed in; none stays bisque.
    let wears: [String]
    let glaze: Double
    let frame: Int?
    let shadow: Double
    let opacity: Double
    var sx: Double = 1
    var sy: Double = 1
}

// MARK: - Colours

/// The kiln's materials, and the colour rules (OKLCH, as the web's color-mix).
enum KilnColor {
    /// The blocks' glaze: Crosstopher's ink, and the letter on a tile.
    static let ink = CrossyDesign.RGBColor(0x17161A)
    /// The bone body a thin glaze shows, and a clear glaze in no one's colour.
    static let bone = CrossyDesign.RGBColor(0xEDEAE2)
    static let clear = CrossyDesign.RGBColor(0xF7F5F0)
    /// What the amber guard fires the ochre player toward.
    static let umber = CrossyDesign.RGBColor(0x5A2E0E)
    /// The closing wave's glaze: a solver's colour, this much of it over the bone.
    static let thin = 0.6
    /// The satin, and the body showing where the glaze breaks thin: warm.
    static let satin = CrossyDesign.RGBColor(red: 255, green: 249, blue: 240)

    /// The amber guard: the ochre player's colour fired toward umber.
    static func guarded(_ c: CrossyDesign.RGBColor) -> CrossyDesign.RGBColor {
        let ochre = IdentityRoster.ochre
        return c == ochre.lightGround || c == ochre.darkGround ? mix(c, umber, 0.32) : c
    }

    static func thinned(_ c: CrossyDesign.RGBColor) -> CrossyDesign.RGBColor { mix(c, bone, 1 - thin) }

    /// The deep glaze of a colour: darker, a touch warmer, its chroma drawn in until it fits sRGB.
    static func deep(_ c: CrossyDesign.RGBColor) -> CrossyDesign.RGBColor {
        let (l, ch, h) = lch(c)
        var chroma = ch
        let hue = h - 12 * .pi / 180
        for _ in 0..<60 {
            let rgb = linearRGB(lab: (l * 0.5, chroma * cos(hue), chroma * sin(hue)))
            if rgb.r >= -1e-4, rgb.g >= -1e-4, rgb.b >= -1e-4, rgb.r <= 1 + 1e-4, rgb.g <= 1 + 1e-4,
                rgb.b <= 1 + 1e-4
            {
                return encode(rgb)
            }
            chroma *= 0.96
        }
        return encode(linearRGB(lab: (l * 0.5, 0, 0)))
    }

    /// `amount` of the way from `a` to `b` in OKLCH, the hue the shorter way round.
    static func mix(_ a: CrossyDesign.RGBColor, _ b: CrossyDesign.RGBColor, _ amount: Double) -> CrossyDesign.RGBColor {
        let p = lch(a)
        let q = lch(b)
        var dh = q.2 - p.2
        if dh > .pi { dh -= 2 * .pi }
        if dh < -.pi { dh += 2 * .pi }
        let l = p.0 + (q.0 - p.0) * amount
        let c = p.1 + (q.1 - p.1) * amount
        let h = p.2 + dh * amount
        return encode(linearRGB(lab: (l, c * cos(h), c * sin(h))))
    }

    private static func lch(_ c: CrossyDesign.RGBColor) -> (Double, Double, Double) {
        let (l, a, b) = lab(c)
        return (l, hypot(a, b), atan2(b, a))
    }

    private static func lab(_ c: CrossyDesign.RGBColor) -> (Double, Double, Double) {
        func lin(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        let r = lin(c.unitRed), g = lin(c.unitGreen), b = lin(c.unitBlue)
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return (
            0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
        )
    }

    private static func linearRGB(lab: (Double, Double, Double)) -> (r: Double, g: Double, b: Double) {
        let l = pow(lab.0 + 0.3963377774 * lab.1 + 0.2158037573 * lab.2, 3)
        let m = pow(lab.0 - 0.1055613458 * lab.1 - 0.0638541728 * lab.2, 3)
        let s = pow(lab.0 - 0.0894841775 * lab.1 - 1.2914855480 * lab.2, 3)
        return (
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
        )
    }

    private static func encode(_ c: (r: Double, g: Double, b: Double)) -> CrossyDesign.RGBColor {
        func enc(_ v: Double) -> UInt8 {
            let x = min(1, max(0, v))
            let e = x <= 0.0031308 ? x * 12.92 : 1.055 * pow(x, 1 / 2.4) - 0.055
            return UInt8((e * 255).rounded())
        }
        return CrossyDesign.RGBColor(red: enc(c.r), green: enc(c.g), blue: enc(c.b))
    }
}

// MARK: - Sprites

/// Every sprite the kiln has composited, kept until the board's size changes.
final class KilnSprites: @unchecked Sendable {
    static let shared = KilnSprites()

    /// Glaze levels a tile's sprite is kept at, and an animal's pour.
    static let steps = 12.0
    /// How far up a lifted tile grows toward the eye, so its sprite is made that much larger.
    static let grow = 0.12

    private let lock = NSLock()
    private var tiles: [String: CGImage] = [:]
    private var animals: [String: CGImage] = [:]
    private var extents: [String: (top: Int, bottom: Int)] = [:]

    private static let space = CGColorSpace(name: CGColorSpace.sRGB)!

    private static func context(_ px: Int) -> CGContext? {
        CGContext(
            data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0, space: space,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    }

    private static func cg(_ c: CrossyDesign.RGBColor, _ a: Double = 1) -> CGColor {
        CGColor(srgbRed: c.unitRed, green: c.unitGreen, blue: c.unitBlue, alpha: a)
    }

    private static func key(_ colors: [CrossyDesign.RGBColor]) -> String { colors.map(\.hexString).joined(separator: "|") }

    /// One tile's face: bisque, its glaze clipped to the tile, the glaze's shading and its satin.
    func tile(_ colors: [CrossyDesign.RGBColor], glaze: Double, px: Int) -> CGImage? {
        let g = (glaze * Self.steps).rounded() / Self.steps
        let k = "\(Self.key(colors))@\(g)@\(px)"
        lock.lock()
        if let s = tiles[k] {
            lock.unlock()
            return s
        }
        lock.unlock()
        guard let ctx = Self.context(px) else { return nil }
        let all = CGRect(x: 0, y: 0, width: px, height: px)
        let kiln = EndgameKiln.all
        if let bisque = kiln[.bisque] { ctx.draw(bisque, in: all) }
        if g > 0, !colors.isEmpty {
            let u = CGFloat(px) / EndgameGlazeTiles.span
            let half = EndgameGlazeTiles.half * u
            let face = CGRect(x: CGFloat(px) / 2 - half, y: CGFloat(px) / 2 - half, width: half * 2, height: half * 2)
            ctx.saveGState()
            ctx.addPath(
                CGPath(
                    roundedRect: face, cornerWidth: EndgameGlazeTiles.corner * u,
                    cornerHeight: EndgameGlazeTiles.corner * u, transform: nil))
            ctx.clip()
            ctx.setAlpha(g)
            if colors.count == 1 {
                ctx.setFillColor(Self.cg(colors[0]))
                ctx.fill(face)
            } else {
                // Equal lengths of the diagonal from the top left, one per colour. CoreGraphics
                // counts y up, so the top left is (minX, maxY): a band holds x - y in its share.
                let lo = face.minX - face.maxY
                let span = (face.maxX - face.minY - lo) / CGFloat(colors.count)
                let big = CGFloat(px) * 2
                for (i, c) in colors.enumerated() {
                    let a = lo + CGFloat(i) * span
                    let b = a + span + 0.5
                    let p = CGMutablePath()
                    p.move(to: CGPoint(x: a - big, y: -big))
                    p.addLine(to: CGPoint(x: b - big, y: -big))
                    p.addLine(to: CGPoint(x: b + big, y: big))
                    p.addLine(to: CGPoint(x: a + big, y: big))
                    p.closeSubpath()
                    ctx.addPath(p)
                    ctx.setFillColor(Self.cg(c))
                    ctx.fillPath()
                }
            }
            ctx.restoreGState()
            if let shade = kiln[.shade] {
                ctx.setAlpha(g * 0.75)
                ctx.draw(shade, in: all)
            }
            if let sheen = kiln[.sheen] {
                ctx.setAlpha(g)
                ctx.draw(sheen, in: all)
            }
        }
        let image = ctx.makeImage()
        lock.lock()
        if tiles.count > 600 { tiles.removeAll() }
        tiles[k] = image
        lock.unlock()
        return image
    }

    /// Composite every glaze level of these coats ahead, off the main thread, so a wave never
    /// waits on one.
    func warm(_ coats: [[CrossyDesign.RGBColor]], px: Int) async {
        await Task.detached(priority: .userInitiated) {
            for colors in coats {
                for step in 0...Int(Self.steps) {
                    _ = self.tile(colors, glaze: colors.isEmpty ? 0 : Double(step) / Self.steps, px: px)
                    if colors.isEmpty { break }
                }
            }
        }.value
    }

    /// One animal, glazed down to `pour` (0 bisque, 1 to its foot) in one colour or several in
    /// bands across it.
    func animal(_ kind: String, colors: [CrossyDesign.RGBColor], pour: Double, px: Int) -> CGImage? {
        guard let stills = EndgameAnimalStills.shared.stills(kind) else { return nil }
        let p = colors.isEmpty ? 0 : (pour * Self.steps).rounded() / Self.steps
        let k = "\(kind)@\(Self.key(colors))@\(p)@\(px)"
        lock.lock()
        if let s = animals[k] {
            lock.unlock()
            return s
        }
        lock.unlock()
        guard let ctx = Self.context(px) else { return nil }
        let all = CGRect(x: 0, y: 0, width: px, height: px)
        ctx.interpolationQuality = .high
        ctx.draw(stills.bisque, in: all)
        if p > 0, let span = EndgameAnimals.kinds[kind]?.glazed {
            let fill = Self.row(colors, span: span, px: px)
            let deep = Self.row(colors.map(KilnColor.deep), span: span, px: px)
            ctx.beginTransparencyLayer(auxiliaryInfo: nil)
            // The colour where the glaze lies.
            Self.masked(ctx, stills.mask, fill, all)
            // The deep glaze where the shade says, then the satin.
            ctx.setAlpha(0.9)
            Self.masked(ctx, stills.shade, deep, all)
            ctx.setAlpha(1)
            Self.masked(ctx, stills.sheen, nil, all)
            if p < 1 {
                // The glaze runs down the figure: what is above the pour's edge, softly.
                let rows = extent(kind, stills.mask)
                let top = CGFloat(px) * CGFloat(rows.top) / CGFloat(stills.mask.height)
                let bottom = CGFloat(px) * CGFloat(rows.bottom) / CGFloat(stills.mask.height)
                let soft = 0.22 * (bottom - top)
                let edge = CGFloat(p) * (bottom - top + soft) + top
                ctx.setBlendMode(.destinationIn)
                let gradient = CGGradient(
                    colorsSpace: Self.space,
                    colors: [Self.cg(.init(0), 1), Self.cg(.init(0), 0)] as CFArray,
                    locations: [0, 1])!
                // CoreGraphics counts y up: the figure's top is at the image's height less `top`.
                let h = CGFloat(px)
                ctx.drawLinearGradient(
                    gradient, start: CGPoint(x: 0, y: h - (edge - soft)), end: CGPoint(x: 0, y: h - edge),
                    options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
                ctx.setBlendMode(.normal)
            }
            ctx.endTransparencyLayer()
        }
        let image = ctx.makeImage()
        lock.lock()
        if animals.count > 300 { animals.removeAll() }
        animals[k] = image
        lock.unlock()
        return image
    }

    /// A layer of `fill` (a row of colours stretched down the figure; nil the satin's white)
    /// where `mask`'s alpha says.
    private static func masked(_ ctx: CGContext, _ mask: CGImage, _ fill: CGImage?, _ all: CGRect) {
        ctx.beginTransparencyLayer(auxiliaryInfo: nil)
        ctx.draw(mask, in: all)
        ctx.setBlendMode(.sourceIn)
        if let fill {
            ctx.interpolationQuality = .none
            ctx.draw(fill, in: all)
            ctx.interpolationQuality = .high
        } else {
            ctx.setFillColor(cg(KilnColor.satin))
            ctx.fill(all)
        }
        ctx.setBlendMode(.normal)
        ctx.endTransparencyLayer()
    }

    /// One row of colour across the figure: one colour, or equal bands over its glazed span.
    private static func row(_ colors: [CrossyDesign.RGBColor], span: ClosedRange<Double>, px: Int) -> CGImage? {
        var bytes = [UInt8](repeating: 255, count: px * 4)
        for x in 0..<px {
            let t = (Double(x) / Double(px) - span.lowerBound) / (span.upperBound - span.lowerBound)
            let w = EndgameAnimals.bandWeights(at: t, count: colors.count)
            var r = 0.0, g = 0.0, b = 0.0
            for (c, wi) in zip(colors, w) {
                r += Double(c.red) * wi
                g += Double(c.green) * wi
                b += Double(c.blue) * wi
            }
            bytes[x * 4] = UInt8(min(255, r.rounded()))
            bytes[x * 4 + 1] = UInt8(min(255, g.rounded()))
            bytes[x * 4 + 2] = UInt8(min(255, b.rounded()))
        }
        guard let provider = CGDataProvider(data: Data(bytes) as CFData) else { return nil }
        return CGImage(
            width: px, height: 1, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: px * 4, space: space,
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
            provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }

    /// The rows the glaze lies across, top and bottom, in the mask's pixels.
    private func extent(_ kind: String, _ mask: CGImage) -> (top: Int, bottom: Int) {
        lock.lock()
        defer { lock.unlock() }
        if let e = extents[kind] { return e }
        let w = mask.width, h = mask.height
        var alpha = [UInt8](repeating: 0, count: w * h)
        let e: (top: Int, bottom: Int) = alpha.withUnsafeMutableBytes { raw in
            guard
                let ctx = CGContext(
                    data: raw.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w,
                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.alphaOnly.rawValue)
            else { return (0, h) }
            ctx.draw(mask, in: CGRect(x: 0, y: 0, width: w, height: h))
            let p = raw.bindMemory(to: UInt8.self)
            // Rows in memory run top down.
            var top = h, bottom = 0
            for y in 0..<h {
                for x in 0..<w where p[y * w + x] > 13 {
                    top = min(top, y)
                    bottom = max(bottom, y)
                    break
                }
            }
            return top <= bottom ? (top, bottom) : (0, h)
        }
        extents[kind] = e
        return e
    }
}

// MARK: - The board

/// The kiln board in one Canvas, over the board's viewport: the flush tiles, the veil, the tiles
/// lifted over it, and the animals.
struct EndgameKilnCanvas: View {
    let scene: EndgameKilnScene
    let frame: EndgameTitlesFrame
    let letters: [Int: String]
    let ground: GridGround
    /// A person's glaze colour, the amber guard applied.
    let colorOf: (String) -> CrossyDesign.RGBColor
    /// Draw the flat mosaic under the tiles (the board's own squares), or leave it to the view
    /// under this one.
    var floor: Bool = false
    /// Coats a wave will need, composited ahead.
    var warm: [[CrossyDesign.RGBColor]] = []

    @Environment(\.displayScale) private var displayScale

    /// Room under the board for a shelf, should the animals need one.
    static let shelf: CGFloat = 1.3

    var body: some View {
        let size = frame.viewport.size
        let extra = GridModule.unit * frame.camera.scale * Self.shelf
        let wave = scene.wave
        Canvas { context, _ in
            let begin = CACurrentMediaTime()
            let id = KilnProbe.signposter.makeSignpostID()
            let state = KilnProbe.signposter.beginInterval("draw", id: id, "\(wave ?? "still")")
            draw(&context)
            KilnProbe.signposter.endInterval("draw", state)
            KilnProbe.shared.frame(wave, draw: CACurrentMediaTime() - begin, at: begin)
        }
            .frame(width: size.width, height: size.height + extra, alignment: .topLeading)
            .frame(width: size.width, height: size.height, alignment: .topLeading)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .task(id: "\(spritePx)|\(warm.map { $0.map(\.hexString).joined() })") {
                await KilnSprites.shared.warm([[], [KilnColor.ink]] + warm, px: spritePx)
            }
    }

    /// A tile sprite's side in pixels: the render's frame, grown as far as a lifted tile grows.
    private var spritePx: Int {
        let f = GridModule.unit * frame.camera.scale * EndgameGlazeTiles.span
        return max(8, Int((f * (1 + KilnSprites.grow) * displayScale).rounded(.up)))
    }

    private func coat(_ c: EndgameFiring.Coat?) -> [CrossyDesign.RGBColor] {
        switch c {
        case .people(let ids)?: return ids.map(colorOf)
        case .thin(let id)?: return [id.map { KilnColor.thinned(colorOf($0)) } ?? KilnColor.clear]
        case .ink?: return [KilnColor.ink]
        case nil: return []
        }
    }

    private func draw(_ context: inout GraphicsContext) {
        let camera = frame.camera
        let cols = frame.puzzle.cols
        let cell = GridModule.unit * camera.scale
        let f = cell * EndgameGlazeTiles.span
        let px = spritePx
        let sprites = KilnSprites.shared
        let tileInk = Color(rgb: KilnColor.ink)
        let numbers = frame.puzzle.numbers

        func centre(_ c: Int) -> CGPoint {
            let r = camera.frame(of: c, cols: cols)
            return CGPoint(x: r.midX, y: r.midY)
        }

        // Each letter and number resolved once a frame.
        var glyphs: [String: GraphicsContext.ResolvedText] = [:]
        let weight = Font.Weight(cssAxis: ground.glyphWeight)
        func glyph(_ s: String, _ ctx: GraphicsContext) -> GraphicsContext.ResolvedText {
            if let g = glyphs[s] { return g }
            let size = GridModule.glyphFontSize * cell / GridModule.unit
            let g = ctx.resolve(Text(verbatim: s).font(.system(size: size, weight: weight)).foregroundColor(tileInk))
            glyphs[s] = g
            return g
        }
        var numberGlyphs: [Int: GraphicsContext.ResolvedText] = [:]
        func number(_ n: Int, _ ctx: GraphicsContext) -> GraphicsContext.ResolvedText {
            if let g = numberGlyphs[n] { return g }
            let g = ctx.resolve(
                Text(verbatim: String(n)).font(.system(size: cell * 0.24, weight: .medium))
                    .foregroundColor(tileInk.opacity(0.55)))
            numberGlyphs[n] = g
            return g
        }

        /// One tile, lifted and turned about its square's centre.
        func face(_ tile: EndgameFiring.Tile, in ctx: GraphicsContext) {
            guard tile.opacity > 0 else { return }
            let lift = CGFloat(tile.lift)
            let c = centre(tile.cell)
            var g = ctx
            g.opacity = tile.opacity
            g.translateBy(
                x: c.x + EndgameGlazeTiles.lean.x * lift * cell, y: c.y + EndgameGlazeTiles.lean.y * lift * cell)
            if tile.turn != 0 { g.rotate(by: .degrees(tile.turn)) }
            let s = 1 + EndgameGlazeTiles.grow * lift
            g.scaleBy(x: s, y: s)
            let colors = coat(tile.coat)
            if let sprite = sprites.tile(colors, glaze: colors.isEmpty ? 0 : tile.glaze, px: px) {
                g.draw(Image(decorative: sprite, scale: 1), in: CGRect(x: -f / 2, y: -f / 2, width: f, height: f))
            }
            if let n = numbers[tile.cell] {
                g.draw(number(n, g), at: CGPoint(x: -cell * 0.41, y: -cell * 0.41), anchor: .topLeading)
            }
            if let letter = letters[tile.cell] {
                if letter.count > 1 {
                    // A rebus sets on the type ladder (design/solve/REBUS.md R24).
                    g.drawSquareValue(
                        letter, side: cell, centre: CGPoint(x: 0, y: cell * 0.06),
                        weight: weight, color: tileInk)
                } else {
                    g.draw(glyph(letter, g), at: CGPoint(x: 0, y: cell * 0.06), anchor: .center)
                }
            }
        }

        // Over the veil: a tile that is up, and once the deed has begun the card's own squares,
        // dropped flush in its socket, so its glaze is seen at the name.
        let light = scene.light
        let lit = light.socket > light.board ? light.own : []
        let flush = scene.tiles.filter { $0.lift <= 0.001 && !lit.contains($0.cell) }
        let up = scene.tiles.filter { $0.lift > 0.001 || lit.contains($0.cell) }

        for tile in flush { face(tile, in: context) }

        // The veil: the board stepped back, deeper in a lifted tile's socket.
        if light.board > 0 || light.socket > 0 {
            let canvas = Color(rgb: ground.tokens.canvas)
            context.fill(Path(frame.board), with: .color(canvas.opacity(light.board)))
            if light.socket > light.board, !light.own.isEmpty {
                let deeper = (light.socket - light.board) / max(1e-6, 1 - light.board)
                var path = Path()
                for c in light.own { path.addRect(camera.frame(of: c, cols: cols)) }
                context.fill(path, with: .color(canvas.opacity(deeper)))
            }
        }

        if let shadow = EndgameKiln.all[.shadow] {
            let image = Image(decorative: shadow, scale: 1)
            for tile in up where tile.opacity > 0 && tile.lift > 0.001 {
                let off = EndgameGlazeTiles.cast * CGFloat(tile.lift - 1) * cell
                let c = centre(tile.cell)
                var g = context
                g.opacity = tile.opacity * tile.lift
                g.draw(image, in: CGRect(x: c.x - f / 2 + off, y: c.y - f / 2 + off, width: f, height: f))
            }
        }
        for tile in up { face(tile, in: context) }

        // A board with no black square free: the shelf the animals stand on, under it.
        let shelved = scene.animals.filter {
            if case .rest(.shelf) = $0.place { return $0.opacity > 0 }
            return false
        }
        if let most = shelved.map(\.opacity).max() {
            let y = frame.board.maxY + (0.45 + EndgameAnimals.restSit) * cell
            var line = Path()
            line.move(to: CGPoint(x: frame.board.minX, y: y))
            line.addLine(to: CGPoint(x: frame.board.maxX, y: y))
            var g = context
            g.opacity = most
            g.stroke(line, with: .color(Color(rgb: ground.board.gridLine)), lineWidth: max(1, cell * 0.03))
        }
        for animal in scene.animals { draw(animal, in: &context, cell: cell) }
    }

    private func draw(_ a: EndgameAnimalDraw, in context: inout GraphicsContext, cell: CGFloat) {
        guard a.opacity > 0 else { return }
        let camera = frame.camera
        let cols = frame.puzzle.cols
        let board = frame.board
        let scale: CGFloat
        let sit: CGFloat
        let x: CGFloat
        let y: CGFloat
        switch a.place {
        case .cell(let c):
            let r = camera.frame(of: c, cols: cols)
            (x, y, scale, sit) = (r.midX, r.midY, 1, EndgameAnimals.sit)
        case .rest(.block(let c)):
            let r = camera.frame(of: c, cols: cols)
            (x, y, scale, sit) = (r.midX, r.midY, EndgameAnimals.restScale, EndgameAnimals.restSit)
        case .rest(.shelf(let i)):
            // A shelf under the board, each animal over its own place on it.
            (x, y, scale, sit) = (
                board.minX + (0.9 + 1.4 * CGFloat(i)) * cell, board.maxY + 0.45 * cell,
                EndgameAnimals.restScale, EndgameAnimals.restSit
            )
        }
        let px = max(8, Int((EndgameAnimals.frame * scale * cell * displayScale).rounded(.up)))
        let fy = y + sit * cell
        let side = EndgameAnimals.frame * scale * cell
        var g = context
        g.opacity = a.opacity
        if a.shadow > 0, let stills = EndgameAnimalStills.shared.stills(a.kind) {
            var s = g
            s.opacity = a.opacity * 0.6 * a.shadow
            s.draw(Image(decorative: stills.shadow, scale: 1), in: CGRect(x: x - side / 2, y: fy - side / 2, width: side, height: side))
        }
        let w = side * a.sx
        let h = side * a.sy
        let rect = CGRect(x: x - w / 2, y: fy - EndgameAnimals.foot.y * h, width: w, height: h)
        let image: CGImage?
        if let i = a.frame {
            image = EndgameAnimalStills.shared.frame(a.kind, i)
        } else {
            image = KilnSprites.shared.animal(a.kind, colors: a.wears.map(colorOf), pour: a.glaze, px: px)
        }
        if let image {
            g.draw(Image(decorative: image, scale: 1), in: rect)
        }
    }
}

/// A title with no squares: its spare tile up in the caption band, and the animal thrown from it.
struct EndgameSpareTile: View {
    let card: EndgameTitlesReveal.Card
    let pos: EndgameTitlesReveal.Position
    let t: Double
    let reduced: Bool
    /// The tile's side, the board's own square at least.
    let side: CGFloat
    let cast: [String]
    let colorOf: (String) -> CrossyDesign.RGBColor

    @Environment(\.displayScale) private var displayScale

    var body: some View {
        let spare = EndgameAnimals.spare(card, pos: pos, t: t, reduced: reduced)
        let pose = EndgameAnimals.onStage(card, pos: pos, t: t, reduced: reduced)
        let wears = EndgameAnimals.wears(kind: card.titleKind, userIds: card.userIds, cast: cast)
        let span = side * EndgameAnimals.frame
        Canvas { context, size in
            let x = size.width / 2
            let y = size.height / 2
            if let spare, spare.opacity > 0,
                let sprite = KilnSprites.shared.tile(
                    [], glaze: 0, px: max(8, Int((span * 1.12 * displayScale).rounded(.up))))
            {
                var g = context
                g.opacity = spare.opacity
                let s = 1 + EndgameGlazeTiles.grow * spare.lift
                let f = side * EndgameGlazeTiles.span * s
                g.draw(Image(decorative: sprite, scale: 1), in: CGRect(x: x - f / 2, y: y - f / 2, width: f, height: f))
            }
            guard let pose, pose.opacity > 0, let kind = card.titleKind else { return }
            let fy = y + EndgameAnimals.sit * side
            var g = context
            g.opacity = pose.opacity
            if let stills = EndgameAnimalStills.shared.stills(kind) {
                var s = g
                s.opacity = pose.opacity * 0.6 * pose.shadow
                s.draw(Image(decorative: stills.shadow, scale: 1), in: CGRect(x: x - span / 2, y: fy - span / 2, width: span, height: span))
            }
            let w = span * pose.sx
            let h = span * pose.sy
            let image =
                pose.frame.flatMap { EndgameAnimalStills.shared.frame(kind, $0) }
                ?? KilnSprites.shared.animal(
                    kind, colors: wears.map(colorOf), pour: pose.glaze,
                    px: max(8, Int((span * displayScale).rounded(.up))))
            if let image {
                g.draw(Image(decorative: image, scale: 1), in: CGRect(x: x - w / 2, y: fy - EndgameAnimals.foot.y * h, width: w, height: h))
            }
        }
        .frame(width: span, height: span)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
