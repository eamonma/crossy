// The floor as it moves: the crystal, the table that comes up to hold it, the slabs that rock as it goes over
// them, the animals, and the light. Stepped with the time passed in. What is felt on the way is told
// (`FloorTold`), and nothing here knows of a screen, a clock or a hand. Pure.

import Foundation
import simd

/// What the hand feels. `force` is 0 to 1.
public enum FloorTold: Equatable, Sendable {
    /// Over a joint, on to the next puzzle.
    case joint(Float)
    /// Against the floor's edge, or the table's foot.
    case edge(Float)
    /// Down on the table.
    case table(Float)
    /// An animal has got up on it.
    case climbs
    /// It has shoved an animal, or two animals have met.
    case bump(Float)
    /// A puzzle comes up into the crystal, turns over in it, and lands where it was.
    case lifts
    case turns
    case lands(Float)
    /// It gives under a press, or it does not.
    case gives
    case stuck
    /// The table has gone past a puzzle: one more is there, or one fewer.
    case night
    /// Another month has the light.
    case month
    /// It has been still for a moment since, and whoever stands elsewhere at this time may go there.
    case still
    /// The bell's button goes down, or comes up.
    case button(Bool)
    /// Another puzzle begins to play.
    case plays
    /// An animal comes down on its feet.
    case foot(Float)
    /// Air hockey: a mallet has hit the glass, the reader's or the other; the glass has met the wall, -1 the left one, 1
    /// the right one and 0 an end; it has come off a post; and it is in a goal.
    case puck(Float, isMine: Bool)
    case rink(Float, side: Int)
    case post(Float)
    case goal(isMine: Bool)
}

public struct FloorWorld: Sendable {
    public struct Standing: Equatable, Sendable {
        public let kind: String
        /// The slab it stands for, by its place in the plan, and where it stands on the floor.
        public let slab: Int
        public let spot: SIMD2<Float>
        public init(kind: String, slab: Int, spot: SIMD2<Float>) { (self.kind, self.slab, self.spot) = (kind, slab, spot) }
    }

    public struct Rocking: Sendable {
        /// How it was set by hand: never quite level, never quite square.
        public let level: SIMD2<Float>
        public let turn: Float
        /// How far it has tipped about the way across and the way up, and how far down it is.
        public internal(set) var tilt = SIMD2<Float>(0, 0)
        var tiltSpeed = SIMD2<Float>(0, 0)
        public internal(set) var sink: Float = 0
        var sinkSpeed: Float = 0
        var isMoving = false
    }

    public struct Table: Equatable, Sendable {
        public let radius: Float
        /// How far down it has gone, for its top to be level with the ice.
        public var sunk: Float = 0
        public var top: Float { radius * FloorShapes.tableTop }
    }

    public let plan: FloorPlan
    /// The colour each slab gives the light that goes through it. Nil for one with no colours yet.
    public var tones: [SIMD3<Float>?]
    public var frame = FloorFrame(size: SIMD2(1, 1)) {
        didSet {
            guard frame != oldValue else { return }
            // Before the view it is measured against changes.
            let wasWhole = !isNear
            whole = FloorCamera.whole(plan.edges, in: frame)
            if hockey != nil { fitHockey() } else if wasWhole { camera = whole }
            if doors.isOn { malletPlaces = Self.places(on: self) }
            if fence != nil {
                fence = nil
                mallets?.isReady = false
            }
        }
    }
    public var camera = FloorCamera(at: .zero, scale: 60)
    public internal(set) var whole = FloorCamera(at: .zero, scale: 60)
    /// Less motion was asked for.
    public var isCalm = false
    public var isDark = false
    /// How far the phone is tipped from how it is held, each way, about -1 to 1.
    public var tip = SIMD2<Float>(0, 0)

    public internal(set) var crystal = FloorCrystal()
    public internal(set) var rocking: [Rocking]
    /// How far each slab's colours have come up.
    public private(set) var painted: [Float]
    private var colours: [Bool]?
    public internal(set) var herd: [FloorAnimal] = []
    /// Which of the herd is on the crystal.
    public internal(set) var rider: Int?
    var told: [FloorTold] = []
    /// Which puzzles have a room this reader may go into.
    public var canOpen: [Bool] = []
    /// The puzzle up in the crystal, and the one it is on its way to.
    public internal(set) var held: FloorHeld?
    public internal(set) var takes: Int?
    /// The puzzle whose back has been made.
    public var backReady: Int?

