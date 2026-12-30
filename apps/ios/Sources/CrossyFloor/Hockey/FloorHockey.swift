// Air hockey on the crew's floor. A low wall comes up round a part of the puzzles, the same rink whatever the crew has
// solved; the table goes down until its top is level with the ice, and its ring is the circle in the middle; and the
// crystal is the puck. When the wall goes down again everything is where it was. Pure.

import Foundation
import simd

/// A match with whoever it is against, put away to be gone on with.
public struct HockeyStopped: Codable, Sendable {
    /// The animal, by the title it stands for.
    public let kind: String?
    public let match: HockeyMatch
    public init(kind: String?, match: HockeyMatch) { (self.kind, self.match) = (kind, match) }
}

public struct FloorHockey: Sendable {
    /// How high the ice is over the puzzles, in places, and how high the wall and the mallets are over that.
    public static let ice: Float = 0.014
    public static let wall: (high: Float, thick: Float) = (0.115, 0.108)
    public static let pocket: Float = 0.3
    public static let mallet = Float(HockeyMallet.radius / HockeyRink.perPlace)
    static let puck = Float(HockeyPuck.radius / HockeyRink.perPlace)
    /// How far ahead of the finger the mallet is, in points, so that it is seen.
    static let ahead = HockeyNumbers.own.door.ahead
    /// Seconds it takes to come and to go.
    private static let takes: (up: Float, down: Float, calm: Float) = (0.95, 0.8, 0.5)

    /// Everything as it was, to come back to.
    struct Kept: Sendable {
        var camera: FloorCamera
        var at: SIMD2<Float>
        var high: Float
        /// The crystal's radius and the table's, in points of the screen.
        var crystal: Float
        var table: Float
        /// Where each mallet stood, or is to stand again. Nil for one that comes up out of the ice.
        var near: Seen?
        var far: Seen?
    }
    /// Something on the screen: where, how large in points, and how high it stands on the floor.
    struct Seen: Sendable {
        var at: SIMD2<Float>
        var points: Float
        var high: Float
    }
    /// The wall that had shown itself before the mallet was taken: its middle and half its sides on the screen, and its height all
    /// round.
    struct Stood: Sendable {
        var at: SIMD2<Float>
        var half: SIMD2<Float>
        var heights: [Float]
    }

    public internal(set) var match: HockeyMatch
    /// The animal at the far end, by the title it stands for. Nil on a floor with none, where the mallet plays by itself.
    public internal(set) var kind: String?
    /// Whoever has just got off the far mallet, and how much of that one is still there; and how much of who is on it.
    var off: (kind: String, much: Float)?
    var on: Float = 1
    var kept: Kept
    var view: FloorCamera
    var animalFrom: SIMD2<Float>
    var stood: Stood?
    /// The finger that took the mallet, while the wall comes up.
    var finger: SIMD2<Float>?
    /// How far it has come, 0 to 1, and whether it is going.
    var along: Float = 0
    public internal(set) var isLeaving = false
    let isCalm: Bool
    /// The glass in a hand, on its way to its seat or back from there.
    var glass: SIMD2<Float>?
    var isGlassHeld = false
    /// Whose goal has just been scored in, and how much of that is still seen.
    public internal(set) var lit: (side: HockeyRink.Side, much: Float)?
    /// How far the light over it has become its own.
    public var lighted: Float { isCalm ? viewed : smooth(0.1, 1, along) }

    /// The wall is up and the game is on.
    public var isUp: Bool { along >= 1 && !isLeaving }

    mutating func pass(_ dt: Float) {
        along = clamp(along + dt / (isCalm ? Self.takes.calm : isLeaving ? Self.takes.down : Self.takes.up) * (isLeaving ? -1 : 1), 0, 1)
    }

