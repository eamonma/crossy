// The poster: rays from edge to edge and lines of metal type over them, lit by how the phone is held. One
// drawing for the whole screen. It is drawn only while it can be seen, and it takes no touch of its own.

#if os(iOS)
import CrossySlop
import MetalKit
import SwiftUI

/// The one device, with the shaders and both sheets of letters. Ready some way into the first screen; until
/// then nothing is drawn, and the screen is its plain self.
@MainActor
final class SlopPress {
    static let shared = SlopPress()
    let device: MTLDevice?
    let queue: MTLCommandQueue?
    let gold: SlopCast?
    let chrome: SlopCast?
    private nonisolated static let names = ["ground", "plate", "letter", "foil", "speck"]
    private var warming: Task<Void, Never>?
    private var pipelines: [String: MTLRenderPipelineState] = [:]
    private var pictures: [String: MTLTexture] = [:]

    private init() {
        device = MTLCreateSystemDefaultDevice()
        queue = device?.makeCommandQueue()
        gold = device.flatMap { SlopCast(kind: .gold, device: $0) }
        chrome = device.flatMap { SlopCast(kind: .chrome, device: $0) }
    }

    /// Compiles the shaders and casts the alphabet, once, away from the main thread.
    func warm() {
        guard warming == nil, let device else { return }
        let sheets = [gold, chrome].compactMap { $0 }
        warming = Task {
            async let cast: Void = Self.cast(sheets)
            pipelines = await Self.pipelines(device)
            await cast
        }
    }
    /// Everything there is to draw with is made, so nothing is drawn before what goes over it can be.
    var isReady: Bool { pipelines.count == Self.names.count }
    /// Waits until it is ready, and answers whether it ever will be.
    func isWarm() async -> Bool {
        warm()
        await warming?.value
        return isReady
    }

    private nonisolated static func cast(_ sheets: [SlopCast]) async {
        for letter in "ETAOINSHRDLCUMWFGYPBVKJXQZ" {
            for sheet in sheets { _ = sheet.glyph(letter) }
        }
    }

    func cast(_ kind: SlopMetalKind) -> SlopCast? { kind.face == .bowlby ? gold : chrome }

    func pipeline(_ name: String) -> MTLRenderPipelineState? { pipelines[name] }
    private nonisolated static func pipelines(_ device: MTLDevice) async -> [String: MTLRenderPipelineState] {
        guard let library = try? await device.makeLibrary(source: SlopShaders.source, options: nil) else { return [:] }
        var ready: [String: MTLRenderPipelineState] = [:]
        for name in names {
            let made = MTLRenderPipelineDescriptor()
            made.vertexFunction = library.makeFunction(name: name == "ground" ? "page_v" : "\(name)_v")
            made.fragmentFunction = library.makeFunction(name: "\(name)_f")
            let colors = made.colorAttachments[0]!
            colors.pixelFormat = .bgra8Unorm
            colors.isBlendingEnabled = true
            colors.sourceRGBBlendFactor = .one
            colors.sourceAlphaBlendFactor = .one
            colors.destinationRGBBlendFactor = .oneMinusSourceAlpha
            colors.destinationAlphaBlendFactor = .oneMinusSourceAlpha
            ready[name] = try? await device.makeRenderPipelineState(descriptor: made)
        }
        return ready
    }

    func picture(_ name: String) -> MTLTexture? {
        if let known = pictures[name] { return known }
        guard let device, let image = SlopArt.image(name).cgImage else { return nil }
        let made = try? MTKTextureLoader(device: device).newTexture(cgImage: image, options: [.SRGB: false])
        pictures[name] = made
        return made
    }
}

/// One line of poster type in its place.
struct SlopMetalLine: Equatable, Identifiable {
    let id: String
    var text: String
    var kind: SlopMetalKind
    /// Where it may stand. It is as large as fits, and stands in the middle.
    var box: CGRect
    /// The largest its capitals get, in points.
    var most: CGFloat = 400
    /// Comes in with a slam, or is simply there.
    var isSlammed = true
}

