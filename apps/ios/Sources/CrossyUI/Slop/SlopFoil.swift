// A sheet of foil over the window, and what a finger does to it. What has been scratched away is a small
// picture kept in memory; the foil round it, its curled edge and its shadow are worked out from that.

#if os(iOS)
import MetalKit
import SwiftUI

@MainActor
final class SlopFoil {
    private static let side = 512
    /// What is under it, which waits for it.
    let cover = SlopCover()
    /// Where the foil is on the screen.
    var box = CGRect.zero
    var isDark = false { didSet { if isDark != oldValue { wake() } } }
    var light = SlopLight.moving { didSet { if light != oldValue { wake() } } }
    private var isStill: Bool { light == .still }
    /// Something changed, and whoever draws this may have stopped.
    fileprivate var wake: () -> Void = {}
    /// Something of it is on its way somewhere, whatever the light does.
    fileprivate var isBusy: Bool { cover.isOwed || isDirty || !dust.isEmpty || (gone < 1 && (fresh < 1 || isLeaving)) }
    /// There is foil or dust to draw at all.
    fileprivate var isThere: Bool { gone < 1 || !dust.isEmpty }
    private var pixels: CGContext?
    private var isDirty = true
    fileprivate var off: MTLTexture?
    /// What was off the last sheet, which stays on below the edge of the new one as that comes down.
    fileprivate var was: MTLTexture?
    fileprivate var print: MTLTexture?
    /// How far a new sheet has been laid, and how far the last one has gone: 0 to 1.
    fileprivate var fresh: Float = 1
    fileprivate var gone: Float = 1
    private var isLeaving = false
    private var hasLaid = false
    fileprivate var time = 0.0
    fileprivate struct Dust {
        var at: SIMD2<Float>
        var speed: SIMD2<Float>
        var turn: Float
        var spin: Float
        var size: Float
        var age: Float
        var life: Float
        var tone: Float
    }
    fileprivate var dust: [Dust] = []
    private var travelled: CGFloat = 0