    /// The table turned back in time, and how much of each slab is there now.
    public internal(set) var turning: FloorTurning
    public internal(set) var here: [Float]
    /// The same with nothing eased, and whether any of them is on its way.
    var laying: [Float]
    var isLaying = false
    /// Puzzles have gone or come since the animals were last placed, and how long the table has been still.
    var isStirred = false
    var stillFor: Float = 0
    var turnedTo: Float = 0
    /// How many puzzles there are, as the table has it.
    public var shown: Int { turning.laid }
    /// The whole floor plays.
    public internal(set) var playing: FloorPerformance?
    /// How much of the animals is there. They step off while the floor plays.
    public internal(set) var figures: Float = 1
    /// The bell under the floor.
    public internal(set) var bell = FloorBell()
    /// How far the table is up to be turned, and whether it is to be.
    var raised: Float = 0
    var raisedSpeed: Float = 0
    public internal(set) var isRaised = false

    /// The months, under a slow hand.
    public internal(set) var rings: FloorRings

    /// Air hockey, while it is on; how it is come by; and the points over and under its rink.
    public internal(set) var hockey: FloorHockey?
    public var doors = HockeyDoors()
    public var hockeyRoom: (top: Float, bottom: Float) = (0, 0)
    /// The two mallets by the table, once somebody has brought them, and the wall as it shows itself.
    public internal(set) var mallets: FloorMallets?
    public internal(set) var fence: HockeyFence?
    /// How far round the table each chair is, for the mallets to stand clear of them.
    public var chairs: [Float] = [] {
        didSet {
            guard chairs != oldValue, doors.isOn else { return }
            malletPlaces = Self.places(on: self)
        }
    }
    var malletPlaces: (near: SIMD2<Float>, far: SIMD2<Float>) = (.zero, .zero)

    /// How far the table has come up to hold the crystal.
    var welcome: Float = 1
    var welcomeSpeed: Float = 0
    /// The slab the crystal was last over.
    var under: Int?
    /// How strong its light is, and how far past its own that goes: 0 its own, 1 the whole floor.
    public private(set) var lamp: Float = 0
    private var lampSpeed: Float = 0
    public private(set) var reach: Float = 0
    private var reachSpeed: Float = 0
    /// It was set down by hand, so the whole floor is lit until a touch.
    private var isLighting = false
    /// Seconds left of the light going out over the floor when it is first seen.
    private var swell: Float = 1.5
    /// The rim is to rock once, when everything has come to rest.
    private var isToRock = false
    private var restedFor: Float = 0
    /// Seconds of rest before it does.
    private static let rests: Float = 0.35
    private var tone = Self.plain
    private var tipped = SIMD2<Float>(0, 0)
    private var glide: (from: FloorCamera, along: Float)?

    /// The light with no puzzle under it.
    static let plain = SIMD3<Float>(1, 0.93, 0.8)

    public init(plan: FloorPlan, tones: [SIMD3<Float>?]) {
        self.plan = plan
        self.tones = tones
        turning = FloorTurning(count: plan.slabs.count)
        rings = FloorRings(count: plan.slabs.count)
        here = [Float](repeating: 1, count: plan.slabs.count)
        laying = here
        rocking = plan.slabs.map { slab in
            Rocking(
                level: SIMD2(lot(slab.middle, 1), lot(slab.middle, 2)) * 0.016, turn: lot(slab.middle, 3) * 0.012)
        }
        painted = [Float](repeating: 1, count: plan.slabs.count)
        crystal.high = table.top
    }

    /// Which slabs have their colours. The first ones are there, and later ones come up.
    public mutating func paint(_ has: [Bool]) {
        if colours == nil { painted = has.map { $0 ? 1 : 0 } }
        colours = has
    }
    private mutating func stepColours(_ dt: Float) -> Bool {
        guard let colours, zip(colours, painted).contains(where: { $0 ? $1 < 1 : $1 > 0 }) else { return false }
        for index in painted.indices {
            let to: Float = colours[index] ? 1 : 0
            guard painted[index] != to else { continue }
            painted[index] = isCalm || abs(painted[index] - to) < 0.004 ? to : ease(painted[index], to: to, rate: 5, dt)
        }
        return true
    }