/// A picture in its place.
struct SlopPlate: Equatable, Identifiable {
    let id: String
    var picture: String
    var box: CGRect
    var turn: Double = 0
    var gilt: CGFloat = 7
    var isSlammed = true
}

/// What stands on the poster, and how each letter moves.
@MainActor
final class SlopStage {
    fileprivate struct Letter {
        let glyph: SlopCast.Glyph
        /// Its middle at rest.
        var home: SIMD2<Float>
        var off = SIMD2<Float>(0, 0)
        var speed = SIMD2<Float>(0, 0)
        var turn: Float = 0
        var spin: Float = 0
    }
    fileprivate struct Cast {
        var line: SlopMetalLine
        var size: Float
        var letters: [Letter]
        var age: Double
        var falls = false
        var fadesFrom: Double?
    }

    var center = CGPoint(x: 0.5, y: 0.45) { didSet { if center != oldValue { wake() } } }
    var isDark = false { didSet { if isDark != oldValue { wake() } } }
    /// How it may move (SlopLight).
    var light = SlopLight.moving { didSet { if light != oldValue { wake() } } }
    private var isStill: Bool { light == .still }
    var backdrop: String? { didSet { if backdrop != oldValue { wake() } } }
    var shade: Float = 0.4 { didSet { if shade != oldValue { wake() } } }
    /// Something changed, and whoever draws this may have stopped.
    fileprivate var wake: () -> Void = {}
    /// Something on it is on its way somewhere, whatever the light does.
    fileprivate var isBusy: Bool {
        (leftFor != nil && !isGone) || casts.contains { $0.age < 0.4 || $0.fadesFrom != nil || $0.falls }
            || hung.contains { $0.age < 0.4 || $0.fadesFrom != nil || $0.falls } || type.isBusy
    }
    /// Letters that are each put in their place: what is typed on the poster, and the promise over it.
    let type = SlopStruckType()
    /// What this is drawn in. Its points are the letters' points, also while the page is still coming on.
    fileprivate(set) weak var page: UIView?
    /// The board's top and bottom, which the ground draws back from.
    var gap: ClosedRange<CGFloat> = 0...0
    /// The ground is on its way out since this many seconds.
    private var leftFor: Double?
    private(set) var isGone = false
    fileprivate var casts: [Cast] = []
    fileprivate struct Hung {
        var plate: SlopPlate
        var age: Double
        var off = SIMD2<Float>(0, 0)
        var speed = SIMD2<Float>(0, 0)
        var spin: Float = 0
        var turn: Float = 0
        var fadesFrom: Double?
        var falls = false
    }
    fileprivate var hung: [Hung] = []
    fileprivate var time = 0.0
    static let leaving = 0.42

    func set(_ lines: [SlopMetalLine]) {
        defer { wake() }
        for index in casts.indices where !casts[index].falls && casts[index].fadesFrom == nil {
            if !lines.contains(where: { $0.id == casts[index].line.id }) { casts[index].fadesFrom = time }
        }
        for line in lines {
            if let index = casts.firstIndex(where: { $0.line.id == line.id && $0.fadesFrom == nil }) {
                if casts[index].line != line {
                    let age = casts[index].age
                    casts[index] = lay(line)
                    casts[index].age = casts[index].line.text == line.text ? age : 1
                }
            } else {
                casts.append(lay(line))
            }
        }
    }

    func hang(_ plates: [SlopPlate]) {
        defer { wake() }
        for index in hung.indices where !hung[index].falls && hung[index].fadesFrom == nil {
            if !plates.contains(where: { $0.id == hung[index].plate.id }) { hung[index].fadesFrom = time }
        }
        for plate in plates {
            if let index = hung.firstIndex(where: { $0.plate.id == plate.id && $0.fadesFrom == nil }) {
                hung[index].plate = plate
            } else {
                hung.append(Hung(plate: plate, age: plate.isSlammed ? 0 : 1))
            }
        }
    }