    init() {
        pixels = CGContext(
            data: nil, width: Self.side, height: Self.side, bitsPerComponent: 8, bytesPerRow: Self.side,
            space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
        pixels?.setLineCap(.round)
        pixels?.setLineJoin(.round)
        pixels?.setBlendMode(.lighten)
        clear()
    }

    private func clear() { fill(0) }
    private func fill(_ gray: CGFloat) {
        guard let pixels else { return }
        pixels.setBlendMode(.normal)
        pixels.setFillColor(gray: gray, alpha: 1)
        pixels.fill(CGRect(x: 0, y: 0, width: Self.side, height: Self.side))
        pixels.setBlendMode(.lighten)
        isDirty = true
    }

    /// All of the new sheet is on, but for what has been scratched off it.
    fileprivate var isWhole: Bool { fresh >= 1 && gone <= 0 }
    /// There is none on, or the last of it is going.
    var isOff: Bool { gone >= 1 || isLeaving }

    /// A new sheet, laid from the top down, for `next` to come in under.
    func lay(for next: SlopUnder) {
        defer { wake() }
        cover.lay(for: next)
        if isOff { fill(1) }
        upload()
        swap(&off, &was)
        clear()
        gone = 0
        isLeaving = false
        // The first sheet is there before anybody looks.
        fresh = isStill || !hasLaid ? 1 : 0
        hasLaid = true
        if print == nil { print = Self.printed() }
    }
    /// All of it goes: whatever is under it is wanted whole.
    func leave() {
        guard gone < 1, !isLeaving else { return }
        isLeaving = true
        defer { wake() }
        if isStill { gone = 1 }
        guard !isStill, box.width > 0 else { return }
        for _ in 0..<150 {
            let at = SIMD2(
                Float(box.minX + .random(in: 0...1) * box.width), Float(box.minY + .random(in: 0...1) * box.height))
            shed(at, SIMD2(.random(in: -90...90), .random(in: -260 ... -20)), size: .random(in: 2...6))
        }
    }

    /// A stroke from one point of the screen to another. It answers how fast it went, 0 to 1, each time it
    /// has gone far enough to be felt again.
    @discardableResult
    func scratch(from: CGPoint, to: CGPoint, width: CGFloat = 44, isMine: Bool = true) -> Float? {
        guard gone < 1, !isLeaving, let pixels, box.width > 0 else { return nil }
        defer { wake() }
        let side = CGFloat(Self.side)
        func place(_ p: CGPoint) -> CGPoint {
            CGPoint(x: (p.x - box.minX) / box.width * side, y: side - (p.y - box.minY) / box.height * side)
        }
        let wide = width / box.width * side
        // Bare in the middle and thinner toward the edge, where the grain of the foil decides.
        for step in 0..<8 {
            let (share, gray) = (1.24 - CGFloat(step) * 0.075, 0.12 + CGFloat(step) * 0.125)
            pixels.setStrokeColor(gray: gray, alpha: 1)
            pixels.setLineWidth(wide * share)
            pixels.move(to: place(from))
            pixels.addLine(to: place(CGPoint(x: to.x + 0.01, y: to.y)))
            pixels.strokePath()
        }
        isDirty = true
        let far = hypot(to.x - from.x, to.y - from.y)
        travelled += far
        guard !isStill else { return nil }
        let way = SIMD2(Float(to.x - from.x), Float(to.y - from.y))
        for _ in 0..<min(6, Int(far / 5) + 1) where dust.count < 380 {
            let along = Float.random(in: 0...1)
            let aside = SIMD2(Float.random(in: -1...1), Float.random(in: -1...1)) * (Float(width) * 0.42)
            let at = SIMD2(Float(from.x), Float(from.y)) + way * along + aside
            let push = Float.random(in: 2...9)
            let loose = SIMD2(Float.random(in: -50...50), Float.random(in: -120...10))
            shed(at, way * push + loose, size: .random(in: 1.2...3.6))
        }
        guard isMine, travelled > 7 else { return nil }
        travelled = 0
        return Float(min(1, far / 26))
    }

    private func shed(_ at: SIMD2<Float>, _ speed: SIMD2<Float>, size: Float) {
        dust.append(
            Dust(
                at: at, speed: speed, turn: .random(in: 0...6), spin: .random(in: -14...14), size: size, age: 0,
                life: .random(in: 0.7...1.4), tone: .random(in: 0...1)))
    }

    /// How much has been scratched away, 0 to 1.
    var share: Double {
        guard let pixels, let data = pixels.data else { return 0 }
        let bytes = data.assumingMemoryBound(to: UInt8.self)
        var bare = 0
        for y in stride(from: 8, to: Self.side, by: 16) {
            for x in stride(from: 8, to: Self.side, by: 16) where bytes[y * Self.side + x] > 128 { bare += 1 }
        }
        return Double(bare) / 1024
    }

    fileprivate func step(_ seconds: Double) {
        time += seconds
        let dt = Float(seconds)
        if fresh < 1 { fresh = min(1, fresh + dt / 0.42) }
        if isLeaving, gone < 1 { gone = min(1, gone + dt / 0.5) }
        let down = SlopTilt.shared.down
        for index in dust.indices {
            dust[index].speed += down * 1500 * dt - dust[index].speed * 1.6 * dt
            dust[index].at += dust[index].speed * dt
            dust[index].turn += dust[index].spin * dt
            dust[index].age += dt
        }
        dust.removeAll { $0.age > $0.life }
        if isDirty { upload() }
    }

    private func upload() {
        guard let pixels, let data = pixels.data, let device = SlopPress.shared.device else { return }
        if off == nil {
            let made = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: .r8Unorm, width: Self.side, height: Self.side, mipmapped: false)
            off = device.makeTexture(descriptor: made)
        }
        off?.replace(
            region: MTLRegionMake2D(0, 0, Self.side, Self.side), mipmapLevel: 0, withBytes: data,
            bytesPerRow: pixels.bytesPerRow)
        isDirty = false
    }

    /// What is printed on the foil, which is all the telling how it needs.
    private static func printed() -> MTLTexture? {
        let side = 1024
        guard let device = SlopPress.shared.device,
            let context = CGContext(
                data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side,
                space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
        else { return nil }
        _ = SlopFace.ready
        context.setFillColor(gray: 0, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: side, height: side))
        context.translateBy(x: 512, y: 512)
        context.rotate(by: 0.32)
        let font = CTFontCreateWithName(SlopFace.saira.postScript as CFString, 74, nil)
        let line = CTLineCreateWithAttributedString(
            NSAttributedString(
                string: "SCRATCH ★ SCRATCH ★ SCRATCH ★ SCRATCH ★ SCRATCH ★ SCRATCH ★",
                attributes: [.font: font, .foregroundColor: UIColor.white.cgColor, .kern: 3]))
        for row in -8...8 {
            context.textPosition = CGPoint(x: -1000 + CGFloat(abs(row) % 2) * 142, y: CGFloat(row) * 96 - 24)
            CTLineDraw(line, context)
        }
        let made = MTLTextureDescriptor.texture2DDescriptor(
            pixelFormat: .r8Unorm, width: side, height: side, mipmapped: false)
        let texture = device.makeTexture(descriptor: made)
        if let data = context.data {
            texture?.replace(
                region: MTLRegionMake2D(0, 0, side, side), mipmapLevel: 0, withBytes: data,
                bytesPerRow: context.bytesPerRow)
        }
        return texture
    }
}