    /// With less motion nothing moves: all of it fades out and in again.
    private func amount(_ e: Float) -> Float { isCalm ? (along >= 0.5 ? 1 : 0) : e }
    var viewed: Float { amount(swept(clamp(along / 0.92, 0, 1))) }
    /// How much of the ice, the wall and the mallets is there.
    public var iced: Float { amount(smooth(0, 0.62, along)) }
    /// How far down the glass is, by a goal or on its way up from under the ice, 0 to 1.
    var isDown: Float { Float(min(1, max(0, -match.shown.glass.z / HockeyMatch.deep))) * viewed }
    public var walled: Float { amount(smooth(0.3, 1, along)) }
    public var malleted: Float { amount(smooth(0.5, 1, along)) }
    /// How much of the picture has faded into the ground.
    public var veil: Float { isCalm ? smooth(0, 1, 1 - abs(2 * along - 1)) : 0 }

    static func place(_ p: SIMD2<Double>, in rink: HockeyRink) -> SIMD2<Float> {
        SIMD2<Float>((p - rink.middle) / HockeyRink.perPlace)
    }
    static func point(_ p: SIMD2<Float>, in rink: HockeyRink) -> SIMD2<Double> {
        SIMD2<Double>(p) * HockeyRink.perPlace + rink.middle
    }
    /// Half the rink inside its wall, in places.
    public var half: SIMD2<Float> { SIMD2(Float(match.rink.halfWidth), Float(match.rink.halfLength)) / Float(HockeyRink.perPlace) }
    /// The wall that was there already comes with it, where it is on the screen.
    mutating func stand(_ fence: HockeyFence, seen camera: FloorCamera, in frame: FloorFrame) {
        stood = Stood(
            at: camera.see(SIMD3(fence.middle.x, -fence.middle.y, 0), in: frame).at, half: fence.half * camera.scale, heights: fence.profile)
    }
}

extension FloorWorld {
    /// The middle of a mallet's foot, and its size, from where it stood to where it plays.
    func hockeyPose(_ side: HockeyRink.Side) -> MalletPose {
        let now = hockey!
        let on = FloorHockey.place(side == .near ? now.match.shown.mine : now.match.shown.theirs, in: now.match.rink)
        let to = SIMD3(on.x, -on.y, FloorHockey.ice)
        guard let from = side == .near ? now.kept.near : now.kept.far, now.viewed < 1 else {
            return MalletPose(at: to - SIMD3(0, 0, (1 - now.malleted) * 0.24), size: FloorHockey.mallet)
        }
        // On the screen it goes evenly from the one to the other, however the view goes.
        let e = now.viewed
        let seen = from.at + (now.view.see(to, in: frame).at - from.at) * e
        let high = mix(from.high, FloorHockey.ice, e)
        let at = camera.floor(at: seen, in: frame, high: high)
        return MalletPose(
            at: SIMD3(at.x, -at.y, high), size: mix(from.points, FloorHockey.mallet * now.view.scale, e) / camera.scale)
    }
    private func seen(_ pose: MalletPose?, by camera: FloorCamera) -> FloorHockey.Seen? {
        pose.map { .init(at: camera.see($0.at, in: frame).at, points: $0.size * camera.scale, high: $0.at.z) }
    }
    /// The rink as it is drawn: its middle, and how much larger than its own size, across and along. A wall that had shown
    /// itself stands on the screen where it was while the floor comes nearer under it.
    public var rinkStands: (middle: SIMD2<Float>, size: SIMD2<Float>) {
        guard let now = hockey else {
            guard let fence else { return (.zero, SIMD2(1, 1)) }
            return (fence.middle, fence.half / rinkHalf)
        }
        guard let stood = now.stood, now.viewed < 1 else { return (.zero, SIMD2(1, 1)) }
        let e = now.viewed
        let middle = now.view.see(.zero, in: frame).at
        let half = now.half * now.view.scale
        let at = camera.floor(at: stood.at + (middle - stood.at) * e, in: frame)
        return (at, (stood.half + (half - stood.half) * e) / camera.scale / now.half)
    }
    public var rink: HockeyRink { hockey?.match.rink ?? HockeyRink() }
    /// Half the rink inside its wall, in places.
    public var rinkHalf: SIMD2<Float> {
        SIMD2(Float(rink.halfWidth), Float(rink.halfLength)) / Float(HockeyRink.perPlace)
    }
    /// How high the wall is all round, and what of it stands in the two gaps, which it has none of in play.
    public var wallHeights: (wall: [Float], gaps: [Float])? {
        let none = [Float](repeating: 0, count: HockeyFence.cells)
        if let now = hockey {
            guard let stood = now.stood, !now.isLeaving else { return (none.map { _ in now.walled }, none) }
            return (stood.heights.map { max($0, now.walled) }, stood.heights.map { $0 * (1 - smooth(0, 0.7, now.along)) })
        }
        return fence.map { ($0.profile, $0.profile) }
    }