    public mutating func takeTold() -> [FloorTold] {
        defer { told.removeAll(keepingCapacity: true) }
        return told
    }

    // MARK: - How large things are

    private static let tableRadius: Float = 0.4
    /// The crystal's foot off the table, and in its seat, is never too small to take hold of.
    private var free: Float { max(0.66, 43 / camera.scale) }
    private var seat: Float { max(0.24, 27 / camera.scale) }
    /// The table at rest, and come up to hold the crystal, with its rim and chairs clear all round.
    private var tableSmall: Float { max(Self.tableRadius, 20 / camera.scale) }
    func tableLarge(_ scale: Float) -> Float { max(Self.tableRadius, 20 / scale, 0.24 / 0.6, 27 / scale / 0.6) }
    /// Up to be turned: large enough for a finger in the dimple of its rim, on any screen.
    func tableUp(_ scale: Float) -> Float {
        max(tableLarge(scale) * 1.05, clamp(min(frame.size.x, frame.size.y) * 0.25, 96, 140) / scale)
    }

    public var table: Table {
        if let hockey {
            var table = Table(radius: mix(hockey.kept.table, 0.4 * hockey.view.scale, hockey.viewed) / camera.scale)
            table.sunk = hockey.iced * (table.top - FloorHockey.ice - 0.006)
            return table
        }
        let own = mix(mix(tableSmall, tableLarge(camera.scale), max(0, welcome)), tableUp(camera.scale), max(0, raised))
        // It makes room for the picture they all make at the end.
        return Table(radius: own * max(0.001, 1 - (playing?.picture ?? 0) * 1.2))
    }
    /// The radius of the crystal's foot.
    public var crystalSize: Float {
        if let hockey {
            return mix(hockey.kept.crystal, FloorHockey.puck * hockey.view.scale, hockey.viewed) / camera.scale
        }
        let seat = mix(seat, tableUp(camera.scale) * 0.6, max(0, raised)) * max(0.001, 1 - (playing?.picture ?? 0) * 1.2)
        return mix(free, seat, clamp(crystal.seated, 0, 1.04))
    }
    /// An animal's picture, in places: never so small that it cannot be made out.
    public static func width(scale: Float) -> Float { max(0.86, 36 / scale) }
    public var width: Float { Self.width(scale: camera.scale) }

    public func onScreen(_ p: SIMD2<Float>, high: Float = 0) -> SIMD2<Float> {
        camera.see(SIMD3(p.x, -p.y, high), in: frame).at
    }
    public func onFloor(_ p: SIMD2<Float>) -> SIMD2<Float> { camera.floor(at: p, in: frame) }
    /// Whether a finger at this point of the screen has the crystal.
    public func takesCrystal(at p: SIMD2<Float>) -> Bool {
        let middle = camera.see(SIMD3(crystal.at.x, -crystal.at.y, crystal.high + crystalSize * 0.45), in: frame)
        return simd_distance(p, middle.at) < max(34, crystalSize * middle.scale * 1.12)
    }

    // MARK: - Under a hand

    /// Somebody has come, and the crystal's light goes out over the floor. To whoever is new the rim `hints` that it
    /// turns, once everything has come to rest. The crystal is still the first thing to touch.
    public mutating func arrive(hints: Bool = false) {
        guard !isCalm, crystal.isOnTable, !plan.slabs.isEmpty else { return }
        (swell, isToRock, restedFor) = (1.5, hints, 0)
    }
    /// The phone is never quite still, so its tip does not count, and nor does the last of the light going home.
    private var isAtRest: Bool {
        swell == 0 && reach < 0.3 && crystal.speed == .zero && crystal.goal == nil && held == nil && playing == nil && !isLaying
    }

