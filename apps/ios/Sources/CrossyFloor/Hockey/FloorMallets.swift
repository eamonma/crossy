// The two mallets as furniture of the crew's table: who brings them, where they stand, and how one is taken. They stand
// on the bare ground nearest the table, the reader's below it toward a right thumb and the other above it.
// With the rink's wall whole they stand at its two ends. Pure.

import Foundation
import simd

public struct FloorMallets: Sendable {
    /// Whoever brought them, and stands behind the far one.
    public internal(set) var bearer: String?
    /// How much of them has come up out of the floor, and whether they are to be there.
    var there: Float = 1
    var stays = true
    /// How far they have gone from beside the table to the ends of the rink.
    var ready: Float = 0
    var isReady = false
    /// The animal on its way with them: so many seconds of it, and where it set out from.
    var coming: (time: Float, from: SIMD2<Float>, far: Float)?
    /// How far each has been put down, the reader's first.
    var put = SIMD2<Float>(1, 1)
    /// Whoever brought them stands in place, and goes with that wherever the table takes it.
    var isHome = false
    /// How much the reader's gives under a finger.
    var lift: Float = 0
    var isPressed = false
}

/// A mallet as it stands: the middle of its foot (FloorCamera) and its radius, in places.
public struct MalletPose: Equatable, Sendable {
    public var at: SIMD3<Float>
    public var size: Float
}

extension FloorWorld {
    /// How fast an animal comes with them, in points a second, the seconds either part of its way takes at least and at most,
    /// and the seconds it takes to put one down.
    private static let comes: (fast: Float, least: Float, most: Float, puts: Float) = (620, 0.35, 1.3, 0.2)
    private func takes(_ far: Float) -> Float { clamp(far * camera.scale / Self.comes.fast, Self.comes.least, Self.comes.most) }
    static let ground = -FloorShapes.thick

    // MARK: - Opened

    /// The floor is seen with a way into air hockey, or none. `isOut` for somebody the mallets have come to before.
    public mutating func open(hockey isOn: Bool, isOut: Bool) {
        (doors.isOn, doors.isOut, doors.isInvited, fence) = (isOn, isOut, false, nil)
        if isOn { malletPlaces = Self.places(on: self) }
        let has = isOn && isOut
        if has, mallets == nil { mallets = FloorMallets() }
        if !has, hockey == nil { forgetMallets() }
    }
    private mutating func forgetMallets() {
        if let bearer = bearing { herd[bearer].goesHome = false }
        mallets = nil
    }
    private var bearing: Int? { mallets?.bearer.flatMap { kind in herd.firstIndex { $0.kind == kind } } }
    /// The one who breaks the ice, if this crew has earned it, and whoever is nearest the table if not.
    private func whoBrings() -> Int? {
        let here = herd.indices.filter { !herd[$0].isLeaving && $0 != rider && !herd[$0].isSliding }
        return here.first { herd[$0].kind == "ice-breaker" }
            ?? here.min { simd_length(herd[$0].at) < simd_length(herd[$1].at) }
    }
    /// The glass has been let go. A flick is all the asking there is.
    mutating func flicked(speed: Float) {
        guard doors.handLeaves(speed: speed), mallets == nil else { return }
        doors.isInvited = true
    }

    // MARK: - Where they stand