    /// The rink, and the view with all of it in. A short phone sees it smaller, with floor at its sides.
    func rinkView(of known: HockeyRink? = nil) -> (HockeyRink, FloorCamera) {
        let room = FloorFrame(size: frame.size, top: hockeyRoom.top, left: 3, bottom: hockeyRoom.bottom, right: 3)
        let per = Float(HockeyRink.perPlace)
        let rink = known ?? HockeyRink()
        let (wide, tall) = (Float(rink.halfWidth) / per + FloorHockey.wall.thick, Float(rink.halfLength) / per + FloorHockey.pocket)
        return (rink, FloorCamera.whole(FloorBox(left: -wide, top: -tall, right: wide, bottom: tall), in: room))
    }

    /// The screen is another size. The rink stays the one it was.
    mutating func fitHockey() {
        guard let rink = hockey?.match.rink else { return }
        hockey!.view = rinkView(of: rink).1
        hockey!.kept.camera = whole
        if hockey!.isUp { camera = hockey!.view }
    }

    // MARK: - On and off

    /// The wall comes up, with this animal at the far end, by the title it stands for, or whoever is nearest the table.
    /// `stopped` goes on where it was, unless whoever that was against is no longer here.
    public mutating func playHockey(against kind: String? = nil, again stopped: HockeyStopped? = nil) {
        guard hockey == nil else { return }
        let malletBefore = malletPose(.far)
        let stood = (near: seen(malletPose(.near), by: camera), far: seen(malletPose(.far), by: camera))
        if held != nil { putDown() }
        playing = nil
        (takes, rider, isRaised) = (nil, nil, false)
        turning.letGo(speed: 0)
        let (rink, view) = rinkView()
        let player = whoPlays(stopped?.kind ?? kind)
        let plays = player.map { herd[$0].kind }
        var match = HockeyMatch(rink: rink, style: HockeyStyle.of(plays ?? ""), seed: doors.seed)
        if let stopped, stopped.kind == plays, stopped.match.rink == rink {
            match = stopped.match
            match.isHandDown = false
            match.stop()
        }
        doors.seed = doors.seed &* 1_664_525 &+ 1_013_904_223
        hockey = FloorHockey(
            match: match, kind: player.map { herd[$0].kind },
            kept: .init(
                camera: camera, at: crystal.at, high: crystal.high, crystal: crystalSize * camera.scale,
                table: table.radius * camera.scale),
            view: view, animalFrom: player.map { herd[$0].at } ?? .zero, isCalm: isCalm)
        if let player, let far = malletBefore {
            // By the far mallet: how far from it, in points.
            hockey!.animalFrom = (herd[player].at - SIMD2(far.at.x, -far.at.y + far.size * 0.22)) * camera.scale
        }
        (hockey!.kept.near, hockey!.kept.far) = (stood.near, stood.far)
        fence = nil
        (crystal.hold, crystal.goal, crystal.speed) = (nil, nil, .zero)
        if let player {
            (herd[player].isSliding, herd[player].goesHome) = (false, false)
            if !isCalm { herd[player].highSpeed = 3.4 }
        }
    }
    /// Which of the herd that is, or whoever is nearest the table.
    private func whoPlays(_ kind: String?) -> Int? {
        let here = herd.indices.filter { !herd[$0].isLeaving && herd[$0].here > 0.5 }
        return here.first { herd[$0].kind == kind }
            ?? here.min { simd_length(herd[$0].at) < simd_length(herd[$1].at) }
    }
    private var player: Int? { hockey?.kind.flatMap { kind in herd.firstIndex { $0.kind == kind } } }