    private func lay(_ line: SlopMetalLine) -> Cast {
        guard let cast = SlopPress.shared.cast(line.kind) else {
            return Cast(line: line, size: 0, letters: [], age: 0)
        }
        let text = SlopCast.capitals(line.text)
        let wide = cast.width(text)
        let size = min(
            Float(line.box.width) / (wide + 0.24), Float(line.box.height) / (cast.capHeight + 0.3),
            Float(line.most) / cast.capHeight)
        var x = Float(line.box.midX) - wide * size / 2
        let top = Float(line.box.midY) - cast.capHeight * size / 2 - 0.03 * size
        var letters: [Letter] = []
        for character in text {
            guard let glyph = cast.glyph(character) else {
                x += 0.3 * size
                continue
            }
            if character != " " {
                let left = x - Float(SlopCast.pad / SlopCast.em) * size
                letters.append(
                    Letter(
                        glyph: glyph,
                        home: SIMD2(
                            left + glyph.width * size / 2, top - glyph.capTop * size + glyph.height * size / 2)))
            }
            x += glyph.advance * size
        }
        return Cast(line: line, size: size, letters: letters, age: line.isSlammed ? 0 : 1)
    }

    /// Rows of type in a box, as large as fit, letter by letter.
    func lay(_ rows: [String], _ kind: SlopMetalKind, in box: CGRect) -> [SlopStruck] {
        guard let cast = SlopPress.shared.cast(kind), box.height > 8 else { return [] }
        let each = box.height / CGFloat(rows.count)
        return rows.enumerated().flatMap { index, row -> [SlopStruck] in
            let text = SlopCast.capitals(row)
            let wide = cast.width(text)
            let em = CGFloat(min(Float(box.width) / (wide + 0.24), Float(each) / (cast.capHeight + 0.22)))
            var x = box.midX - CGFloat(wide) * em / 2
            let foot = box.minY + each * (CGFloat(index) + 0.5) + CGFloat(cast.capHeight - 0.06) * em / 2
            return text.compactMap { letter in
                let advance = CGFloat(cast.glyph(letter)?.advance ?? 0.3) * em
                defer { x += advance }
                return letter == " " ? nil : SlopStruck(letter: letter, pen: CGPoint(x: x, y: foot), em: em)
            }
        }
    }

    /// The letters come loose and the ground draws back.
    func leave() {
        guard leftFor == nil else { return }
        leftFor = 0
        defer { wake() }
        var dice = SlopDice(UInt32(casts.count + 7))
        for index in hung.indices {
            hung[index].falls = true
            hung[index].speed = SIMD2(Float(dice.roll() - 0.5) * 160, Float(-120 - dice.roll() * 120))
            hung[index].spin = Float(dice.roll() - 0.5) * 4
        }
        for index in casts.indices {
            casts[index].falls = true
            for i in casts[index].letters.indices {
                casts[index].letters[i].speed = SIMD2(
                    Float(dice.roll() - 0.5) * 260, Float(-60 - dice.roll() * 210))
                casts[index].letters[i].spin = Float(dice.roll() - 0.5) * 9
            }
        }
    }

    fileprivate func step(_ seconds: Double) {
        time += seconds
        if let left = leftFor {
            leftFor = left + seconds
            if left > 1.4 {
                isGone = true
                casts = []
                hung = []
            }
        }
        let dt = Float(seconds)
        type.step(dt, isStill: isStill)
        let down = SlopTilt.shared.down
        for index in hung.indices {
            hung[index].age += seconds
            if hung[index].falls { hung[index].speed += down * 2600 * dt }
            hung[index].off += hung[index].speed * dt
            hung[index].turn += hung[index].spin * dt
        }
        hung.removeAll { one in one.fadesFrom.map { time - $0 > 0.2 } ?? false }
        for index in casts.indices {
            casts[index].age += seconds
            for i in casts[index].letters.indices {
                var letter = casts[index].letters[i]
                guard casts[index].falls else { continue }
                letter.speed += down * 2600 * dt
                letter.off += letter.speed * dt
                letter.turn += letter.spin * dt
                casts[index].letters[i] = letter
            }
        }
        casts.removeAll { cast in
            if let from = cast.fadesFrom { return time - from > 0.16 }
            return false
        }
    }