    /// Among the puzzles a mallet is one more round thing, and nobody would see it. So each stands on the nearest bare
    /// ground to the table, the reader's below it toward a right thumb and the other above it on the left: clear of every
    /// puzzle, the chairs, the card and the bell. They are as large on the screen as in play, near enough, and always so.
    static let malletPoints: Float = 28
    private static let clear: Float = 5
    static func places(on world: FloorWorld) -> (near: SIMD2<Float>, far: SIMD2<Float>) {
        let animal = width(scale: world.whole.scale) * world.whole.scale * 0.6
        return (
            ground(on: world, toward: SIMD2(1, 1)),
            ground(on: world, toward: SIMD2(-1, -1), over: animal)
        )
    }
    /// The nearest bare ground to the table for a mallet, to this side of it across and along. `over` is room kept above it.
    private static func ground(on world: FloorWorld, toward side: SIMD2<Float>, over: Float = 0) -> SIMD2<Float> {
        let half = malletPoints
        let (frame, view) = (world.frame, world.whole)
        guard frame.size.x > 100 else { return .zero }
        let table = view.see(.zero, in: frame).at
        let boxes = world.plan.slabs.map { slab in
            let at = view.see(SIMD3(slab.middle.x, -slab.middle.y, 0), in: frame)
            return (at: at.at, half: slab.size / 2 * at.scale)
        }
        let seats = [Float(1), 0].map { up in
            FloorFurniture(radius: mix(world.tableLarge(view.scale), world.tableUp(view.scale), up), turns: world.chairs)
        }
        let bell = world.bellSeen
        /// How far its edge is from a point.
        func off(_ p: SIMD2<Float>, _ q: SIMD2<Float>) -> Float { simd_distance(p, q) - half }
        func isClear(_ p: SIMD2<Float>, of seats: FloorFurniture) -> Bool {
            if off(p, table) < seats.radius * view.scale + clear { return false }
            if seats.chairs.contains(where: { off(p, table + $0.at * view.scale) < $0.size * 0.5 * view.scale + clear }) { return false }
            if off(p, bell.at - SIMD2(0, bell.radius * 0.5)) < bell.radius * 1.4 + 12 { return false }
            return !boxes.contains { simd_length(simd_max(simd_abs(p - $0.at) - $0.half, .zero)) < half + clear }
        }
        var best = (cost: Float.infinity, at: SIMD2<Float>(0, 0))
        // Clear of the table when that is up as well, where there is ground for that.
        for seats in seats where best.cost == .infinity {
            for y in stride(from: Float(0), to: frame.size.y, by: 6) {
                for x in stride(from: Float(0), to: frame.size.x / 2, by: 6) {
                    let p = table + side * SIMD2(x, y)
                    guard p.x > half + 8, p.x < frame.size.x - half - 8, p.y > frame.top - 40 + half + over, p.y > half,
                        p.y < frame.size.y - frame.bottom + 14 - half, isClear(p, of: seats)
                    else { continue }
                    let cost = simd_distance(p, table) + x * 0.15
                    if cost < best.cost { best = (cost, p) }
                }
            }
        }
        // No bare ground at all: at the foot of the floor, over whatever is there.
        let last = table + side * (seats[1].radius * view.scale * 1.1 + half)
        return view.floor(at: best.cost < .infinity ? best.at : last, in: frame, high: Self.ground)
    }
    private func level(_ p: SIMD2<Float>) -> Float { slab(at: p) == nil ? Self.ground : 0 }
    func besideTable(_ side: HockeyRink.Side, scale: Float) -> MalletPose {
        let at = side == .near ? malletPlaces.near : malletPlaces.far
        let size = Self.malletPoints / whole.scale * max(0.001, 1 - (playing?.picture ?? 0) * 1.2)
        return MalletPose(at: SIMD3(at.x, -at.y, level(at)), size: size)
    }
    /// At the ends of the wall that has shown itself, as large on the screen as in play.
    private func atItsEnd(_ side: HockeyRink.Side) -> MalletPose {
        let edge = edge
        let size = FloorHockey.mallet * rinkView().1.scale / camera.scale
        let at = edge.middle + SIMD2(0, (edge.half.y - size - 12 / camera.scale) * (side == .near ? 1 : -1))
        return MalletPose(at: SIMD3(at.x, -at.y, level(at)), size: size)
    }
    /// Where the glass lies in front of the reader's.
    var beforeMine: SIMD2<Float> {
        let mine = atItsEnd(.near)
        return SIMD2(mine.at.x, -mine.at.y - mine.size - crystalSize - 10 / camera.scale)
    }
    /// Behind the far one, facing the reader; or on it, at the end of the rink.
    private func stands(_ far: MalletPose) -> SIMD2<Float> {
        let at = SIMD2(far.at.x, -far.at.y)
        return at + SIMD2(0, mix(-(far.size + width * 0.05), far.size * 0.22, mallets?.ready ?? 0))
    }

