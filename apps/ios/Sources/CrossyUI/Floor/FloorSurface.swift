// The floor on the screen: its fingers, its frames and what is felt. A frame is drawn only while something
// moves. What moves, and how, is FloorWorld's.

#if os(iOS)
    import CrossyFloor
    import Metal
    import QuartzCore
    import SwiftUI
    import UIKit
    import simd

    final class FloorSurface: UIView {
        override class var layerClass: AnyClass { CAMetalLayer.self }
        private var metal: CAMetalLayer { layer as! CAMetalLayer }

        private let renderer = MTLCreateSystemDefaultDevice().flatMap { FloorRenderer(device: $0) }
        private(set) var world: FloorWorld?
        private var laid: FloorLaid?
        private var look: FloorLook?
        private var chairs: [FloorChair] = []
        private let hand = FloorHand()
        private var link: CADisplayLink?
        private var last: CFTimeInterval?
        /// The tip of the phone the last frame was drawn for.
        private var tipped = SIMD2<Float>(0, 0)
        private var watch: Task<Void, Never>?
        let times = FloorTimes()
        /// Points drawn for each of the screen's. Where a frame takes too long there are fewer, and never fewer
        /// frames.
        private var density: CGFloat = 3
        /// Called when a debug build's read-out is asked for: three fingers, tapped.
        var onThree: () -> Void = {}

        override init(frame: CGRect) {
            super.init(frame: frame)
            isMultipleTouchEnabled = true
            isOpaque = true
            metal.device = renderer?.device
            metal.pixelFormat = FloorRenderer.format
            metal.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
            metal.framebufferOnly = true
            metal.isOpaque = true
            Task { [weak self] in
                do { try await self?.renderer?.warm() } catch { self?.say(error) }
                self?.wake()
            }
        }
        /// A debug build says why there is only bare ground.
        private func say(_ error: Error) {
            #if DEBUG
                let label = UILabel(frame: bounds.insetBy(dx: 20, dy: 120))
                label.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                label.numberOfLines = 0
                label.font = .monospacedSystemFont(ofSize: 11, weight: .regular)
                label.text = String(describing: error)
                addSubview(label)
            #endif
        }
        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("never made from a file") }

        // MARK: - What it shows

        var insets = UIEdgeInsets.zero { didSet { if insets != oldValue { fit() } } }
        var isCalm = false {
            didSet {
                world?.isCalm = isCalm
                follow()
                if isCalm != oldValue { wake() }
            }
        }

        func dress(_ look: FloorLook) {
            guard look != self.look else { return }
            self.look = look
            backgroundColor = UIColor(
                red: CGFloat(look.ground.x), green: CGFloat(look.ground.y), blue: CGFloat(look.ground.z), alpha: 1)
            renderer?.dress(look)
            world?.isDark = look.isDark
            world?.tones = laid?.puzzles.map { $0?.tone(look.people) } ?? []
            wake()
        }
        func lay(_ laid: FloorLaid, chairs: [FloorChair]) {
            guard laid.puzzles != self.laid?.puzzles || chairs != self.chairs else { return }
            let isSame = laid.plan == self.laid?.plan
            (self.laid, self.chairs) = (laid, chairs)
            renderer?.lay(laid.puzzles, chairs: chairs)
            let tones = look.map { look in laid.puzzles.map { $0?.tone(look.people) } } ?? []
            // More colours on the same floor leave everything on it where it is, a crystal in a hand included.
            if isSame, world != nil {
                world!.tones = tones
            } else {
                var world = FloorWorld(plan: laid.plan, tones: tones)
                world.isDark = look?.isDark ?? false
                world.isCalm = isCalm
                self.world = world
                grips.removeAll()
                fit()
            }
            world!.paint(laid.puzzles.map { $0 != nil })
            world!.stand(laid.standing())
            wake()
            let kinds = laid.standing().map(\.kind).filter { renderer?.has($0) == false }
            Task { [weak self] in
                for kind in kinds {
                    guard let picture = await Self.picture(kind) else { continue }
                    self?.renderer?.add(kind, picture: picture)
                    self?.world?.standUp(kind)
                    self?.wake()
                }
            }
        }
        private nonisolated static func picture(_ kind: String) async -> Data? { FloorPicture.porcelain(kind) }

        override func layoutSubviews() {
            super.layoutSubviews()
            fit()
        }
        private func fit() {
            guard bounds.width > 0 else { return }
            let scale = min(density, traitCollection.displayScale)
            metal.contentsScale = scale
            metal.drawableSize = CGSize(width: (bounds.width * scale).rounded(), height: (bounds.height * scale).rounded())
            world?.frame = FloorFrame(
                size: SIMD2(Float(bounds.width), Float(bounds.height)), top: Float(insets.top), left: Float(insets.left),
                bottom: Float(insets.bottom), right: Float(insets.right))
            wake()
        }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            link?.invalidate()
            link = nil
            if let window {
                density = window.screen.scale
                let link = CADisplayLink(target: self, selector: #selector(frame(_:)))
                link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
                link.isPaused = true
                link.add(to: .main, forMode: .common)
                self.link = link
                fit()
            } else {
                hand.quiet()
            }
            follow()
        }

        // MARK: - Frames

        func wake() {
            guard renderer?.isReady == true, world != nil, look != nil, link?.isPaused == true else { return }
            last = nil
            link?.isPaused = false
        }

        @objc private func frame(_ link: CADisplayLink) {
            guard let renderer, world != nil, bounds.width > 0 else { return }
            let due = link.targetTimestamp - link.timestamp
            let apart = last.map { link.targetTimestamp - $0 }
            last = link.targetTimestamp
            let began = CACurrentMediaTime()
            SlopTilt.shared.step(apart ?? due)
            tipped = SlopTilt.shared.value
            world!.tip = tipped
            let moves = world!.step(Float(min(0.05, max(0.001, apart ?? due))))
            feel()
            let stepped = CACurrentMediaTime() - began
            guard let drawable = metal.nextDrawable() else { return }
            let times = times
            renderer.draw(world!, to: drawable.texture) { work in
                work.addCompletedHandler { times.drew($0.gpuEndTime - $0.gpuStartTime) }
                work.present(drawable)
            }
            times.frame(apart: apart, due: due, step: stepped)
            keepUp(due)
            if !moves {
                link.isPaused = true
                hand.quiet()
            }
        }

        private func feel() {
            guard let now = world else { return }
            let told = world!.takeTold()
            // One of each kind in a frame is all a hand can tell apart.
            for (index, one) in told.enumerated() where index < 3 { hand.feel(one) }
            let isMoving = simd_length(now.crystal.speed) > 0
            let speed = now.crystal.isOnTable || now.crystal.high > 0.08 ? 0 : simd_length(now.crystal.speed) * now.camera.scale
            hand.drag(speed: isMoving ? speed : 0, isOnGlaze: now.plan.slab(at: now.crystal.at) != nil)
        }

        /// The graphics chip has most of a frame to itself, and no more.
        private func keepUp(_ due: Double) {
            guard density > 1.5, let draw = times.takeDraw(over: 40), draw > due * 0.85 else { return }
            density = max(1.5, min(density, traitCollection.displayScale) - 0.4)
            fit()
        }
        var drawnAt: CGFloat { metal.contentsScale }

        /// Whether the light follows how the phone is held. While nothing is drawn a look now and then is enough
        /// to see that it has been tipped.
        private func follow() {
            let follows = window != nil && !isCalm
            SlopTilt.shared.want(follows, self)
            watch?.cancel()
            watch = nil
            guard follows else { return }
            watch = Task { [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(for: .milliseconds(100))
                    guard let self, let link = self.link else { return }
                    guard link.isPaused else { continue }
                    SlopTilt.shared.step(0.1)
                    if simd_distance(SlopTilt.shared.value, self.tipped) > 0.06 { self.wake() }
                }
            }
        }

        // MARK: - Fingers

        private struct Grip {
            let touch: UITouch
            let from: CGPoint
            let since: TimeInterval
            var at: CGPoint
            var hasMoved = false
            /// It has the crystal, by this much off its middle.
            var crystal: SIMD2<Float>?
            /// Where it has been a moment ago, for how fast it goes when it lets go.
            var trail: [(at: CGPoint, when: TimeInterval)]
        }
        private var grips: [Grip] = []
        private var pinch: (apart: CGFloat, scale: Float, held: SIMD2<Float>)?
        private var hadThree = false

        /// How far a finger goes before it is a drag and not a press.
        private static let slop: CGFloat = 6

        private func point(_ p: CGPoint) -> SIMD2<Float> { SIMD2(Float(p.x), Float(p.y)) }

        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard world != nil else { return }
            hand.wake()
            for touch in touches {
                let at = touch.location(in: self)
                var grip = Grip(touch: touch, from: at, since: touch.timestamp, at: at, trail: [(at, touch.timestamp)])
                // Another finger beside one that has the crystal does nothing.
                if grips.contains(where: { $0.crystal != nil && $0.hasMoved }) { continue }
                if grips.isEmpty, world!.takesCrystal(at: point(at)) {
                    let on = world!.onFloor(point(at))
                    grip.crystal = world!.crystal.at - on
                    world!.press(at: on)
                } else {
                    world!.touch()
                }
                grips.append(grip)
            }
            if grips.count == 3 { hadThree = true }
            if grips.count == 2 { startPinch() }
            wake()
        }

        private func startPinch() {
            for index in grips.indices where grips[index].crystal != nil {
                grips[index].crystal = nil
                world!.letGo(speed: .zero)
            }
            let (a, b) = (grips[0].at, grips[1].at)
            let middle = point(CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2))
            pinch = (max(20, hypot(a.x - b.x, a.y - b.y)), world!.camera.scale, world!.onFloor(middle))
        }

        override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard world != nil else { return }
            for touch in touches {
                guard let index = grips.firstIndex(where: { $0.touch === touch }) else { continue }
                let (was, at) = (grips[index].at, touch.location(in: self))
                grips[index].at = at
                for one in event?.coalescedTouches(for: touch) ?? [touch] {
                    grips[index].trail.append((one.preciseLocation(in: self), one.timestamp))
                }
                grips[index].trail.removeAll { touch.timestamp - $0.when > 0.06 }
                if hypot(at.x - grips[index].from.x, at.y - grips[index].from.y) > Self.slop { grips[index].hasMoved = true }
                guard pinch == nil, grips[index].hasMoved else { continue }
                if let off = grips[index].crystal {
                    world!.drag(to: world!.onFloor(point(at)) + off)
                } else if world!.isNear, grips.count == 1 {
                    world!.look(scale: world!.camera.scale, holding: world!.onFloor(point(was)), under: point(at))
                }
            }
            if let pinch, grips.count >= 2 {
                let (a, b) = (grips[0].at, grips[1].at)
                let by = Float(hypot(a.x - b.x, a.y - b.y) / pinch.apart)
                world!.look(
                    scale: pinch.scale * by, holding: pinch.held,
                    under: point(CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2)))
            }
            wake()
        }

        override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches, isCancelled: false) }
        override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches, isCancelled: true) }

        private func end(_ touches: Set<UITouch>, isCancelled: Bool) {
            guard world != nil else { return }
            for touch in touches {
                guard let index = grips.firstIndex(where: { $0.touch === touch }) else { continue }
                let grip = grips.remove(at: index)
                if grip.crystal != nil {
                    world!.letGo(speed: isCancelled || !grip.hasMoved ? .zero : speed(of: grip, at: touch.timestamp))
                } else if pinch == nil, !grip.hasMoved, !isCancelled, touch.timestamp - grip.since < 0.4 {
                    // Pressed, a puzzle has the crystal come to it, and so has the table.
                    let on = world!.onFloor(point(grip.at))
                    if world!.isTable(on) {
                        world!.sitDown()
                    } else if let slab = world!.plan.slab(at: on) {
                        world!.send(to: slab)
                    }
                }
            }
            if grips.isEmpty {
                if hadThree, !isCancelled { onThree() }
                (pinch, hadThree) = (nil, false)
            }
            wake()
        }
        /// Points a second over the last moment, and none for a finger that had stopped.
        private func speed(of grip: Grip, at now: TimeInterval) -> SIMD2<Float> {
            guard let first = grip.trail.first, let last = grip.trail.last, now - last.when < 0.05,
                last.when - first.when > 0.008
            else { return .zero }
            return (point(last.at) - point(first.at)) / Float(last.when - first.when)
        }
    }
#endif