    fileprivate func fill(_ out: inout [SlopLetter]) {
        for cast in casts {
            // In with a slam: large, then home in 300 ms.
            let t = isStill ? 1 : min(1, cast.age / 0.30)
            let eased = Float(1 - pow(2, -10 * t))
            let grow = t >= 1 ? 1 : 1.5 - 0.5 * eased
            var alpha = t >= 1 ? 1 : min(1, eased * 1.4)
            if let from = cast.fadesFrom { alpha *= Float(max(0, 1 - (time - from) / 0.16)) }
            let middle = SIMD2(Float(cast.line.box.midX), Float(cast.line.box.midY))
            let sheet = SlopPress.shared.cast(cast.line.kind)
            for pass in 0..<2 {
                for letter in cast.letters {
                    let at = middle + (letter.home - middle) * grow + letter.off
                    out.append(
                        SlopLetter(
                            center: at,
                            half: SIMD2(letter.glyph.width, letter.glyph.height) * cast.size / 2,
                            uv: letter.glyph.uv, skew: cast.line.kind == .gold ? 0.123 : 0.158,
                            turn: letter.turn, scale: grow,
                            alpha: alpha, capTop: letter.glyph.capTop, capHeight: sheet?.capHeight ?? 0.8,
                            tall: letter.glyph.height, kind: Float(cast.line.kind.rawValue), pass: Float(pass),
                            depth: 1, small: 0, em: cast.size))
                }
            }
        }
    }

    /// Puts these letters in their places; the ones that were there go to theirs.
    func strike(
        _ group: String, _ kind: SlopMetalKind, _ letters: [SlopStruck], flies: Bool = false,
        clip: ClosedRange<CGFloat>? = nil
    ) {
        type.strike(group, kind, letters, flies: flies, isStill: isStill, clip: clip)
        wake()
    }
    /// Puts these there as they are, without a strike: an example, not something typed.
    func print(_ group: String, _ kind: SlopMetalKind, _ letters: [SlopStruck], alpha: Float) {
        type.strike(group, kind, letters, flies: false, isStill: true, clip: nil, alpha: alpha)
        wake()
    }

    fileprivate func fillType(_ out: inout [SlopLetter]) {
        for group in type.groups {
            // Every letter's thickness first, or one letter's lies on the face of the letter before.
            for pass in 0..<2 {
                for one in group.letters {
                    let alpha = one.alpha * group.showing(one)
                    guard alpha > 0.01 else { continue }
                    // How many times smaller than the sheet, at three pixels to a point.
                    let small = max(0, min(Float(SlopCast.levels - 1), log2(Float(SlopCast.em) / (one.em * 3))))
                    let depth = max(0.3, min(1, (one.em - 26) / 40))
                    out.append(
                        SlopLetter(
                            center: one.at, half: SIMD2(one.glyph.width, one.glyph.height) * one.em / 2,
                            uv: one.glyph.uv, skew: group.kind == .chrome ? 0.158 : 0.123, turn: 0, scale: one.scale,
                            alpha: alpha, capTop: one.glyph.capTop, capHeight: group.capHeight,
                            tall: one.glyph.height, kind: Float(group.kind.rawValue), pass: Float(pass), depth: depth,
                            small: small, em: one.em))
                }
            }
        }
    }