    /// A mallet as it is now, by the table, in an animal's care, at the end of a rink or in play.
    public func malletPose(_ side: HockeyRink.Side) -> MalletPose? {
        if hockey != nil { return hockeyPose(side) }
        guard let now = mallets else { return nil }
        var pose = besideTable(side, scale: camera.scale)
        if now.ready > 0 {
            let end = atItsEnd(side)
            let e = swept(now.ready)
            pose = MalletPose(at: pose.at + (end.at - pose.at) * e, size: mix(pose.size, end.size, e))
        }
        let put = side == .near ? now.put.x : now.put.y
        if put < 1, let bearer = bearing {
            // Pushed along before whoever brings it, who is seen over it, the reader's on top.
            let foot = foot(of: bearer)
            let high = foot.z * 0.5 + (side == .near ? FloorShapes.malletHigh.knob * pose.size * 0.7 : 0)
            let held = SIMD3(foot.x, -foot.y - pose.size - width * 0.05, high)
            let e = smooth(0, 1, put)
            pose.at = held + (pose.at - held) * e
        }
        pose.at.z -= (1 - smooth(0, 1, now.there)) * (FloorShapes.malletHigh.knob * pose.size + 0.05)
        if side == .near { pose.at.z += now.lift * pose.size * 0.16 }
        return pose
    }
    /// An animal is on the far one, which has no knob then.
    public var isFarStoodOn: Bool {
        if let hockey { return hockey.kind != nil && (hockey.kept.far == nil || hockey.viewed > 0.55) }
        return mallets.map { $0.ready > 0.6 && $0.bearer != nil } ?? false
    }

    /// How much of them there is, for what they keep from the light.
    public var malletsThere: Float { hockey.map { $0.kept.near == nil ? $0.malleted : 1 } ?? mallets?.there ?? 0 }
    public func carriesMallets(_ index: Int) -> Bool { hockey == nil && mallets?.coming != nil && index == bearing }

    // MARK: - Taken

    /// Whether a finger at this point of the screen is on the reader's mallet.
    public func takesMallet(at p: SIMD2<Float>) -> Bool {
        guard hockey == nil, held == nil, let now = mallets, now.put.x >= 1, now.there >= 1, let pose = malletPose(.near) else { return false }
        let seen = camera.see(pose.at + SIMD3(0, 0, pose.size * 0.2), in: frame)
        return simd_distance(p, seen.at) < max(24, pose.size * seen.scale + 5)
    }
    public mutating func pressMallet(_ isDown: Bool) { mallets?.isPressed = isDown }
    /// It is taken, and the wall comes up, or stays up. `finger` is where one still is, that plays with it from now on.
    public mutating func takeMallet(finger: SIMD2<Float>?, again stopped: HockeyStopped? = nil) {
        guard hockey == nil else { return }
        let bearer = mallets?.bearer
        let raised = fence
        doors.isOut = true
        playHockey(against: bearer, again: stopped)
        fence = nil
        if let raised { hockey!.stand(raised, seen: camera, in: frame) }
        hockey!.finger = finger
    }

    // MARK: - Time

