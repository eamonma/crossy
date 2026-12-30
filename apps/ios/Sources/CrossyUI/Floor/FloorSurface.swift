// The floor on the screen: its fingers, its frames and what is felt. A frame is drawn only while something
// moves. What moves, and how, is FloorWorld's.

#if os(iOS)
    import CrossyCopy
    import CrossyFloor
    import Metal
    import QuartzCore
    import SwiftUI
    import UIKit
    import simd

    final class FloorSurface: UIView {
        override class var layerClass: AnyClass { CAMetalLayer.self }
        private var metal: CAMetalLayer { layer as! CAMetalLayer }

        private var renderer: FloorRenderer?
        /// What the first frame waits for, and what to do when it does not come.
        private var start = FloorStart()
        private var begins: Task<Void, Never>?
        private var warden: Task<Void, Never>?
        private var stepsSeen = 0
        private(set) var world: FloorWorld?
        private var laid: FloorLaid?
        private var look: FloorLook?
        private var chairs: [FloorChair] = []
        private let hand = FloorHand()
        private let speaker = FloorSpeaker()
        /// What is being looked at, for whatever says it.
        let sight = FloorSight()
        /// Into a puzzle's room, by the puzzle's place in the plan.
        var onOpen: (Int) -> Void = { _ in }
        /// What the back of a puzzle is made from, by day or by night.
        var backOf: (_ index: Int, _ isDark: Bool) -> FloorBackKey? = { _, _ in nil }
        /// The puzzle whose back was last asked for.
        private var backed: Int?
        private lazy var baker = FloorBaker<FloorBack>(
            bake: { [device = renderer?.device] key in device.flatMap { FloorBack(key.bake(), on: $0) } },
            out: { [weak self] in self?.keep($0, $1) })
        private var link: CADisplayLink?
        private var last: CFTimeInterval?
        /// The tip of the phone the last frame was drawn for.
        private var tipped = SIMD2<Float>(0, 0)
        private var watch: Task<Void, Never>?
        let times = FloorTimes()
        /// Points drawn for each of the screen's. Where a frame takes too long there are fewer, and never fewer
        /// frames.
        private var density: CGFloat = 3
        /// Air hockey at this crew's table. Nil, and there is none.
        var hockey: FloorHockeyWay?
        /// The table in front of the reader has been told of it, and whoever came for the rink has had it.
        private var isRinkSet = false
        private var hasAsked = false
        /// The puzzle somebody came for, by its place, and whether they have had it.
        var wanted: Int? { didSet { takeUpWanted() } }
        private var hasHadWanted = false
        /// It was up when the crew's puzzles changed under it, and comes up again over the new ones.
        private var isRinkOwed = false
        /// Called when a debug build's read-out is asked for: three fingers, tapped.
        var onThree: () -> Void = {}

        override init(frame: CGRect) {
            super.init(frame: frame)
            isMultipleTouchEnabled = true
            isOpaque = true
            metal.pixelFormat = FloorRenderer.format
            metal.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
            metal.framebufferOnly = true
            metal.isOpaque = true
            sight.hasSound = speaker.sounds.isOn
            // A call, or the phone is locked: a match waits for a hand.
            NotificationCenter.default.addObserver(
                self, selector: #selector(stopHockey), name: UIApplication.willResignActiveNotification, object: nil)
            begin()
        }

        /// Makes what the floor is drawn with, at first and again from nothing.
        private func begin() {
            begins?.cancel()
            let began = Date()
            renderer = MTLCreateSystemDefaultDevice().flatMap { FloorRenderer(device: $0) }
            metal.device = renderer?.device
            guard let renderer else {
                times.note("no renderer")
                start.failed()
                return
            }
            times.note(String(format: "renderer %.2f s", Date().timeIntervalSince(began)))
            stepsSeen = 0
            begins = Task { [weak self] in
                do { try await renderer.warm() } catch {
                    self?.start.failed()
                    return
                }
                guard let self, self.renderer === renderer else { return }
                self.start.set(.shaders, true)
                self.wake()
                // The finish comes after: the light the crystal gathers, and its shoulder drawn finer.
                await renderer.kit.finished()
                self.setHockey()
                self.wake()
            }
        }
        /// Everything from nothing: what may have gone wrong is not known.
        private func beginAgain() {
            if let device = renderer?.device { FloorKit.forget(device) }
            times.note("again, from nothing")
            begin()
            if let look { renderer?.dress(look) }
            if let laid {
                renderer?.lay(laid.puzzles, chairs: chairs)
                fetchAnimals(laid)
            }
            backed = nil
            if window == nil { seats.allObjects.first { $0.window != nil }?.take() }
            if window != nil { makeLink() }
            fit()
        }

        /// The page the floor is on has come up, or goes. The page says so, and not this view: one that never got
        /// on to the screen could not.
        func show(_ isUp: Bool) {
            start.show(isUp)
            isShown = isUp
            watchOver()
        }
        private var isShown = false
        /// The places on the screen this view may stand in (FloorSeat).
        let seats = NSHashTable<FloorSeat>.weakObjects()

        /// Looks now and then whether a frame has come, for as long as there is a floor to be seen.
        private func watchOver() {
            warden?.cancel()
            warden = nil
            guard isShown, !start.hasGivenUp else { return }
            warden = Task { [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(for: .milliseconds(250))
                    guard let self, !Task.isCancelled else { return }
                    self.check()
                }
            }
        }
        private func check() {
            // The app behind another draws nothing, and is not late for that.
            guard UIApplication.shared.applicationState == .active else { return }
            let now = CACurrentMediaTime()
            let steps = renderer?.kit.steps.steps ?? []
            if steps.count > stepsSeen {
                stepsSeen = steps.count
                start.stepped(at: now)
            }
            let done = times.takeDone()
            if done.seen > 0 { start.drew(at: now) }
            for _ in 0..<done.broken { start.broke() }
            let action = start.check(at: now)
            #if DEBUG
                sight.set(\.steps, told(steps))
            #endif
            switch action {
            case .again: beginAgain()
            case .giveUp:
                times.note("given up")
                link?.isPaused = true
                hand.quiet()
                sight.hasGivenUp = true
                warden?.cancel()
            case nil: break
            }
            sight.set(\.waited, start.waited(at: now))
        }
        #if DEBUG
            /// Each step to the first frame, for a debug build to show.
            private func told(_ steps: [FloorSteps.Step]) -> [String] {
                FloorStepsReadout.lines(
                    notes: times.notes, steps: steps, missing: FloorStart.Need.allCases.filter { !start.has($0) },
                    link: link.map { !$0.isPaused },
                    seats: (seats.allObjects.count, seats.allObjects.count { $0.window != nil }), size: bounds.size, drawnAt: drawnAt, counts: times.counts)
            }
        #endif

        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("never made from a file") }

        // MARK: - What it shows

        /// How a month shows under a slow hand. A debug build changes it.
        var rings = FloorRings.Numbers.own {
            didSet {
                guard rings != oldValue else { return }
                world?.setMonths(by: rings)
                wake()
            }
        }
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
            start.set(.look, true)
            world?.isDark = look.isDark
            world?.tones = laid?.puzzles.map { $0?.tone(look.people) } ?? []
            backed = nil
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
                world.setSound(speaker.sounds.isOn)
                world.setMonths(by: rings)
                world.setMonthsNew(!UserDefaults.standard.bool(forKey: Self.monthSeenKey))
                // Another puzzle may lie where that one did.
                if self.world != nil { sight.looking = nil }
                keepHockey()
                if let rink = self.world?.hockey, !rink.isLeaving { isRinkOwed = true }
                self.world = world
                isRinkSet = false
                grips.removeAll()
                rinkGrips.removeAll()
                backed = nil
                fit()
                let isNew = !isCalm && wanted == nil && !UserDefaults.standard.bool(forKey: Self.hintedKey)
                self.world!.arrive(hints: isNew)
                if isNew { UserDefaults.standard.set(true, forKey: Self.hintedKey) }
                start.set(.puzzles, true)
            }
            world!.paint(laid.puzzles.map { $0 != nil })
            world!.setMonths(laid.months)
            world!.chairs = chairs.map(\.turn)
            world!.stand(laid.standing(shown: world!.shown))
            world!.canOpen = laid.puzzles.map { $0?.opens ?? false }
            setHockey()
            takeUpWanted()
            wake()
            fetchAnimals(laid)
        }
        private func fetchAnimals(_ laid: FloorLaid) {
            guard let renderer else { return }
            let kinds = laid.standing().map(\.kind).filter { !renderer.has($0) }
            Task { [weak self] in
                for kind in kinds {
                    guard let picture = await Self.picture(kind) else { continue }
                    renderer.add(kind, picture: picture)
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
            start.set(.size, bounds.width > 0 && bounds.height > 0)
            guard start.has(.size) else { return }
            let scale = min(density, traitCollection.displayScale)
            metal.contentsScale = scale
            metal.drawableSize = CGSize(width: (bounds.width * scale).rounded(), height: (bounds.height * scale).rounded())
            // The score is over the rink, where the page's own bar was.
            world?.hockeyRoom = (Float(safeTop) + 46, max(6, Float(window?.safeAreaInsets.bottom ?? 0)))
            world?.frame = FloorFrame(
                size: SIMD2(Float(bounds.width), Float(bounds.height)), top: Float(insets.top), left: Float(insets.left),
                bottom: Float(insets.bottom), right: Float(insets.right))
            wake()
        }

        /// How much of the screen's top is not a page's to use, whatever bar that page has.
        var safeTop: CGFloat { window?.safeAreaInsets.top ?? 0 }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            start.set(.window, window != nil)
            if let window {
                density = window.screen.scale
                makeLink()
                fit()
                comeBack()
            } else {
                link?.invalidate()
                link = nil
                hockey?.keeps.isPlaying = false
                hand.quiet()
                speaker.close()
                letEverythingGo()
            }
            follow()
        }
        private func makeLink() {
            link?.invalidate()
            let link = CADisplayLink(target: self, selector: #selector(frame(_:)))
            link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
            link.isPaused = true
            link.add(to: .main, forMode: .common)
            (self.link, last) = (link, nil)
        }

        // MARK: - Frames

        /// There is something new to draw.
        func wake() {
            start.wake()
            guard let link, start.runs, link.isPaused else { return }
            last = nil
            link.isPaused = false
        }

        @objc private func frame(_ link: CADisplayLink) {
            guard let renderer, world != nil, start.runs else {
                link.isPaused = true
                return
            }
            let due = link.targetTimestamp - link.timestamp
            let apart = last.map { link.targetTimestamp - $0 }
            last = link.targetTimestamp
            let began = CACurrentMediaTime()
            SlopTilt.shared.step(apart ?? due)
            tipped = SlopTilt.shared.value
            world!.tip = tipped
            world!.doors.elapse(to: CACurrentMediaTime())
            let moves = world!.step(Float(min(0.05, max(0.001, apart ?? due))))
            openRink()
            feel()
            tell()
            let stepped = CACurrentMediaTime() - began
            times.asked()
            guard let drawable = metal.nextDrawable() else { return times.note("no drawable") }
            let times = times
            #if !targetEnvironment(simulator)
                drawable.addPresentedHandler { times.presented(at: $0.presentedTime) }
            #endif
            let isSent = renderer.draw(world!, to: drawable.texture) { work in
                work.addCompletedHandler { work in
                    #if targetEnvironment(simulator)
                        // It does not say when a frame is on its screen. A whole one is as good as there.
                        if work.status == .completed { times.presented(at: CACurrentMediaTime()) }
                    #endif
                    times.done(error: work.error, isWhole: work.status == .completed, seconds: work.gpuEndTime - work.gpuStartTime)
                }
                work.present(drawable)
            }
            if !isSent { times.note("nothing to draw with") }
            times.frame(apart: apart, due: due, step: stepped)
            keepUp(due)
            if !moves {
                start.rests()
                link.isPaused = true
                hand.quiet()
                wakeLater()
            }
        }

        private func feel() {
            guard let now = world else { return }
            let told = world!.takeTold()
            let time = CACurrentMediaTime()
            for (index, one) in told.enumerated() {
                if one == .night, !ticks.takes(at: time) { continue }
                // Wall after wall is felt as a run and not as a buzz.
                if case .rink = one, !ticks.takes(at: time) { continue }
                // A few in a frame are all a hand can tell apart.
                if index < 3 { hand.feel(one) }
                speaker.hear(one, note: note(for: one, now), at: time)
            }
            if told.contains(.still), let laid { world!.stand(laid.standing(shown: now.shown)) }
            // In play the glass is in nobody's hand.
            let isMoving = simd_length(now.crystal.speed) > 0 && now.hockey == nil
            let speed = now.crystal.isOnTable || now.crystal.high > 0.08 ? 0 : simd_length(now.crystal.speed) * now.camera.scale
            hand.drag(speed: isMoving ? speed : 0, isOnGlaze: now.plan.slab(at: now.crystal.at) != nil)
        }

        private var ticks = FloorTicks()
        /// Whoever has this phone has been here, and the table's rim hints that it turns only the first time.
        private static let hintedKey = "crews.floor.hinted"
        /// And has seen a month: until then it shows to a hand that is a little quicker, and stays longer.
        static let monthSeenKey = "crews.floor.monthSeen"

        /// Each puzzle sounds a note of its own, and so does each animal.
        private func note(for told: FloorTold, _ now: FloorWorld) -> Int {
            switch told {
            case .night: now.shown
            case .plays: now.playing?.begun ?? 0
            case .climbs, .bump, .foot: now.rider ?? now.herd.count
            default: now.held?.slab ?? now.plan.slab(at: now.crystal.at) ?? 0
            }
        }

        /// What there is to be said now.
        private func tell() {
            guard let now = world else { return }
            if tellHockey(now) {
                sight.set(\.month, nil)
                return
            }
            if let opened = world!.takeOpened() { onOpen(opened) }
            let held = now.held.flatMap { $0.isReleased ? nil : $0 }
            sight.set(\.held, held?.slab)
            if let index = now.held?.slab ?? now.takes { bake(index) } else { backed = nil }
            if sight.month != nil, now.rings.month == nil, !now.rings.isNew { UserDefaults.standard.set(true, forKey: Self.monthSeenKey) }
            sight.set(\.month, now.rings.month)
            sight.set(\.isPlaying, now.playing != nil && now.playing?.isStopped == false)
            sight.set(\.isNear, now.isNear)
            // A press says what going on would do, and says it a moment longer than it lasts.
            if (held?.effort ?? 0) > 0.05 {
                pressedAt = CACurrentMediaTime()
                later(1) { $0.tell() }
            }
            sight.set(\.isPressed, held != nil && CACurrentMediaTime() - pressedAt < 0.9)
            if let held {
                look(.puzzle(held.slab))
                let count = laid?.puzzles[held.slab]?.order.count ?? 0
                let placed = held.along < 1 ? Int((held.along * Float(count)).rounded()) : nil
                if let placed, placed != sight.placed, let puzzle = laid?.puzzles[held.slab], held.isBeingPlayed {
                    let last = puzzle.order[max(0, min(count, placed) - 1)]
                    speaker.square(of: Int(puzzle.squares[last]), at: CACurrentMediaTime())
                }
                sight.set(\.placed, placed)
            } else {
                sight.set(\.placed, nil)
                if case .table = sight.looking {
                    look(.table(now.shown))
                    sight.set(\.isTableFresh, now.isRaised && now.shown == now.plan.slabs.count && abs(now.turning.turn) < 0.03)
                    // The table is down again and in today: the crystal's puzzle, or the last of all.
                    if !now.isRaised, !now.turning.isAway, now.playing == nil { lookDown(now) }
                } else {
                    lookDown(now)
                }
            }
        }
        private var pressedAt = -9.0
        /// Once, so long after the last time this was asked for. Nothing is drawn meanwhile.
        private func later(_ seconds: Double, _ run: @escaping (FloorSurface) -> Void) {
            soon?.cancel()
            soon = Task { [weak self] in
                try? await Task.sleep(for: .seconds(seconds))
                if let self, !Task.isCancelled { run(self) }
            }
        }
        private var soon: Task<Void, Never>?
        /// Whatever is under the crystal, and the last puzzle solved while it is in its place.
        private func lookDown(_ now: FloorWorld) {
            if case .animal = sight.looking { return }
            if now.crystal.isOnTable {
                if now.shown > 0 { look(.puzzle(now.shown - 1)) }
            } else if let slab = now.slab(at: now.crystal.at), now.takes == nil {
                look(.puzzle(slab))
            }
        }
        private func look(_ at: FloorSight.Looking?) {
            guard sight.looking != at else { return }
            sight.looking = at
            sight.set(\.hasRung, false)
        }
        /// Its back is baked from the moment it is to leave the floor, and is there by the time a hand has turned it.
        /// Where it is not, the back is the clay it is made of and what is on it comes up.
        private func bake(_ index: Int) {
            guard backed != index, let look, let renderer else { return }
            backed = index
            let key = backOf(index, look.isDark)
            renderer.back = key
            let isThere = key.map(renderer.backs.has) ?? false
            world?.backReady = isThere ? index : nil
            if let key, !isThere { baker.want(key) }
        }
        private func keep(_ key: FloorBackKey, _ back: FloorBack) {
            renderer?.backs.keep(key, back)
            guard let backed, renderer?.back == key else { return }
            world?.backReady = backed
            wake()
        }

        // MARK: - For whoever does not touch it

        func takeUp(_ index: Int) {
            guard laid?.puzzles.indices.contains(index) == true, laid?.puzzles[index] != nil else { return }
            world?.takeUp(index)
            look(.puzzle(index))
            wake()
        }
        /// What they came for is taken up, once: whatever they do with it after that is theirs.
        private func takeUpWanted() {
            guard let wanted, !hasHadWanted, world != nil, let puzzles = laid?.puzzles, puzzles.indices.contains(wanted),
                puzzles[wanted] != nil
            else { return }
            hasHadWanted = true
            takeUp(wanted)
        }
        func putBack() {
            world?.putBack()
            wake()
        }
        /// From a puzzle's room, and the puzzle is still in the hand.
        func comeBack() {
            world?.comeBack()
            wake()
        }
        func turnOver() {
            world?.turnOver()
            wake()
        }
        func goThrough() {
            world?.goThrough()
            wake()
        }
        /// So many squares of the puzzle in the hand. Nil lets the rest come.
        func play(to placed: Int?) {
            guard let held = world?.held, let count = laid?.puzzles[held.slab]?.order.count, count > 0 else { return }
            world?.play(to: placed.map { Float($0) / Float(count) })
            wake()
        }
        /// Back to when so many were solved. Nil lets it come forward to today.
        func turn(to shown: Int?) {
            if let shown { world?.turnBack(to: shown) } else { world?.turnForward() }
            if let shown { look(.table(shown)) }
            wake()
        }
        /// Only the puzzles of this month in the light, or all of them.
        func show(month: Int?) {
            world?.showMonth(month)
            wake()
        }
        func playAll() {
            world?.showAll()
            world?.sitDown()
            wake()
        }
        func showAll() {
            world?.showAll()
            wake()
        }
        func setSound(_ on: Bool) {
            world?.setSound(on)
            speaker.set(on, at: CACurrentMediaTime())
            sight.hasSound = on
            sight.hasRung = true
            later(1.6) { $0.sight.set(\.hasRung, false) }
            wake()
        }
        private func letEverythingGo() {
            keepHockey()
            grips.removeAll()
            rinkGrips.removeAll()
            world?.holdHockey(false)
            pinch = nil
            world?.letGo(speed: .zero)
            world?.letGoPinch()
            world?.pressBell(false)
            world?.turnForward()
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
                    // The light over a rink is the same however the phone is held.
                    guard link.isPaused, self.world?.hockey?.isUp != true else { continue }
                    SlopTilt.shared.step(0.1)
                    if simd_distance(SlopTilt.shared.value, self.tipped) > 0.06 { self.wake() }
                }
            }
        }

        // MARK: - Fingers

        private struct Grip {
            /// What it has hold of. `spent` is for one that has done what it came for.
            enum On { case crystal, rim, mallet, bell, floor, hand, off, falling, spent }
            let touch: UITouch
            let from: CGPoint
            let since: TimeInterval
            var at: CGPoint
            var on: On
            var hasMoved = false
            /// How far off the crystal's middle it has that.
            var off = SIMD2<Float>(0, 0)
            /// Where it has been a moment ago, for how fast it goes when it lets go.
            var trail: [(at: CGPoint, when: TimeInterval)]
        }
        private var grips: [Grip] = []
        private var pinch: (apart: CGFloat, scale: Float, held: SIMD2<Float>, isHand: Bool)?
        private var hadThree = false
        /// What was being looked at when the finger came down.
        private var lookedAt: FloorSight.Looking?
        /// The table was up already when the crystal on it was pressed.
        private var wasRaised = false

        /// How far a finger goes before it is a drag and not a press.
        private static let slop: CGFloat = 6

        private func point(_ p: CGPoint) -> SIMD2<Float> { SIMD2(Float(p.x), Float(p.y)) }
        private func placed(_ p: CGPoint) -> SIMD2<Float> { world!.onFloor(point(p)) }

        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard world != nil else { return }
            hand.wake()
            speaker.wake()
            world!.doors.elapse(to: CACurrentMediaTime())
            if world!.hockey != nil { return rinkBegan(touches) }
            for touch in touches {
                let at = touch.location(in: self)
                // Another finger beside one that has the crystal does nothing.
                if grips.contains(where: { $0.on == .crystal && $0.hasMoved }) { continue }
                var grip = Grip(
                    touch: touch, from: at, since: touch.timestamp, at: at, on: .spent, trail: [(at, touch.timestamp)])
                if grips.isEmpty { comes(&grip) } else { world!.touch() }
                grips.append(grip)
            }
            if grips.count == 3 { hadThree = true }
            if grips.count == 2 { startPinch() }
            wake()
        }

        /// The first finger down.
        private func comes(_ grip: inout Grip) {
            let at = point(grip.at)
            // The bell is beside all of this, and stops none of it.
            if world!.takesBell(at: at) {
                grip.on = .bell
                world!.pressBell(true)
                return
            }
            // A mallet is there to be taken, whatever plays. The glass is taken first where it stands on that.
            if world!.takesMallet(at: at), world!.fence != nil || !world!.takesCrystal(at: at) {
                grip.on = .mallet
                world!.pressMallet(true)
                hand.feel(.gives)
                takeSoon(grip.touch)
                return
            }
            lookedAt = sight.looking
            if case .animal = sight.looking { sight.looking = nil }
            // What plays stops for a hand, which has then done what it came for.
            let stops = world!.playing != nil && world!.playing?.isStopped == false
            if let held = world!.held {
                world!.touch()
                if held.isReleased {
                    grip.on = world!.isFalling(at: at) ? .falling : .spent
                } else {
                    grip.on = held.through > 0 ? .spent : world!.pressHand(at: at) ? .hand : .off
                }
                return
            }
            if stops, !world!.takesCrystal(at: at) {
                world!.touch()
                grip.hasMoved = true
                return
            }
            if world!.takesCrystal(at: at) {
                grip.on = .crystal
                let isHome = world!.crystal.isOnTable
                grip.off = world!.crystal.at - placed(grip.at)
                world!.press(at: world!.crystal.at)
                if isHome, !stops {
                    // Pressed in its place, the table under it answers at once.
                    wasRaised = world!.isRaised
                    world!.raiseTable(true)
                    look(.table(world!.shown))
                }
            } else if world!.isRim(at: at) {
                grip.on = .rim
                world!.takeTable(at: at)
                look(.table(world!.shown))
            } else {
                grip.on = .floor
                world!.touch()
                world!.raiseTable(false)
            }
            if stops { grip.hasMoved = true }
        }

        private func startPinch() {
            let isHand = world!.held != nil
            for index in grips.indices {
                switch grips[index].on {
                case .crystal: world!.letGo(speed: .zero)
                case .rim: world!.turnForward()
                case .bell: world!.pressBell(false)
                case .mallet: world!.pressMallet(false)
                case .hand: world!.letGoHand(speed: .zero, wasTap: false)
                default: break
                }
                grips[index].on = .spent
            }
            world!.raiseTable(false)
            let (a, b) = (grips[0].at, grips[1].at)
            let middle = CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2)
            pinch = (max(20, hypot(a.x - b.x, a.y - b.y)), world!.camera.scale, placed(middle), isHand)
        }

        override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
            guard world != nil else { return }
            world!.doors.elapse(to: CACurrentMediaTime())
            if world!.hockey != nil { return rinkMoved(touches) }
            for touch in touches {
                guard let index = grips.firstIndex(where: { $0.touch === touch }) else { continue }
                let (was, at) = (grips[index].at, touch.location(in: self))
                grips[index].at = at
                for one in event?.coalescedTouches(for: touch) ?? [touch] {
                    grips[index].trail.append((one.preciseLocation(in: self), one.timestamp))
                }
                grips[index].trail.removeAll { touch.timestamp - $0.when > 0.06 }
                let from = grips[index].from
                if hypot(at.x - from.x, at.y - from.y) > Self.slop { grips[index].hasMoved = true }
                if pinch == nil, grips[index].on == .rim {
                    // It turns from the first point on: what a finger has to go to be a drag would be a jerk.
                    world!.turnTable(to: point(touch.preciseLocation(in: self)))
                    continue
                }
                if grips[index].on == .bell { world!.pressBell(world!.takesBell(at: point(at))) }
                guard pinch == nil, grips[index].hasMoved else { continue }
                switch grips[index].on {
                case .crystal: world!.drag(to: placed(at) + grips[index].off)
                case .hand: world!.turnHand(by: point(at) - point(from))
                case .mallet:
                    takeMallet(finger: point(at), by: touch)
                    return wake()
                case .floor where world!.isNear && grips.count == 1:
                    world!.look(scale: world!.camera.scale, holding: placed(was), under: point(at))
                default: break
                }
            }
            if let pinch, grips.count >= 2 {
                let (a, b) = (grips[0].at, grips[1].at)
                let by = Float(hypot(a.x - b.x, a.y - b.y) / pinch.apart)
                if pinch.isHand {
                    world!.pinchHand(by: by)
                } else {
                    world!.look(
                        scale: pinch.scale * by, holding: pinch.held,
                        under: point(CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2)))
                }
            }
            wake()
        }

        override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches, isCancelled: false) }
        override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches, isCancelled: true) }

        private func end(_ touches: Set<UITouch>, isCancelled: Bool) {
            guard world != nil else { return }
            world!.doors.elapse(to: CACurrentMediaTime())
            if world!.hockey != nil { return rinkEnded(touches) }
            for touch in touches {
                guard let index = grips.firstIndex(where: { $0.touch === touch }) else { continue }
                let grip = grips.remove(at: index)
                if pinch != nil { continue }
                let isTap = !grip.hasMoved && !isCancelled && touch.timestamp - grip.since < 0.4
                goes(
                    grip, isTap: isTap, isCancelled: isCancelled,
                    speed: isCancelled || !grip.hasMoved ? .zero : speed(of: grip, at: touch.timestamp))
            }
            if pinch != nil { world!.letGoPinch() }
            if grips.isEmpty {
                if hadThree, !isCancelled { onThree() }
                (pinch, hadThree) = (nil, false)
            }
            wake()
        }

        private func goes(_ grip: Grip, isTap: Bool, isCancelled: Bool, speed: SIMD2<Float>) {
            switch grip.on {
            case .crystal:
                let isHome = world!.crystal.isOnTable
                world!.letGo(speed: speed)
                if world!.hockey != nil { return }
                if isHome {
                    // It never left: the table under it is up, or was and goes down again.
                    if wasRaised { world!.raiseTable(false) }
                } else if isTap, let slab = world!.plan.closest(to: world!.crystal.at) {
                    takeUp(slab)
                }
            case .rim:
                world!.letGoTable(at: point(grip.at), speed: grip.hasMoved ? speed : .zero)
                if isTap { world!.raiseTable(!world!.isRaised) }
            case .mallet:
                world!.pressMallet(false)
                if !isCancelled { takeMallet(finger: nil) }
            case .bell:
                // It rings when it comes up, however long it was down, unless the finger has left it.
                guard world!.takesBell(at: point(grip.at)), !isCancelled else { return world!.pressBell(false) }
                world!.pressBell(false)
                setSound(!speaker.sounds.isOn)
            case .hand: world!.letGoHand(speed: speed, wasTap: isTap)
            case .off: if isTap { world!.putBack() }
            // Caught on its way down, or just as it was down.
            case .falling: if isTap, let slab = world!.plan.closest(to: world!.crystal.at) { takeUp(slab) }
            case .floor: if isTap { presses(point(grip.at)) }
            case .spent: break
            }
        }

        // MARK: - Air hockey

        private struct RinkGrip {
            enum On { case mallet, glass, spent }
            let touch: UITouch
            var on: On
        }
        private var rinkGrips: [RinkGrip] = []
        private var wakes: Task<Void, Never>?
        /// Over the far mallet while somebody else may be chosen for it.
        private var chooser: UIButton?

        /// Whether there is any, for whoever this is on this phone. There is none before the ice can be drawn.
        private func setHockey() {
            guard world != nil, let hockey, renderer?.kit.hasIce == true else { return }
            guard !isRinkSet else { return }
            isRinkSet = true
            world!.doors.seed = UInt32.random(in: 1...UInt32.max)
            world!.open(hockey: hockey.keeps.isOn, isOut: hockey.keeps.hasFound)
            if hockey.keeps.isOn, isRinkOwed || (hockey.isAsked && !hasAsked) {
                (hasAsked, isRinkOwed) = (true, false)
                rinkWaits = CACurrentMediaTime() + 2
                later(2.1) { $0.wake() }
            }
            wake()
        }
        /// The rink comes up without a mallet being taken, for whoever came for that: once the animals stand, one of
        /// which is to play, and before that when they take too long.
        private func openRink() {
            guard let until = rinkWaits, let world else { return }
            guard CACurrentMediaTime() > until || world.isHerdUp else { return }
            rinkWaits = nil
            if world.hockey == nil { takeMallet(finger: nil) }
        }
        private var rinkWaits: Double?
        @objc private func stopHockey() {
            rinkGrips.removeAll()
            world?.holdHockey(false)
            world?.stopHockey()
            keepHockey()
        }
        /// The app may be closed from here on without another word.
        private func keepHockey() {
            guard let hockey, let stopped = world?.stoppedHockey else { return }
            hockey.keeps.keep(stopped, in: hockey.crewId)
        }
        func leaveHockey() {
            rinkGrips.removeAll()
            world?.leaveHockey()
            if let hockey { hockey.keeps.keep(nil, in: hockey.crewId) }
            wake()
        }
        /// It is taken. A finger that is still down has it from here on.
        private func takeMallet(finger: SIMD2<Float>?, by touch: UITouch? = nil) {
            grips.removeAll()
            pinch = nil
            world!.takeMallet(finger: finger, again: hockey.flatMap { $0.keeps.stopped(in: $0.crewId) })
            rinkGrips = touch.map { [RinkGrip(touch: $0, on: .mallet)] } ?? []
            world!.holdHockey(touch != nil)
            wake()
        }
        /// Kept down on a mallet, a finger has taken it too.
        private func takeSoon(_ touch: UITouch) {
            Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(320))
                guard let self, let grip = self.grips.first(where: { $0.touch === touch }), grip.on == .mallet else { return }
                self.takeMallet(finger: self.point(grip.at), by: touch)
            }
        }
        /// Something stands that is to go down by itself. Nothing is drawn until then.
        private func wakeLater() {
            wakes?.cancel()
            wakes = nil
            guard let at = world?.wakesAt else { return }
            wakes = Task { [weak self] in
                try? await Task.sleep(for: .seconds(max(0, at - CACurrentMediaTime()) + 0.01))
                if let self, !Task.isCancelled { self.wake() }
            }
        }
        /// What there is to be said of it. False when it is not on.
        private func tellHockey(_ now: FloorWorld) -> Bool {
            if now.doors.isOut, let hockey, !hockey.keeps.hasFound { hockey.keeps.find() }
            place(now.farMallet)
            guard let rink = now.hockey, !rink.isLeaving else {
                sight.set(\.hockey, nil)
                if hockey?.keeps.isPlaying == true { hockey?.keeps.isPlaying = false }
                return false
            }
            if sight.hockey == nil {
                sight.looking = nil
                hockey?.keeps.isPlaying = true
            }
            let hasWon = rink.match.winner.map { $0 == .near }
            if hasWon != nil, sight.hockey?.hasWon == nil, sight.hockey != nil, let hockey {
                hockey.keeps.ended(rink.match.score, against: rink.kind, in: hockey.crewId)
                hockey.keeps.keep(nil, in: hockey.crewId)
            }
            sight.set(\.hockey, .init(kind: rink.kind, score: rink.match.score, hasWon: hasWon))
            return true
        }

        private func makeChooser() -> UIButton {
            let button = UIButton(type: .custom)
            button.showsMenuAsPrimaryAction = true
            button.accessibilityLabel = Copy.crews.hockey.choose
            button.menu = UIMenu(children: [UIDeferredMenuElement.uncached { [weak self] in $0(self?.players() ?? []) }])
            addSubview(button)
            return button
        }
        private func place(_ mallet: (at: SIMD2<Float>, radius: Float)?) {
            guard let mallet, rinkGrips.isEmpty else {
                chooser?.isHidden = true
                return
            }
            let chooser = chooser ?? makeChooser()
            self.chooser = chooser
            let half = max(24, CGFloat(mallet.radius) + 4)
            let frame = CGRect(x: CGFloat(mallet.at.x) - half, y: CGFloat(mallet.at.y) - half, width: 2 * half, height: 2 * half)
            chooser.isHidden = false
            if chooser.frame != frame { chooser.frame = frame }
        }
        /// Everyone the crew has, by the way each plays.
        private func players() -> [UIMenuElement] {
            guard let world else { return [] }
            return FloorHockeyWords.players(world.hockeyPlayers).map { way in
                UIMenu(title: way.name, options: .displayInline, children: way.animals.map { animal in
                    UIAction(title: animal.name, state: animal.kind == world.hockey?.kind ? .on : .off) { [weak self] _ in
                        guard let self, self.world?.seatHockey(animal.kind) == true else { return }
                        // The match before it is over.
                        if let hockey = self.hockey { hockey.keeps.keep(nil, in: hockey.crewId) }
                        self.wake()
                    }
                })
            }
        }

        private func rinkBegan(_ touches: Set<UITouch>) {
            for touch in touches {
                let at = point(touch.preciseLocation(in: self))
                var grip = RinkGrip(touch: touch, on: .spent)
                if world!.takesGlass(at: at) {
                    grip.on = .glass
                } else if !rinkGrips.contains(where: { $0.on != .spent }) {
                    grip.on = .mallet
                }
                rinkGrips.append(grip)
                move(grip, to: at, isFirst: true)
            }
            world!.holdHockey(true)
            wake()
        }
        private func rinkMoved(_ touches: Set<UITouch>) {
            for touch in touches {
                let at = point(touch.preciseLocation(in: self))
                if let grip = rinkGrips.first(where: { $0.touch === touch }) {
                    move(grip, to: at, isFirst: false)
                } else if !rinkGrips.contains(where: { $0.on == .mallet }), world!.hockey?.isUp == true {
                    // It was down already when the wall came up.
                    let grip = RinkGrip(touch: touch, on: .mallet)
                    rinkGrips.append(grip)
                    move(grip, to: at, isFirst: true)
                    world!.holdHockey(true)
                }
            }
            wake()
        }
        private func move(_ grip: RinkGrip, to at: SIMD2<Float>, isFirst: Bool) {
            switch grip.on {
            case .mallet: world!.pointHockey(at, isFirst: isFirst)
            case .glass: if !isFirst { world!.dragGlass(to: at) }
            case .spent: break
            }
        }
        private func rinkEnded(_ touches: Set<UITouch>) {
            for touch in touches {
                guard let index = rinkGrips.firstIndex(where: { $0.touch === touch }) else { continue }
                guard rinkGrips.remove(at: index).on == .glass else { continue }
                world!.letGoGlass()
                if world!.hockey?.isLeaving == true { leaveHockey() }
            }
            if rinkGrips.isEmpty { world!.holdHockey(false) }
            wake()
        }

        /// Near to, an animal says what it stands for first, and a second press is for its puzzle.
        private func presses(_ p: SIMD2<Float>) {
            if world!.camera.scale > 46, let index = world!.animal(at: p) {
                let kind = world!.herd[index].kind
                if let home = laid?.standing(shown: world!.shown).first(where: { $0.kind == kind })?.slab,
                    lookedAt != .animal(home)
                {
                    world!.hop(index)
                    return look(.animal(home))
                }
            }
            if let slab = world!.slab(at: world!.onFloor(p)) { takeUp(slab) }
        }

        /// Points a second over the last moment, and none for a finger that had stopped.
        private func speed(of grip: Grip, at now: TimeInterval) -> SIMD2<Float> {
            guard let first = grip.trail.first, let last = grip.trail.last, now - last.when < 0.05,
                last.when - first.when > 0.008
            else { return .zero }
            return (point(last.at) - point(first.at)) / Float(last.when - first.when)
        }
    }

    /// A place on the screen for the floor. SwiftUI makes the view of a page anew whenever it likes, and may throw
    /// away one it has just made, so what it is given is this, and never the floor itself: the one that is on the
    /// screen has the floor, and one that goes hands it on.
    final class FloorSeat: UIView {
        let floor: FloorSurface

        init(_ floor: FloorSurface) {
            self.floor = floor
            super.init(frame: .zero)
            floor.seats.add(self)
        }
        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("never made from a file") }

        func take() {
            guard floor.superview !== self else { return }
            addSubview(floor)
            floor.frame = bounds
        }
        /// On the screen with the floor nowhere on it.
        func takeIfFree() { if window != nil, floor.window == nil { take() } }

        /// How much of the screen's top is not a page's to use, whatever bar that page has.
        var safeTop: CGFloat { window?.safeAreaInsets.top ?? 0 }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            if window != nil {
                take()
            } else if floor.superview === self {
                floor.seats.allObjects.first { $0 !== self && $0.window != nil }?.take()
            }
        }
        override func layoutSubviews() {
            super.layoutSubviews()
            takeIfFree()
            if floor.superview === self { floor.frame = bounds }
        }
    }
#endif