    fileprivate func panes() -> [(picture: MTLTexture, page: SlopPane)] {
        hung.compactMap { one in
            guard let picture = SlopPress.shared.picture(one.plate.picture) else { return nil }
            let t = isStill ? 1 : min(1, one.age / 0.34)
            let eased = Float(1 - pow(2, -10 * t))
            var alpha: Float = t >= 1 ? 1 : min(1, eased * 1.3)
            if let from = one.fadesFrom { alpha *= Float(max(0, 1 - (time - from) / 0.2)) }
            let box = one.plate.box
            let wide = Float(box.width / box.height) / (Float(picture.width) / Float(picture.height))
            return (
                picture,
                SlopPane(
                    center: SIMD2(Float(box.midX), Float(box.midY)) + one.off,
                    half: SIMD2(Float(box.width), Float(box.height)) / 2,
                    fit: wide > 1 ? SIMD2(1, 1 / wide) : SIMD2(wide, 1),
                    turn: Float(one.plate.turn * .pi / 180) + one.turn, alpha: alpha,
                    gilt: Float(one.plate.gilt), scale: t >= 1 ? 1 : 1.18 - 0.18 * eased))
        }
    }

    fileprivate func page(_ size: CGSize) -> SlopPage {
        var print = SIMD2<Float>(1, 1)
        if let backdrop, let picture = SlopPress.shared.picture(backdrop) {
            let wide = Float(size.width / size.height) / (Float(picture.width) / Float(picture.height))
            print = wide > 1 ? SIMD2(0.98, 0.98 / wide) : SIMD2(0.98 * wide, 0.98)
        }
        let open = leftFor.map { Float(min(1, max(0.0001, $0 / Self.leaving))) } ?? 0
        return SlopPage(
            size: SIMD2(Float(size.width), Float(size.height)), tilt: SlopTilt.shared.value,
            center: SIMD2(Float(center.x * size.width), Float(center.y * size.height)), time: Float(time),
            dim: isDark ? 0.62 : 1,
            gap: SIMD4(Float(gap.lowerBound), Float(gap.upperBound), open, backdrop == nil ? 0 : 0.34),
            print: print, shade: SIMD2(shade, 0))
    }
}

private struct SlopPage {
    var size: SIMD2<Float>
    var tilt: SIMD2<Float>
    var center: SIMD2<Float>
    var time: Float
    var dim: Float
    var gap: SIMD4<Float>
    var print: SIMD2<Float>
    var shade: SIMD2<Float>
}
private struct SlopPane {
    var center: SIMD2<Float>
    var half: SIMD2<Float>
    var fit: SIMD2<Float>
    var turn: Float
    var alpha: Float
    var gilt: Float
    var scale: Float
    var pad = SIMD2<Float>(0, 0)
}
private struct SlopLetter {
    var center: SIMD2<Float>
    var half: SIMD2<Float>
    var uv: SIMD4<Float>
    var skew: Float
    var turn: Float
    var scale: Float
    var alpha: Float
    var capTop: Float
    var capHeight: Float
    var tall: Float
    var kind: Float
    var pass: Float
    /// How thick it is, and how much its tones differ: 1 at poster size.
    var depth: Float
    /// Which of the sheet's smaller copies it is drawn from.
    var small: Float
    var em: Float
}

struct SlopStageView: UIViewRepresentable {
    let stage: SlopStage
    /// Nobody can see it: the app is behind something, or the art has gone.
    var isAsleep = false

    func makeCoordinator() -> Drawer { Drawer(stage: stage) }
    func makeUIView(context: Context) -> MTKView {
        let view = SlopMetalView.make(context.coordinator)
        stage.page = view
        SlopPress.shared.warm()
        return view
    }
    func updateUIView(_ view: MTKView, context: Context) {
        let drawer = context.coordinator
        drawer.isAsleep = isAsleep
        stage.wake = { [weak view, weak drawer] in if drawer?.isAsleep == false { view?.isPaused = false } }
        view.isPaused = isAsleep
    }

    @MainActor
    final class Drawer: NSObject, MTKViewDelegate {
        let stage: SlopStage
        var isAsleep = false
        private var last: CFTimeInterval?
        private var letters: [SlopLetter] = []
        private var buffers: [MTLBuffer] = []
        private var turn = 0
        private let ring = DispatchSemaphore(value: 3)

        init(stage: SlopStage) { self.stage = stage }
        func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) { stage.wake() }