private struct SlopFoilPage {
    var size: SIMD2<Float>
    var tilt: SIMD2<Float>
    var box: SIMD4<Float>
    var time: Float
    var gone: Float
    var dim: Float
    var fresh: Float
}
private struct SlopSpeck {
    var at: SIMD2<Float>
    var size: Float
    var turn: Float
    var alpha: Float
    var tone: Float
    var pad = SIMD2<Float>(0, 0)
}

struct SlopFoilView: UIViewRepresentable {
    let foil: SlopFoil
    var isAsleep = false

    func makeCoordinator() -> Drawer { Drawer(foil: foil) }
    func makeUIView(context: Context) -> MTKView { SlopMetalView.make(context.coordinator) }
    func updateUIView(_ view: MTKView, context: Context) {
        let drawer = context.coordinator
        drawer.isAsleep = isAsleep
        foil.wake = { [weak view, weak drawer] in if drawer?.isAsleep == false { view?.isPaused = false } }
        view.isPaused = isAsleep
    }

    @MainActor
    final class Drawer: NSObject, MTKViewDelegate {
        let foil: SlopFoil
        var isAsleep = false
        private var last: CFTimeInterval?
        /// The sheet a frame is out for.
        private var asked: Int?
        init(foil: SlopFoil) { self.foil = foil }
        func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) { foil.wake() }

        func draw(in view: MTKView) {
            let now = CACurrentMediaTime()
            foil.step(min(0.05, now - (last ?? now)))
            last = now
            let press = SlopPress.shared
            // With no foil on, or none that changes, there is nothing to draw again.
            defer {
                if !foil.isBusy, foil.light != .moving || !foil.isThere, press.isReady {
                    view.isPaused = true
                    last = nil
                }
            }
            guard press.isReady, let pass = view.currentRenderPassDescriptor, let drawable = view.currentDrawable,
                let work = press.queue?.makeCommandBuffer(), let pen = work.makeRenderCommandEncoder(descriptor: pass)
            else { return }
            let size = view.bounds.size
            var page = SlopFoilPage(
                size: SIMD2(Float(size.width), Float(size.height)), tilt: SlopTilt.shared.value,
                box: SIMD4(
                    Float(foil.box.minX), Float(foil.box.minY), Float(foil.box.width), Float(foil.box.height)),
                time: Float(foil.time), gone: foil.gone, dim: foil.isDark ? 0.66 : 1, fresh: foil.fresh)
            let long = MemoryLayout<SlopFoilPage>.stride
            if foil.gone < 1, let state = press.pipeline("foil"), let off = foil.off, let was = foil.was,
                let print = foil.print
            {
                pen.setRenderPipelineState(state)
                pen.setVertexBytes(&page, length: long, index: 0)
                pen.setFragmentBytes(&page, length: long, index: 0)
                pen.setFragmentTexture(off, index: 0)
                pen.setFragmentTexture(print, index: 1)
                pen.setFragmentTexture(was, index: 2)
                pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
                if foil.isWhole { say(foil.cover.sheet, when: work) }
            }
            if !foil.dust.isEmpty, let state = press.pipeline("speck") {
                // Bytes handed over with the drawing are 4 KB at most, so the dust goes in handfuls.
                let specks = foil.dust.map {
                    SlopSpeck(
                        at: $0.at, size: $0.size, turn: $0.turn, alpha: min(1, ($0.life - $0.age) * 5), tone: $0.tone)
                }
                pen.setRenderPipelineState(state)
                pen.setVertexBytes(&page, length: long, index: 0)
                pen.setFragmentBytes(&page, length: long, index: 0)
                for from in stride(from: 0, to: specks.count, by: 120) {
                    let some = Array(specks[from..<min(from + 120, specks.count)])
                    pen.setVertexBytes(some, length: some.count * MemoryLayout<SlopSpeck>.stride, index: 1)
                    pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: some.count)
                }
            }
            pen.endEncoding()
            work.present(drawable)
            work.commit()
        }

        /// What is under this sheet may come in once the phone has drawn it.
        private func say(_ sheet: Int, when work: MTLCommandBuffer) {
            guard foil.cover.isOwed, asked != sheet else { return }
            asked = sheet
            work.addCompletedHandler { [weak self] work in
                let isDrawn = work.status == .completed
                Task { @MainActor in
                    if isDrawn { self?.foil.cover.isWhole(sheet) } else { self?.asked = nil }
                }
            }
        }
    }
}
#endif