    /// The wall goes down, and the crystal goes home to its seat.
    public mutating func leaveHockey() {
        guard hockey != nil, hockey?.isLeaving == false else { return }
        hockey!.isLeaving = true
        (hockey!.isGlassHeld, hockey!.lit) = (false, nil)
        hockey!.glass = crystal.at
        // Home is its seat, wherever it was before.
        let scale = hockey!.kept.camera.scale
        let radius = tableLarge(scale)
        (hockey!.kept.at, hockey!.kept.table) = (.zero, radius * scale)
        (hockey!.kept.high, hockey!.kept.crystal) = (radius * FloorShapes.tableTop, max(0.24 * scale, 27))
        (crystal.isOnTable, crystal.isLanding, crystal.seated, crystal.seatedSpeed) = (true, false, 1, 0)
        (raised, raisedSpeed) = (0, 0)
        // The mallets are put back by the table, or go down into the ice when they are not to stay.
        let camera = hockey!.kept.camera
        hockey!.stood = nil
        let stays = doors.isOut && doors.isOn
        let bearer = mallets?.bearer
        mallets = stays ? FloorMallets() : nil
        mallets?.bearer = bearer
        (hockey!.kept.near, hockey!.kept.far) = stays
            ? (seen(besideTable(.near, scale: camera.scale), by: camera), seen(besideTable(.far, scale: camera.scale), by: camera))
            : (nil, nil)
    }
    private mutating func endHockey() {
        guard let was = hockey else { return }
        if let player {
            herd[player].goesHome = true
            (herd[player].lean, herd[player].leanSpeed) = (0, 0)
        }
        hockey = nil
        camera = isWholeAgain(was.kept.camera) ? whole : was.kept.camera
        (welcome, welcomeSpeed) = (1, 0)
        (crystal.at, crystal.speed, crystal.high, crystal.highSpeed) = (.zero, .zero, table.top, 0)
        told.append(.table(0.4))
    }
    /// The screen may have been turned meanwhile.
    private func isWholeAgain(_ kept: FloorCamera) -> Bool { kept.scale <= whole.scale * 1.001 }

    /// The match as it is, if there is one to go on with: it has begun, and nobody has won.
    public var stoppedHockey: HockeyStopped? {
        guard let now = hockey, !now.isLeaving, now.match.hasBegun, now.match.winner == nil else { return nil }
        return HockeyStopped(kind: now.kind, match: now.match)
    }

    // MARK: - Another animal

    /// Everyone here who could have the far end, by the title each stands for, once each.
    public var hockeyPlayers: [String] {
        var seen = Set<String>()
        return herd.filter { !$0.isLeaving && $0.here > 0.5 && seen.insert($0.kind).inserted }.map(\.kind)
    }
    /// Every animal is up, and any of them could play.
    public var isHerdUp: Bool { herd.allSatisfy { $0.isLeaving || $0.here > 0.5 } }
    /// Where the far mallet is on the screen while another animal may be chosen for it, and how large in points.
    public var farMallet: (at: SIMD2<Float>, radius: Float)? {
        guard let now = hockey, now.isUp, now.match.canSeat, !herd.isEmpty else { return nil }
        let at = onScreen(FloorHockey.place(now.match.shown.theirs, in: now.match.rink), high: FloorHockey.ice)
        return (at, FloorHockey.mallet * camera.scale)
    }
    /// This animal has the far end from here, with the wall still up, in a new match. False in the middle of a point.
    @discardableResult
    public mutating func seatHockey(_ kind: String) -> Bool {
        guard hockey?.isUp == true, hockey!.kind != kind, let index = whoPlays(kind) else { return false }
        guard hockey!.match.seat(HockeyStyle.of(herd[index].kind)) else { return false }
        if let kind = hockey!.kind { hockey!.off = (kind, 1) }
        if let was = player { herd[was].highSpeed = 2 }
        (hockey!.kind, hockey!.on) = (herd[index].kind, 0)
        (herd[index].isSliding, herd[index].goesHome) = (false, false)
        return true
    }
    /// A call has come, or the phone is locked.
    public mutating func stopHockey() { hockey?.match.stop() }