        func draw(in view: MTKView) {
            let now = CACurrentMediaTime()
            let gone = min(0.05, now - (last ?? now))
            last = now
            SlopTilt.shared.step(gone)
            stage.step(gone)
            let press = SlopPress.shared
            // With the light standing still there is nothing to draw again until something changes.
            defer {
                if stage.light != .moving, !stage.isBusy, press.isReady {
                    view.isPaused = true
                    last = nil
                }
            }
            guard press.isReady, let pass = view.currentRenderPassDescriptor, let drawable = view.currentDrawable,
                let work = press.queue?.makeCommandBuffer(), let pen = work.makeRenderCommandEncoder(descriptor: pass)
            else { return }
            #if DEBUG || SLOP_FRAMES
                SlopFrames.shared.tick(work)
            #endif
            var page = stage.page(view.bounds.size)
            func set(_ state: MTLRenderPipelineState) {
                pen.setRenderPipelineState(state)
                pen.setVertexBytes(&page, length: MemoryLayout<SlopPage>.stride, index: 0)
                pen.setFragmentBytes(&page, length: MemoryLayout<SlopPage>.stride, index: 0)
            }
            if !stage.isGone, let ground = press.pipeline("ground"),
                let print = stage.backdrop.flatMap(press.picture) ?? press.picture("sun")
            {
                set(ground)
                pen.setFragmentTexture(print, index: 0)
                pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
            }
            let panes = stage.panes()
            if !panes.isEmpty, let state = press.pipeline("plate") {
                set(state)
                for pane in panes {
                    var one = pane.page
                    pen.setVertexBytes(&one, length: MemoryLayout<SlopPane>.stride, index: 1)
                    pen.setFragmentBytes(&one, length: MemoryLayout<SlopPane>.stride, index: 1)
                    pen.setFragmentTexture(pane.picture, index: 0)
                    pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
                }
            }
            letters.removeAll(keepingCapacity: true)
            stage.fill(&letters)
            stage.fillType(&letters)
            if !letters.isEmpty, let state = press.pipeline("letter"), let gold = press.gold, let chrome = press.chrome,
                let buffer = nextBuffer(for: letters, press.device)
            {
                work.addCompletedHandler { [ring] _ in ring.signal() }
                set(state)
                pen.setVertexBuffer(buffer, offset: 0, index: 1)
                pen.setFragmentBuffer(buffer, offset: 0, index: 1)
                pen.setFragmentTexture(gold.texture, index: 0)
                pen.setFragmentTexture(chrome.texture, index: 1)
                pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: letters.count)
            }
            pen.endEncoding()
            work.present(drawable)
            work.commit()
        }

        /// One of three, so that none is written while it is still being drawn. Whoever takes one gives it back.
        private func nextBuffer(for letters: [SlopLetter], _ device: MTLDevice?) -> MTLBuffer? {
            let long = letters.count * MemoryLayout<SlopLetter>.stride
            while buffers.count < 3 {
                guard let made = device?.makeBuffer(length: 32 * 1024, options: .storageModeShared) else { return nil }
                buffers.append(made)
            }
            ring.wait()
            turn = (turn + 1) % 3
            if buffers[turn].length < long {
                guard let made = device?.makeBuffer(length: long * 2, options: .storageModeShared) else {
                    ring.signal()
                    return nil
                }
                buffers[turn] = made
            }
            memcpy(buffers[turn].contents(), letters, long)
            return buffers[turn]
        }
    }
}

@MainActor
enum SlopMetalView {
    static func make(_ drawer: any MTKViewDelegate) -> MTKView {
        let view = MTKView(frame: .zero, device: SlopPress.shared.device)
        view.delegate = drawer
        view.preferredFramesPerSecond = 120
        view.colorPixelFormat = .bgra8Unorm
        view.isOpaque = false
        view.backgroundColor = .clear
        view.clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        view.isUserInteractionEnabled = false
        view.isAccessibilityElement = false
        return view
    }
}
#endif