    mutating func stepMallets(_ dt: Float) -> Bool {
        if doors.isInvited, canCome { comeWithMallets() }
        guard mallets != nil else { return false }
        var isBusy = comeAlong(dt)
        var now = mallets!
        func go(_ v: inout Float, _ to: Float, _ seconds: Float) {
            guard v != to else { return }
            isBusy = true
            v = isCalm ? to : to > v ? min(to, v + dt / seconds) : max(to, v - dt / seconds)
        }
        go(&now.there, now.stays ? 1 : 0, 0.35)
        go(&now.ready, now.isReady ? 1 : 0, 0.6)
        go(&now.lift, now.isPressed ? 1 : 0, 0.09)
        mallets = now
        if !now.stays, now.there == 0 {
            forgetMallets()
            return true
        }
        return keepHome() || isBusy
    }
    /// The glass has come to rest, nobody holds anything, and the table is there to be seen.
    private var canCome: Bool {
        guard crystal.hold == nil, crystal.speed == .zero, crystal.goal == nil, held == nil, takes == nil, !turning.isAway || turning.isRocking,
            raised < 0.02, playing == nil
        else { return false }
        return [HockeyRink.Side.near, .far].allSatisfy { side in
            let p = camera.see(besideTable(side, scale: camera.scale).at, in: frame).at
            return p.x > 20 && p.y > 40 && p.x < frame.size.x - 20 && p.y < frame.size.y - 40
        }
    }
    private mutating func comeWithMallets() {
        doors.isInvited = false
        var now = FloorMallets()
        if let index = whoBrings() {
            now.bearer = herd[index].kind
            if !isCalm {
                let from = herd[index].at
                mallets = now
                (now.put, now.coming) = (.zero, (0, from, takes(simd_distance(from, firstStop))))
                (herd[index].isSliding, herd[index].goesHome, herd[index].speed) = (false, false, .zero)
            }
        } else if !isCalm {
            now.there = 0
        }
        mallets = now
        if now.coming == nil { doors.isOut = true }
    }
    /// Beside the reader's, where the animal is when it puts that down.
    private var firstStop: SIMD2<Float> {
        let near = besideTable(.near, scale: camera.scale)
        return SIMD2(near.at.x - near.size * 0.6, -near.at.y - near.size - width * 0.05)
    }
    /// Whoever brings them hops to the reader's side, puts one down, goes round the table and stands behind the other.
    private mutating func comeAlong(_ dt: Float) -> Bool {
        guard var now = mallets?.coming else { return false }
        guard let index = bearing else {
            (mallets!.coming, mallets!.put) = (nil, SIMD2(1, 1))
            return true
        }
        now.time += dt
        let puts = Self.comes.puts
        let (first, last) = (firstStop, stands(besideTable(.far, scale: camera.scale)))
        // Round the table, and not over it.
        let (a, r) = (atan2(first.y, first.x), SIMD2(simd_length(first), simd_length(last)))
        let turns = remainder(atan2(last.y, last.x) - a, 2 * .pi)
        let round = takes(abs(turns) * (r.x + r.y) / 2)
        var isOnItsWay = false
        if now.time < now.far {
            isOnItsWay = true
            herd[index].at = now.from + (first - now.from) * smooth(0, 1, now.time / now.far)
        } else {
            mallets!.put.x = min(1, (now.time - now.far) / puts)
            let t = clamp((now.time - now.far - puts) / round, 0, 1)
            isOnItsWay = t > 0 && t < 1
            let e = smooth(0, 1, t)
            let angle = a + turns * e
            // It never goes out of view on the way.
            var seen = onScreen(SIMD2(cos(angle), sin(angle)) * mix(r.x, r.y, e))
            seen.x = clamp(seen.x, Self.malletPoints + 10, frame.size.x - Self.malletPoints - 10)
            herd[index].at = onFloor(seen)
            if t >= 1 { mallets!.put.y = min(1, (now.time - now.far - puts - round) / puts) }
            if mallets!.put.x >= 1 { doors.isOut = true }
        }
        if isOnItsWay, herd[index].high <= 0.001 { herd[index].highSpeed = (2 * 13 * width * 0.13).squareRoot() }
        let isThere = mallets!.put.y >= 1
        mallets!.coming = isThere ? nil : now
        if isThere { mallets!.isHome = true }
        return true
    }
    /// It stands behind the far one, and comes back there on its own feet whenever it has been anywhere else.
    private mutating func keepHome() -> Bool {
        guard mallets!.coming == nil else { return false }
        if bearing == nil {
            guard let index = whoBrings(), mallets!.bearer == nil else { return false }
            (mallets!.bearer, mallets!.isHome) = (herd[index].kind, true)
        }
        guard let index = bearing, !herd[index].isLeaving else { return false }
        let spot = stands(malletPose(.far)!)
        herd[index].home = spot
        if index == rider || herd[index].isSliding { mallets!.isHome = false }
        if mallets!.isHome {
            (herd[index].at, herd[index].goesHome) = (spot, false)
        } else if index != rider, !herd[index].isSliding {
            herd[index].goesHome = true
            if simd_distance(herd[index].at, spot) < 0.004 || isCalm { mallets!.isHome = true }
        }
        return false
    }
    /// How high the bearer stands on the far mallet at the end of a rink.
    func bearerStands(_ index: Int) -> Float? {
        guard hockey == nil, let now = mallets, index == bearing, now.isHome, now.ready > 0, let far = malletPose(.far) else { return nil }
        return mix(0, max(0, far.at.z + FloorShapes.malletHigh.stand * far.size), now.ready)
    }

    // MARK: - The wall shows itself