    // MARK: - Under a hand

    private func rinkPoint(_ p: SIMD2<Float>) -> SIMD2<Double> {
        FloorHockey.point(camera.floor(at: p, in: frame, high: FloorHockey.ice), in: hockey!.match.rink)
    }
    /// The finger is here on the screen, and the mallet is ahead of it. `isFirst` for one that has just come down.
    public mutating func pointHockey(_ p: SIMD2<Float>, isFirst: Bool = false) {
        if hockey?.isUp == false { hockey!.finger = p }
        guard hockey?.isUp == true else { return }
        let at = rinkPoint(p - SIMD2(0, FloorHockey.ahead))
        let isAway = isFirst && (hockey!.match.shown.mine - at).length > 40
        if isAway { hockey!.match.place(at) } else { hockey!.match.point(at) }
    }
    public mutating func holdHockey(_ isDown: Bool) { hockey?.match.isHandDown = isDown }
    /// Whether a point of the screen is on the glass as it lies still, for a finger to put it back in its seat.
    public func takesGlass(at p: SIMD2<Float>) -> Bool {
        guard let hockey, hockey.isUp, hockey.match.isStill else { return false }
        return simd_distance(p, onScreen(crystal.at, high: FloorHockey.puck * 0.4)) < 30
    }
    public mutating func dragGlass(to p: SIMD2<Float>) {
        guard hockey?.isUp == true else { return }
        let on = camera.floor(at: p, in: frame, high: FloorHockey.ice)
        let most = hockey!.half - FloorHockey.puck
        (hockey!.glass, hockey!.isGlassHeld) = (simd_clamp(on, -most, most), true)
    }
    public mutating func letGoGlass() {
        guard let glass = hockey?.glass else { return }
        hockey!.isGlassHeld = false
        if simd_length(glass) < table.radius * 1.15 { leaveHockey() }
    }

    // MARK: - Time

    /// How much of an animal is there. While the wall is up only the one that plays is.
    public func presence(_ index: Int) -> Float {
        guard let hockey else { return herd[index].here * figures }
        let much = index == player ? hockey.on : hockey.off?.kind == herd[index].kind ? hockey.off!.much : figures
        return herd[index].here * much
    }
    /// The player's feet, on the mallet it plays with.
    func standsOnMallet(_ index: Int) -> Float? {
        guard let hockey, index == player || hockey.off?.kind == herd[index].kind else { return nil }
        let far = hockeyPose(.far)
        return max(0, far.at.z) + FloorShapes.malletHigh.stand * far.size * hockey.malleted
    }