    /// Any touch at all.
    public mutating func touch() {
        playing?.stop()
        isToRock = false
        turning.stopRocking()
        isLighting = false
        swell = 0
        glide = nil
        rings.handComes()
    }
    /// A finger takes the crystal where it stands.
    public mutating func press(at p: SIMD2<Float>) {
        touch()
        takes = nil
        crystal.goal = nil
        crystal.speed = .zero
        crystal.hold = crystal.at
        crystal.isAtEdge = false
        doors.handComes()
    }
    /// The finger would have it here.
    public mutating func drag(to p: SIMD2<Float>) {
        if crystal.isOnTable { raiseTable(false) }
        crystal.isOnTable = false
        crystal.isLanding = false
        crystal.hold = p
        rings.handMoves()
        doors.handGoes(to: p * camera.scale)
    }
    /// Let go, the finger going at so many points a second.
    public mutating func letGo(speed points: SIMD2<Float>) {
        guard crystal.hold != nil else { return }
        crystal.hold = nil
        if crystal.isOnTable {
            // Touched on its way down, it goes on down.
            if crystal.isLanding { crystal.goal = .zero }
            return
        }
        let fast = simd_length(points)
        flicked(speed: fast)
        if isAtTable, fast < 420 { return sitDown() }
        if isCalm {
            crystal.speed = .zero
            return
        }
        // Under a finger that had stopped it is still on its way, and goes on with what it had.
        if fast > simd_length(crystal.speed) * camera.scale { crystal.slide(speed: points, scale: camera.scale) }
        if simd_length(crystal.speed) * camera.scale > 900 { leaveRider(speed: crystal.speed * 0.5) }
    }
    /// To a puzzle, by itself.
    public mutating func send(to slab: Int) {
        touch()
        raiseTable(false)
        takes = nil
        crystal.isOnTable = false
        crystal.isLanding = false
        crystal.hold = nil
        crystal.goal = plan.slabs[slab].middle
    }
    /// Back in its place.
    public mutating func sitDown() {
        takes = nil
        putBack()
        raiseTable(false)
        crystal.hold = nil
        crystal.goal = .zero
        crystal.isOnTable = true
        crystal.isLanding = true
        isLighting = true
        if rider != nil { leaveRider(speed: .zero, goesHome: true) }
    }
    /// Whether a point of the floor is on the table.
    public func isTable(_ p: SIMD2<Float>) -> Bool { simd_length(p) < max(table.radius, 24 / camera.scale) }
    private var isAtTable: Bool { simd_length(crystal.at) < max(table.radius * 1.3, 30 / camera.scale) }

    // MARK: - The view

    public var isNear: Bool { camera.scale > whole.scale * 1.001 }
    /// Never while the table is turned: that would take the table from under the finger.
    public mutating func look(scale: Float, holding held: SIMD2<Float>, under p: SIMD2<Float>) {
        guard !turning.isAway || turning.isRocking else { return }
        glide = nil
        camera = camera.moved(scale: scale, holding: held, under: p, whole: whole, edges: plan.edges, in: frame)
    }
    public mutating func showAll() {
        guard isNear else { return }
        glide = (camera, 0)
    }
    private mutating func moveView(_ dt: Float) -> Bool {
        guard let now = glide else { return false }
        let along = isCalm ? 1 : min(1, now.along + dt / 0.5)
        let e = 1 - pow(1 - along, 3.2)
        camera = FloorCamera(
            at: now.from.at + (whole.at - now.from.at) * e, scale: now.from.scale * pow(whole.scale / now.from.scale, e))
        glide = along < 1 ? (now.from, along) : nil
        return true
    }

    // MARK: - Time

    /// One frame. False once nothing moves, and then there is nothing more to draw.
    @discardableResult
    public mutating func step(_ seconds: Float) -> Bool {
        doors.elapse(seconds)
        if hockey != nil {
            let fades = stepRings(seconds)
            return stepHockey(seconds) || fades
        }
        let n = max(1, Int((seconds * 120).rounded(.up)))
        let dt = seconds / Float(n)
        var isBusy = moveView(seconds)
        isBusy = stepColours(seconds) || isBusy
        for _ in 0..<n {
            let was = (crystal.at, crystal.speed)
            var moves = stepCrystal(dt)
            moves = stepTable(dt) || moves
            moves = stepHeld(dt) || moves
            moves = stepTurning(dt) || moves
            moves = stepBell(dt) || moves
            moves = stepMallets(dt) || moves
            moves = stepFence(dt) || moves
            moves = stepPlaying(dt) || moves
            meet(from: was.0, dt)
            moves = stepHerd(dt, shove: (crystal.speed - was.1) / dt) || moves
            moves = stepSlabs(dt) || moves
            moves = stepLight(dt) || moves
            moves = stepRings(dt) || moves
            isBusy = moves || isBusy
        }
        if isToRock {
            restedFor = isAtRest ? restedFor + seconds : 0
            if restedFor >= Self.rests {
                isToRock = false
                turning.rock()
            }
            return true
        }
        return isBusy
    }