    /// Where the wall is to be: round what is seen of the floor from afar, clear of the card and the bell.
    var edge: HockeyEdge {
        let (rink, view) = rinkView()
        let thick = FloorHockey.wall.thick * view.scale
        let (left, right) = (2 + thick, frame.size.x - 2 - thick)
        let (top, bottom) = (frame.top - 18 + thick, frame.size.y - frame.bottom + 2 - thick)
        let corners = [SIMD2(left, top), SIMD2(right, top), SIMD2(left, bottom), SIMD2(right, bottom)].map { whole.floor(at: $0, in: frame) }
        let (low, high) = (SIMD2(max(corners[0].x, corners[2].x), corners[0].y), SIMD2(min(corners[1].x, corners[3].x), corners[2].y))
        let half = (high - low) / 2
        return HockeyEdge(
            middle: (low + high) / 2, half: half, corner: Float(HockeyRink.corner / rink.halfWidth) * half.x)
    }
    /// The glass goes on by a flick, and the wall is there for it.
    var meetsWall: Bool { doors.isFlicked }
    private mutating func fenceUp() {
        guard fence == nil else { return }
        let edge = edge
        fence = HockeyFence(middle: edge.middle, half: edge.half, rink: rinkView().0)
    }
    /// It has met the edge here.
    mutating func meetFence(at p: SIMD2<Float>, force: Float) {
        fenceUp()
        fence!.raise(at: p)
        let side = p.x - fence!.middle.x
        told.append(.rink(force, side: abs(side) > fence!.half.x * 0.8 ? (side < 0 ? -1 : 1) : 0))
        guard fence!.isWhole, !fence!.isAnswered else { return }
        // It is whole: the mallets are at its ends, and the glass goes to lie before the reader's.
        fence!.isAnswered = true
        doors.isInvited = false
        if mallets == nil {
            var now = FloorMallets()
            (now.there, now.ready) = (0, 1)
            now.bearer = whoBrings().map { herd[$0].kind }
            mallets = now
        } else if mallets!.coming != nil {
            (mallets!.coming, mallets!.put, doors.isOut) = (nil, SIMD2(1, 1), true)
        }
        (mallets!.isReady, mallets!.stays) = (true, true)
        crystal.goal = beforeMine
    }
    mutating func stepFence(_ dt: Float) -> Bool {
        if meetsWall, crystal.hold == nil, crystal.goal == nil, crystal.speed != .zero {
            // A moment before the glass is there the wall is.
            let (far, way) = edge.outside(crystal.at, by: crystalSize)
            let into = simd_dot(crystal.speed, way)
            if into * camera.scale > 60, far < 0, -far / into < 0.17 {
                fenceUp()
                fence!.expect(at: crystal.at + crystal.speed * (-far / into))
            }
        }
        guard fence != nil else { return false }
        let isBusy = fence!.step(dt)
        if fence!.isDown {
            fence = nil
            return true
        }
        guard !fence!.isSinking else { return isBusy }
        guard crystal.hold == nil, crystal.speed == .zero, crystal.goal == nil, held == nil, takes == nil else {
            fence!.restsSince = nil
            return isBusy
        }
        if fence!.isAnswered, simd_distance(crystal.at, beforeMine) > 0.02 {
            // Flicked again it comes back to its place, and brought to a puzzle it is the reading glass.
            if doors.isFlicked, !crystal.isOnTable { crystal.goal = beforeMine } else { sinkFence() }
            return true
        }
        if fence!.restsSince == nil { fence!.restsSince = doors.clock }
        if doors.clock - fence!.restsSince! > Double(fence!.holds) {
            sinkFence()
            return true
        }
        return isBusy
    }
    private mutating func sinkFence() {
        fence!.sink()
        guard fence!.isAnswered else { return }
        let stays = doors.isOut
        mallets?.isReady = false
        mallets?.stays = stays
        if !crystal.isOnTable, let slab = plan.closest(to: crystal.at), simd_distance(crystal.at, beforeMine) < 0.05 {
            crystal.goal = plan.slabs[slab].middle
        }
    }
    /// When something is to move again though nothing does now, by the clock that is kept for it.
    public var wakesAt: Double? {
        guard let fence, !fence.isSinking, let since = fence.restsSince else { return nil }
        return since + Double(fence.holds) + 0.001
    }
}