    /// One frame of it. False once nothing moves.
    mutating func stepHockey(_ seconds: Float) -> Bool {
        var isBusy = false
        if hockey!.along < 1 || hockey!.isLeaving {
            isBusy = true
            hockey!.pass(seconds)
            if hockey!.isLeaving, hockey!.along <= 0 {
                endHockey()
                return true
            }
            let (e, from, to) = (hockey!.viewed, hockey!.kept.camera, hockey!.view)
            camera = FloorCamera(at: from.at + (to.at - from.at) * e, scale: from.scale * pow(to.scale / from.scale, e))
            if let finger = hockey!.finger, !hockey!.isLeaving {
                // It is under the finger already when the wall is up.
                let at = hockey!.view.floor(at: finger - SIMD2(0, FloorHockey.ahead), in: frame, high: FloorHockey.ice)
                hockey!.match.place(FloorHockey.point(at, in: hockey!.match.rink))
            }
        } else if hockey!.glass == nil {
            isBusy = hockey!.match.advance(Double(seconds))
        } else if !hockey!.isGlassHeld {
            isBusy = true
        }
        hear()
        putGlass(seconds)
        if var lit = hockey!.lit {
            isBusy = true
            lit.much -= seconds / 1.1
            hockey!.lit = lit.much > 0 ? lit : nil
        }
        if hockey!.on < 1 || hockey!.off != nil {
            isBusy = true
            hockey!.on = min(1, hockey!.on + seconds / 0.3)
            if let off = hockey!.off { hockey!.off = off.much > 0.03 ? (off.kind, off.much - seconds / 0.35) : nil }
        }
        let n = max(1, Int((seconds * 120).rounded(.up)))
        let dt = seconds / Float(n)
        for _ in 0..<n {
            isBusy = stepTurning(dt) || isBusy
            isBusy = stepBell(dt) || isBusy
            isBusy = stepLight(dt) || isBusy
            isBusy = stepPlayer(dt) || isBusy
        }
        let there: Float = hockey!.isLeaving && !hockey!.isCalm ? 1 - hockey!.walled : hockey!.isCalm ? 1 - hockey!.iced : 0
        if figures != there {
            isBusy = true
            figures = abs(figures - there) < 0.01 ? there : ease(figures, to: there, rate: 9, seconds)
        }
        return isBusy
    }
    /// The crystal is where the puck is.
    private mutating func putGlass(_ seconds: Float) {
        let now = hockey!
        let shown = now.match.shown.glass
        var at = FloorHockey.place(SIMD2(shown.x, shown.y), in: now.match.rink)
        if let glass = now.glass {
            if !now.isGlassHeld, !now.isLeaving {
                // Put down anywhere else it goes back where it lay.
                let next = glass + (at - glass) * (1 - exp(-seconds * 14))
                hockey!.glass = simd_distance(next, at) < 0.003 ? nil : next
                at = next
            } else {
                at = glass
            }
        }
        let e = now.viewed
        let was = crystal.at
        crystal.at = now.kept.at + (at - now.kept.at) * e
        crystal.high = now.kept.high * (1 - e) + (FloorHockey.ice + Float(shown.z / HockeyRink.perPlace)) * e
        crystal.speed = now.isUp ? (crystal.at - was) / max(seconds, 1e-4) : .zero
    }
    private mutating func hear() {
        for event in hockey!.match.takeEvents() {
            switch event {
            case .hit(let force, let side):
                told.append(.puck(Float(force), isMine: side == .near))
                if side == .far, let player, !isCalm { herd[player].squashSpeed = 1 + 2.4 * Float(force) }
            case .wall(let force, let side): told.append(.rink(Float(force), side: side))
            case .miss(let force): told.append(.post(Float(force)))
            case .goal(let side):
                told.append(.goal(isMine: side == .far))
                hockey!.lit = (side, 1)
                // It is glad of its own, and of all five a little more.
                if side == .near, let player { herd[player].highSpeed = hockey!.match.winner == .far ? 2.6 : 1.7 }
            case .over: told.append(.rink(0.2, side: 0))
            }
        }
    }
    /// Whoever plays goes where its mallet goes, and leans as that does.
    private mutating func stepPlayer(_ dt: Float) -> Bool {
        guard let player, let now = hockey else { return stepHerd(dt, shove: .zero) }
        let mallet = hockeyPose(.far)
        let was = herd[player].at
        let to = SIMD2(mallet.at.x, -mallet.at.y + mallet.size * 0.22)
        if now.kept.far != nil {
            // It is by the far mallet already, and gets up on that as it goes.
            let from = now.isLeaving ? SIMD2(0, -(FloorHockey.mallet * now.view.scale + 18)) : now.animalFrom
            herd[player].at = to + from / camera.scale * (1 - now.viewed)
        } else {
            herd[player].at = now.animalFrom + (to - now.animalFrom) * (now.isLeaving ? 1 : now.viewed)
        }
        let isBusy = stepHerd(dt, shove: .zero)
        guard now.isUp, !isCalm else { return isBusy }
        let lean = clamp((herd[player].at.x - was.x) / dt * 0.05, -0.22, 0.22)
        let next = ease(herd[player].lean, to: lean, rate: 9, dt)
        guard abs(next) > 0.002 || abs(lean) > 0.002 else { return isBusy }
        (herd[player].lean, herd[player].leanSpeed) = (next, 0)
        return true
    }
}