    private mutating func stepCrystal(_ dt: Float) -> Bool {
        var isBusy = false
        let scale = camera.scale
        if let hold = crystal.hold {
            if !crystal.isOnTable {
                let aim = plan.nearest(to: hold)
                let follows = FloorCrystal.follows
                spring(&crystal.at, &crystal.speed, to: aim, hz: follows.hz, damp: isCalm ? 1 : follows.damp, dt)
                let left = simd_distance(crystal.at, aim)
                isBusy = left > 0.0006 || simd_length(crystal.speed) > 0.003
                if !isBusy { (crystal.at, crystal.speed) = (aim, .zero) }
                if simd_distance(aim, hold) < 0.02 {
                    crystal.isAtEdge = false
                } else if !crystal.isAtEdge, left < 0.06 {
                    crystal.isAtEdge = true
                    told.append(.edge(clamp(simd_length(crystal.speed) * scale / 900, 0.25, 0.8)))
                }
            }
        } else if let goal = crystal.goal {
            let hz: Float = crystal.isOnTable ? 2.6 : 1.7
            spring(&crystal.at, &crystal.speed, to: goal, hz: hz, damp: isCalm ? 1 : 0.95, dt)
            isBusy = true
            if simd_distance(crystal.at, goal) < 0.002, simd_length(crystal.speed) < 0.02 {
                (crystal.at, crystal.speed, crystal.goal) = (goal, .zero, nil)
            }
        } else if crystal.speed != .zero {
            isBusy = true
            crystal.glide(dt, scale: scale)
            turnBack()
            if simd_length(crystal.speed) * scale < FloorCrystal.settles {
                if isAtTable {
                    sitDown()
                } else if let slab = plan.closest(to: crystal.at), here[slab] > 0.5 {
                    // It stops square on whatever it is nearly on already.
                    crystal.goal = plan.slabs[slab].middle
                } else {
                    sitDown()
                }
            }
        }
        return stand(dt) || isBusy
    }

    /// The floor's edge turns it back, and so does the table's foot, unless it comes slowly enough to go up.
    private mutating func turnBack() {
        let scale = camera.scale
        var hit: SIMD2<Float>?
        if meetsWall {
            // Its rim meets the wall that comes up for it, and more of its speed comes back than from the floor's own edge.
            let (far, way) = edge.outside(crystal.at, by: crystalSize)
            let into = simd_dot(crystal.speed, way)
            if far > 0, into > 0 {
                crystal.at -= way * min(far, into * 0.02)
                crystal.speed -= way * into * 1.6
                return meetFence(at: crystal.at + way * crystalSize, force: clamp(into * scale / 1500, 0.15, 1))
            }
        }
        let on = meetsWall ? crystal.at : plan.nearest(to: crystal.at)
        if on != crystal.at {
            hit = simd_normalize(crystal.at - on)
            crystal.at = on
        }
        let (far, room) = (simd_length(crystal.at), table.radius * 1.05 + crystalSize * 0.5)
        if hit == nil, far < room, far > 0.001, simd_length(crystal.speed) * scale > 420 {
            hit = -crystal.at / far
            if simd_dot(crystal.speed, crystal.at) < 0 { crystal.at *= room / far }
        }
        guard let hit else { return }
        let into = simd_dot(crystal.speed, hit)
        guard into > 0 else { return }
        crystal.speed -= hit * into * 1.32
        told.append(.edge(clamp(into * scale / 1500, 0.15, 1)))
    }

    /// How high it stands: on the floor, or up over the table, on to which it is let down.
    private mutating func stand(_ dt: Float) -> Bool {
        let far = simd_length(crystal.at)
        let isHeld = crystal.hold != nil && !crystal.isOnTable
        let fits = crystal.isOnTable || (isHeld && far < tableLarge(camera.scale) * 0.75)
        spring(&crystal.seated, &crystal.seatedSpeed, to: fits ? 1 : 0, hz: 3, damp: isCalm ? 1 : 0.85, dt)
        var isBusy = abs(crystal.seatedSpeed) > 0.004 || abs(crystal.seated - (fits ? 1 : 0)) > 0.002
        if !isBusy { crystal.seated = fits ? 1 : 0 }

        let (size, top) = (crystalSize, table.top)
        let room = table.radius * 1.05 + size * 0.7
        let over = 1 - smooth(room * 0.5, room, far)
        if crystal.isOnTable, crystal.isLanding, far < 0.05 {
            // Let go over its seat, it drops the last of the way.
            crystal.highSpeed -= 16 * dt
            crystal.high += crystal.highSpeed * dt
            if crystal.high <= top {
                told.append(.table(clamp(-crystal.highSpeed / 1.4, 0.55, 1)))
                if !plan.slabs.isEmpty { playing = FloorPerformance(count: plan.slabs.count, isCalm: isCalm) }
                (crystal.high, crystal.highSpeed, crystal.isLanding) = (top, 0, false)
            }
            return true
        }
        if crystal.isOnTable, !crystal.isLanding {
            crystal.high = top
            return isBusy
        }
        let clear = isHeld || crystal.isLanding ? max(0.05, size * 0.2) : 0
        let aim = (top + clear) * over
        spring(&crystal.high, &crystal.highSpeed, to: aim, hz: 3.8, damp: isCalm ? 1 : 0.85, dt)
        let rises = abs(crystal.highSpeed) > 0.003 || abs(crystal.high - aim) > 0.001
        if !rises { (crystal.high, crystal.highSpeed) = (aim, 0) }
        isBusy = isBusy || rises
        return isBusy
    }

    /// The table comes up as the crystal comes near in a hand, and holds it.
    private mutating func stepTable(_ dt: Float) -> Bool {
        let isNear = crystal.hold != nil && simd_length(crystal.at) < tableLarge(camera.scale) * 1.1 + free
        let to: Float = crystal.isOnTable || isNear ? 1 : 0
        spring(&welcome, &welcomeSpeed, to: to, hz: 2.6, damp: isCalm ? 1 : 0.75, dt)
        let isBusy = abs(welcomeSpeed) > 0.004 || abs(welcome - to) > 0.002
        if !isBusy { (welcome, welcomeSpeed) = (to, 0) }
        return isBusy
    }

    /// What it goes over, whom it takes along, and whom it shoves aside.
    private mutating func meet(from was: SIMD2<Float>, _ dt: Float) {
        guard !crystal.isOnTable, held == nil else {
            under = nil
            return
        }
        let points = simd_length(crystal.speed) * camera.scale
        let slab = crystal.high < 0.06 ? slab(at: crystal.at) : nil
        if let slab, slab != under {
            under = slab
            strike(slab, from: was, force: clamp(points / 1300, 0.12, 0.8))
            told.append(.joint(clamp(points / 1000, 0.2, 1)))
        }
        guard points > 12 else { return }
        meetHerd(points: points)
    }

    // MARK: - The slabs

    /// It comes on to a slab from here: that tips, and the ones beside it rock.
    private mutating func strike(_ index: Int, from p: SIMD2<Float>, force: Float) {
        let k = force * (isCalm ? 0.12 : 1)
        push(index, by: (p - plan.slabs[index].middle), force: k * 7)
        rocking[index].sinkSpeed -= 0.5 * k
        for next in plan.neighbours[index] {
            push(next, by: plan.slabs[index].middle - plan.slabs[next].middle, force: k * 1.2)
        }
    }
    private mutating func push(_ index: Int, by way: SIMD2<Float>, force: Float) {
        let slab = plan.slabs[index]
        let on = simd_clamp(way / slab.size, SIMD2(repeating: -0.5), SIMD2(repeating: 0.5))
        // A large one is slower to tip.
        rocking[index].tiltSpeed += SIMD2(-on.y / slab.size.y, on.x / slab.size.x) * force
        rocking[index].isMoving = true
    }
    /// How a slab lies now, in what is drawn (FloorCamera): as it was set, and tipped.
    public func turn(of index: Int) -> simd_quatf {
        let slab = rocking[index]
        // Under the ice they lie dead flat.
        let tilt = (slab.tilt + slab.level) * (1 - (hockey?.iced ?? 0))
        return simd_quatf(angle: -slab.turn, axis: SIMD3(0, 0, 1)) * simd_quatf(angle: -tilt.x, axis: SIMD3(1, 0, 0))
            * simd_quatf(angle: tilt.y, axis: SIMD3(0, 1, 0))
    }
    private mutating func stepSlabs(_ dt: Float) -> Bool {
        var isBusy = false
        for index in rocking.indices where rocking[index].isMoving {
            var slab = rocking[index]
            spring(&slab.tilt, &slab.tiltSpeed, to: .zero, hz: 2.7, damp: isCalm ? 1 : 0.22, dt)
            spring(&slab.sink, &slab.sinkSpeed, to: 0, hz: 6, damp: 0.8, dt)
            slab.isMoving =
                simd_length(slab.tiltSpeed) > 0.006 || simd_length(slab.tilt) > 0.0009 || abs(slab.sinkSpeed) > 0.002
            if !slab.isMoving { (slab.tilt, slab.tiltSpeed, slab.sink, slab.sinkSpeed) = (.zero, .zero, 0, 0) }
            rocking[index] = slab
            isBusy = isBusy || slab.isMoving
        }
        return isBusy
    }

    // MARK: - The light

    mutating func stepLight(_ dt: Float) -> Bool {
        if isCalm { swell = 0 }
        let isWide = isLighting || swell > 0
        swell = max(0, swell - dt)
        spring(&lamp, &lampSpeed, to: 1, hz: 0.9, damp: isCalm ? 1 : 0.9, dt)
        spring(&reach, &reachSpeed, to: isWide ? 1 : 0, hz: isWide ? 0.75 : 0.6, damp: 0.95, dt)
        var isBusy = swell > 0 || abs(lampSpeed) + abs(lamp - 1) + abs(reachSpeed) + abs(reach - (isWide ? 1 : 0)) > 0.004
        if !isBusy { (lamp, lampSpeed, reach, reachSpeed) = (1, 0, isWide ? 1 : 0, 0) }

        let slab = crystal.isOnTable ? nil : slab(at: crystal.at)
        let to = slab.flatMap { tones.indices.contains($0) ? tones[$0] : nil } ?? Self.plain
        tone += (to - tone) * (1 - exp(-dt * 6))
        if simd_reduce_add(simd_abs(to - tone)) > 0.004 { isBusy = true } else { tone = to }

        let aim = isCalm ? .zero : simd_clamp(tip, SIMD2(repeating: -1.2), SIMD2(repeating: 1.2))
        tipped += (aim - tipped) * (1 - exp(-dt * 10))
        if simd_reduce_max(simd_abs(aim - tipped)) > 0.004 { isBusy = true } else { tipped = aim }
        return isBusy
    }

    public var light: FloorLight {
        let (size, scale) = (crystalSize, camera.scale)
        let all = simd_length(frame.size) / whole.scale
        let points = clamp(min(frame.size.x, frame.size.y) * 0.46, 170, 360)
        let wide = clamp(reach, 0, 1)
        // Low, so that what the crystal does with the sun falls well out over the floor.
        let sun = simd_normalize(SIMD3<Float>(-0.7596 + tipped.x * 0.2, 0.5275 - tipped.y * 0.2, 0.38))
        let lean = tipped * size * 0.3
        let at = SIMD3(
            crystal.at.x + lean.x, -crystal.at.y - lean.y, crystal.high + max(0.42, size * 0.55 + wide * all * 0.1))
        var light = FloorLight(
            isDark: isDark, sun: sun, lampAt: at, lampReach: mix(max(2.3, points / scale), all, wide),
            // Down under the ice it lights nothing.
            lamp: tone * lamp * (1 - 0.72 * smooth(0, 0.8, lifted)) * (1 - (hockey?.isDown ?? 0)), reach: wide)
        if evened > 0 { light.even(by: evened, isDark: isDark) }
        return light
    }
    /// How far the light is the rink's and not the floor's.
    public var evened: Float { hockey?.lighted ?? 0 }
    /// The light in the glass itself.
    public var glow: SIMD3<Float> {
        tone * lamp * (1 + reach * 0.8 + (hockey?.viewed ?? 0) * (isDark ? 0.9 : 3)) * (1 - evened * 0.86) * (isDark ? 1 : 0.42) * (1 - smooth(0, 0.45, lifted))
    }
    /// What the crystal does with the sun falls on the floor only while it stands there.
    public var gathers: Float {
        guard crystal.high > -0.03 else { return 0 }
        return (1 - evened) * (1 - smooth(0.12, 0.5, crystal.high / max(0.2, crystalSize))) * (1 - smooth(0, 0.25, lifted))
    }
}
