// A puzzle taken up into the crystal. The slab leaves its place and the glass comes up to the reader with it. It
// is turned under a finger: one way over, to its back, and from there on round or back again; and the other way
// takes its squares off in the order they were placed. Pressed and kept pressed it gives, and that is the way into its
// room. How it goes home is FloorHome's. The rules are design/crews/PUZZLE-IN-HAND.md's. Pure.

import CrossyLongPlayer
import Foundation
import simd

/// Where something is, which way round, and how large.
public struct FloorPose: Equatable, Sendable {
    public let at: SIMD3<Float>
    public let turn: simd_quatf
    public let size: Float
}

public struct FloorHeld: Sendable {
    public let slab: Int
    /// How far up it is: 0 in its place, 1 in the hand.
    public internal(set) var up: Float = 0
    var upSpeed: Float = 0
    /// It is on its way home, and how.
    public internal(set) var isReleased = false
    var home: FloorHome?
    /// How far it is turned to the right, and tipped toward the reader, whichever side that sees.
    public internal(set) var turn: Float = 0
    var turnSpeed: Float = 0
    var turnsTo: Float = 0
    var tip: Float = 0
    var tipSpeed: Float = 0
    /// Seconds into its swing past flat, which shows each time it comes up that it has another side; how it was turned
    /// when that began, and whether it is on its way back from it.
    var arriving: Float?
    var arrivedFrom: Float = 0
    var isSwinging = false
    /// How it was turned when a finger came down on it.
    var from: SIMD2<Float>?
    /// Where its squares are counted off from: flat, or a little to the left of that where it was taken with all of
    /// them on.
    var flat: Float = 0
    /// How far it has given under a press, 0 to 1.
    public internal(set) var effort: Float = 0
    var effortSpeed: Float = 0
    var isPressed = false
    /// How far two fingers have it given.
    var pinched: Float?
    var isStuck = false
    /// How far through it the reader has gone, into the room.
    public internal(set) var through: Float = 0
    var isGoing = false
    var hasOpened = false
    /// How much of the puzzle is filled in, and how far its colours have run together since.
    public internal(set) var along: Float = 1
    var alongTo: Float = 1
    public internal(set) var settled: Float = 1
    var isPlayed = false

    /// Somebody has its squares coming off or going on.
    public var isBeingPlayed: Bool { isPlayed }
    /// How far what is on its back has come up on the clay.
    public internal(set) var back: Float = 0

    /// Its back is to the reader.
    public var isOver: Bool { cos(turn) < 0 }

    /// How far it is turned for all of a puzzle's squares to be off, and past where it goes over.
    static let takes: Float = 1.05
    /// The furthest to the left of flat that its squares are counted off from.
    static let mostFlat: Float = 0.5
    static let over: Float = 0.8
    /// How far off its back it leaves that, either way. Nearer than this there is its sheen to be played with.
    static let leaves: Float = 1
    /// How much of a second a throw is worth of where it is going.
    static let throwsFor: Float = 0.16
    /// How far a finger tips it either way, and the seconds its back takes to come up where it was not ready.
    static let tips = Float(LongPlayer.numbers.hand.tips)
    static let comes = Float(LongPlayer.numbers.hand.comes)
    /// How far past flat it swings, after how many seconds, and how quickly it comes back.
    static let swings: (radians: Float, seconds: Float, homeHz: Float) = (16 * .pi / 180, 0.24, 1.8)
    mutating func swing() { if !isReleased { (arriving, arrivedFrom, isSwinging) = (0, turn, false) } }
    mutating func stopSwinging() { (arriving, isSwinging) = (nil, false) }
    /// It is at its back, or on its way there.
    var goesToBack: Bool { turnsTo > 1 }
    /// Its front next, by the shortest way from where it is and is going. The same turn is said by another number, so
    /// nothing is seen of that.
    mutating func faceFront() {
        let on = turn + turnSpeed * 0.05
        // A half turn either way is as short, and it goes back as it came.
        turn -= ((on / (2 * .pi)) - 0.001).rounded() * 2 * .pi
        turnsTo = 0
    }
    /// Seconds of pressing until it gives, and how far one that does not give goes.
    static let gives: Float = 0.8
    static let closed: Float = 0.4
}

extension FloorWorld {
    /// Where the crystal is in the hand, in points of the screen, and its radius there.
    public var hand: (middle: SIMD2<Float>, radius: Float) {
        let radius = min(frame.size.x * 0.46, (frame.size.y - frame.top - frame.bottom) * 0.36, 320)
        return (SIMD2(frame.size.x / 2, frame.top + (frame.size.y - frame.top - frame.bottom) * 0.42), radius * swell)
    }
    private var swell: Float {
        guard let held else { return 1 }
        let pushed = (1 - exp(-1.7 * held.effort)) / (1 - exp(-1.7))
        guard held.through > 0 else { return 1 + 0.16 * pushed }
        return (held.isGoing ? 1.16 : 1) * (1 + 2.6 * held.through * held.through)
    }
    /// How far up in the hand it is, never past.
    public var lifted: Float { clamp(held?.up ?? 0, 0, 1) }

    // MARK: - Up and home

    /// Whether this puzzle is in the hand, or on its way there.
    public func isUp(_ slab: Int) -> Bool { takes == slab || (held?.slab == slab && held?.isReleased == false) }

    /// The crystal goes to a puzzle and takes it up.
    public mutating func takeUp(_ slab: Int) {
        guard plan.slabs.indices.contains(slab), !isUp(slab) else { return }
        if held?.slab == slab {
            (held!.isReleased, held!.home) = (false, nil)
            // Still far round, it only comes home from there.
            if abs(held!.turn) < 0.35 { held!.swing() }
            return
        }
        land()
        send(to: slab)
        takes = slab
    }
    public mutating func putBack() {
        takes = nil
        guard held != nil, !held!.isReleased else { return }
        held!.isReleased = true
        held!.stopSwinging()
        held!.faceFront()
        (held!.effortSpeed, held!.isPressed, held!.pinched, held!.from) = (0, false, nil, nil)
        (held!.isPlayed, held!.alongTo) = (false, 1)
        held!.home = FloorHome(held!)
    }
    public mutating func turnOver() {
        guard held != nil, held!.isReleased == false else { return }
        held!.stopSwinging()
        held!.turnsTo = held!.goesToBack ? 0 : .pi
        told.append(.turns)
    }
    /// Into its room, as a press that was kept up would.
    public mutating func goThrough() {
        guard let slab = held?.slab, opens(slab), held?.isGoing == false else { return }
        (held!.isGoing, held!.isPressed, held!.from) = (true, false, nil)
        held!.faceFront()
        told.append(.gives)
    }
    /// The reader is back from the room.
    public mutating func comeBack() {
        guard held != nil else { return }
        (held!.isGoing, held!.hasOpened) = (false, false)
        (held!.effort, held!.effortSpeed) = (0, 0)
    }
    /// The puzzle whose room is to be opened, once.
    public mutating func takeOpened() -> Int? {
        guard held?.isGoing == true, held!.through > 0.7, !held!.hasOpened else { return nil }
        held!.hasOpened = true
        return held!.slab
    }
    private func opens(_ slab: Int) -> Bool { canOpen.indices.contains(slab) && canOpen[slab] }

    // MARK: - Under a finger

    /// Whether a point of the screen is on a puzzle that is on its way home, for a finger to catch it.
    public func isFalling(at p: SIMD2<Float>) -> Bool {
        guard held?.isReleased == true else { return false }
        let pose = crystalPose
        let middle = pose.turn.act(SIMD3(0, 0, FloorShapes.crystalHigh * 0.42 * pose.size))
        let seen = camera.see(pose.at + middle, in: frame)
        return simd_distance(p, seen.at) < max(34, pose.size * seen.scale * 1.06)
    }

    /// A finger comes down while a puzzle is up. Whether it is on the crystal.
    public mutating func pressHand(at p: SIMD2<Float>) -> Bool {
        guard held != nil, !held!.isReleased, !held!.isGoing else { return false }
        let hand = hand
        let isOn = simd_distance(p, hand.middle) < hand.radius * 1.06
        // On its way on round, with all of its squares, it is still the far side that the finger has.
        if isOn, held!.along == 1, held!.turn < -FloorHeld.mostFlat { held!.turn += 2 * .pi }
        held!.from = isOn ? SIMD2(held!.turn, held!.tip) : nil
        if isOn { held!.stopSwinging() }
        held!.flat = held!.along == 1 ? min(0, max(-FloorHeld.mostFlat, held!.turn)) : 0
        // Its back has only words on it, and does not give.
        held!.isPressed = isOn && !held!.isOver
        return isOn
    }
    /// The finger has gone so far from where it came down.
    public mutating func turnHand(by far: SIMD2<Float>) {
        guard let from = held?.from else { return }
        let radius = hand.radius
        held!.isPressed = false
        // Its skin goes with the finger.
        let flat = held!.flat
        held!.turn = clamp(from.x + far.x / (radius * 0.92), flat - FloorHeld.takes - 0.12, 2 * .pi)
        held!.tip = clamp(from.y + far.y / (radius * 1.5), -FloorHeld.tips, FloorHeld.tips)
        (held!.turnSpeed, held!.tipSpeed) = (0, 0)
        let off = flat - 0.04 - held!.turn
        held!.isPlayed = off > 0
        held!.alongTo = clamp(1 - max(0, off) / (FloorHeld.takes - 0.04), 0, 1)
    }
    /// Two fingers come apart on it, by this many times: further is into its room, and together is home.
    public mutating func pinchHand(by times: Float) {
        guard held != nil, !held!.isGoing, !held!.isReleased else { return }
        if times < 0.8 { return putBack() }
        held!.from = nil
        held!.isPressed = false
        held!.pinched = clamp(log(times) / log(1.7), 0, 1)
    }
    public mutating func letGoPinch() { held?.pinched = nil }
    /// So much of the puzzle filled in, for somebody who sets it and does not turn it. Nil lets the rest come.
    public mutating func play(to share: Float?) {
        guard held != nil, !held!.isReleased else { return }
        held!.isPlayed = share != nil
        held!.alongTo = clamp(share ?? 1, 0, 1)
    }

    /// The finger is up, having gone at so many points a second.
    public mutating func letGoHand(speed: SIMD2<Float>, wasTap: Bool) {
        guard held != nil, !held!.isGoing, !held!.isReleased else { return }
        held!.isPressed = false
        let wasOn = held!.from != nil
        held!.from = nil
        if wasTap {
            guard wasOn else { return putBack() }
            if held!.goesToBack { return turnOver() }
            // It gives a little, to say that there is more.
            held!.effortSpeed += 8
            held!.effort = max(held!.effort, 0.03)
            return
        }
        guard wasOn else { return }
        let on = held!.turn + speed.x / hand.radius * FloorHeld.throwsFor
        let wasAtBack = held!.goesToBack
        if !held!.isPlayed {
            held!.turnSpeed = clamp(speed.x / (hand.radius * 0.92), -14, 14)
            held!.tipSpeed = clamp(speed.y / (hand.radius * 1.5), -8, 8)
        }
        let leaves = wasAtBack ? .pi - FloorHeld.leaves : FloorHeld.over
        if on > .pi + FloorHeld.leaves {
            // On round, and it is the front that comes next.
            held!.turn -= 2 * .pi
            held!.turnsTo = 0
        } else {
            held!.turnsTo = held!.turn > 0 && on > leaves ? .pi : 0
        }
        if held!.goesToBack != wasAtBack { told.append(.turns) }
        (held!.isPlayed, held!.alongTo) = (false, 1)
    }

    // MARK: - Time

    mutating func stepHeld(_ dt: Float) -> Bool {
        if let slab = takes, simd_distance(crystal.at, plan.slabs[slab].middle) < (isCalm ? 0.02 : 0.3) { lift(slab) }
        guard held != nil else { return false }
        let isPressed = push(dt)
        var isBusy = go(dt)
        isBusy = swing(dt) || isBusy
        isBusy = play(dt) || isBusy
        isBusy = comeUp(dt) || isBusy
        isBusy = isPressed || isBusy
        return rise(dt) || isBusy
    }

    private mutating func lift(_ slab: Int) {
        takes = nil
        held = FloorHeld(slab: slab)
        held!.swing()
        told.append(.lifts)
        if rider != nil { leaveRider(speed: .zero, goesHome: true) }
        // Whoever stands on it steps off first.
        for index in herd.indices where plan.slab(at: herd[index].at) == slab {
            let way = herd[index].at - plan.slabs[slab].middle
            let far = simd_length(way)
            herd[index].speed = (far > 0.01 ? way / far : SIMD2(1, 0)) * (2 + simd_length(plan.slabs[slab].size))
            herd[index].isSliding = true
            herd[index].goesHome = false
            herd[index].hasStoodAside = true
            herd[index].highSpeed = max(herd[index].highSpeed, 1.2)
        }
    }

    private mutating func rise(_ dt: Float) -> Bool {
        if held!.home != nil { return goHome(dt) }
        var now = held!
        spring(&now.up, &now.upSpeed, to: 1, hz: 3, damp: isCalm ? 1 : 0.78, dt)
        held = now
        if abs(held!.up - 1) + abs(held!.upSpeed) > 0.003 { return true }
        (held!.up, held!.upSpeed) = (1, 0)
        return false
    }
    /// One movement: down, flat, whole and no larger than it was, all by one clock (FloorHome).
    private mutating func goHome(_ dt: Float) -> Bool {
        var now = held!
        var home = now.home!
        let isHome = home.step(dt, &now, isCalm: isCalm)
        let touches = !home.hasTouched && now.up < FloorHome.touches
        if touches { home.hasTouched = true }
        now.home = home
        held = now
        // It is heard and felt as it touches, which is before the last hair of the way.
        if touches { told.append(.lands(FloorHome.softly)) }
        if isHome { land() }
        return true
    }
    /// At once, with nothing seen of the way.
    mutating func putDown() { land() }
    /// It lies where it lay, and the crystal stands on it.
    private mutating func land() {
        guard let was = held else { return }
        held = nil
        for index in herd.indices where herd[index].hasStoodAside {
            (herd[index].hasStoodAside, herd[index].goesHome) = (false, true)
        }
        under = was.slab
    }

    private mutating func push(_ dt: Float) -> Bool {
        let most: Float = opens(held!.slab) ? 1 : FloorHeld.closed
        if held!.isGoing || held!.isReleased { return false }
        if let pinched = held!.pinched {
            (held!.effort, held!.effortSpeed) = (min(most, pinched), 0)
        } else if held!.isPressed {
            held!.effortSpeed = 0
            held!.effort = min(most, held!.effort + dt / FloorHeld.gives)
        } else {
            var now = held!
            spring(&now.effort, &now.effortSpeed, to: 0, hz: 2.5, damp: isCalm ? 1 : 0.6, dt)
            held = now
            if held!.effort < 0 { (held!.effort, held!.effortSpeed) = (0, 0) }
            held!.effort = min(0.75 * most, held!.effort)
            if held!.effort < 0.002, abs(held!.effortSpeed) < 0.02 { (held!.effort, held!.effortSpeed) = (0, 0) }
        }
        let isStuck = most < 1 && (held!.isPressed || held!.pinched != nil) && held!.effort >= most
        if isStuck, !held!.isStuck { told.append(.stuck) }
        held!.isStuck = isStuck
        if held!.effort >= 1 { goThrough() }
        return held!.effort > 0 && !isStuck && held!.pinched == nil
    }
    private mutating func go(_ dt: Float) -> Bool {
        let to: Float = held!.isGoing ? 1 : 0
        guard held!.through != to else { return false }
        let step = dt * (held!.isGoing ? 2.1 : 2.5)
        held!.through = isCalm ? to : clamp(held!.through + (to > 0 ? step : -step), 0, 1)
        return true
    }
    private mutating func swing(_ dt: Float) -> Bool {
        guard var now = held, now.home == nil, now.from == nil || now.isGoing else { return false }
        defer { held = now }
        if let time = now.arriving, !isCalm {
            let along = min(1, (time + dt) / FloorHeld.swings.seconds)
            let was = now.turn
            now.turn = mix(now.arrivedFrom, FloorHeld.swings.radians, swept(along))
            now.turnSpeed = along < 1 ? (now.turn - was) / dt : 0
            (now.arriving, now.isSwinging) = (along < 1 ? time + dt : nil, along == 1)
            return true
        }
        now.arriving = nil
        if now.turn < now.flat, now.along < 1, now.turnsTo == 0 {
            // It comes round as its squares come back.
            now.turn = min(now.turn + dt * 3, now.flat - (1 - now.along) * (FloorHeld.takes - 0.04) - 0.04)
            now.turnSpeed = 0
        } else {
            let hz: Float = now.isSwinging ? FloorHeld.swings.homeHz : 1.5
            spring(&now.turn, &now.turnSpeed, to: now.turnsTo, hz: hz, damp: isCalm ? 1 : 0.62, dt)
        }
        spring(&now.tip, &now.tipSpeed, to: 0, hz: 1.6, damp: isCalm ? 1 : 0.5, dt)
        let left = abs(now.turnSpeed) + abs(now.tipSpeed) + abs(now.turn - now.turnsTo) + abs(now.tip)
        if left > 0.005 { return true }
        (now.turn, now.turnSpeed, now.tip, now.tipSpeed, now.isSwinging) = (now.turnsTo, 0, 0, 0, false)
        return false
    }
    /// What is on its back comes up on the clay, where it was not ready before that was seen.
    private mutating func comeUp(_ dt: Float) -> Bool {
        let to: Float = backReady == held!.slab ? 1 : 0
        guard held!.back != to else { return false }
        let isSeen = held!.isOver && !isCalm && to > 0
        held!.back = isSeen ? min(1, held!.back + dt / FloorHeld.comes) : to
        return true
    }
    private mutating func play(_ dt: Float) -> Bool {
        if held!.home != nil { return true }
        if held!.isPlayed {
            let isBusy = abs(held!.alongTo - held!.along) > 0.001 || held!.settled > 0.001
            held!.along = ease(held!.along, to: held!.alongTo, rate: 26, dt)
            held!.settled = isBusy ? ease(held!.settled, to: 0, rate: 16, dt) : 0
            return isBusy
        }
        if held!.along < 1 {
            // Quick at first and slower near the end, as somebody solving is not.
            held!.along = min(1, held!.along + dt * (isCalm ? 9 : 0.7 + (1 - held!.along) * 1.6))
            return true
        }
        guard held!.settled < 1 else { return false }
        held!.settled = min(1, held!.settled + dt * 2.4)
        return true
    }

    // MARK: - Where it is

    /// The crystal as it stands on the floor or is held, a puzzle in it or not.
    public var crystalPose: FloorPose {
        let low = FloorPose(
            at: SIMD3(crystal.at.x, -crystal.at.y, crystal.high + 0.004), turn: simd_quatf(ix: 0, iy: 0, iz: 0, r: 1),
            size: crystalSize)
        guard let held, held.up > 0.001 else { return low }
        let (u, hand) = (min(1.06, held.up), hand)
        let from = camera.see(low.at, in: frame)
        let axes = FloorCamera.axes
        let seen = from.at + (hand.middle - from.at) * u
        // Nearer the reader, though no larger for that: its size is told in points.
        let away = simd_dot(camera.eye(in: frame) - low.at, axes.near) * mix(1, 0.55, clamp(u, 0, 1))
        let focal = frame.focal
        let ray = axes.right * ((seen.x - frame.size.x / 2) / focal) - axes.up * ((seen.y - frame.size.y / 2) / focal)
        let size = mix(low.size * from.scale, hand.radius, u) * away / focal
        let facing = simd_quatf(simd_float3x3(columns: (axes.right, axes.up, axes.near)))
        // Turned about its own upright, and then tipped about the reader's level line, so that it tips the way the finger
        // goes whichever side is seen.
        let own = simd_quatf(angle: held.tip, axis: SIMD3(1, 0, 0)) * simd_quatf(angle: held.turn, axis: SIMD3(0, 1, 0))
        let turn = simd_slerp(low.turn, facing, clamp(u, 0, 1)) * own
        // In the hand it is turned about its middle, and not about its foot.
        let back = turn.act(SIMD3(0, 0, FloorShapes.crystalHigh * 0.42 * size * clamp(u, 0, 1)))
        return FloorPose(at: camera.eye(in: frame) + (ray - axes.near) * away - back, turn: turn, size: size)
    }
    /// How much of the puzzle is in the glass, 0 to 1. It is the same thing on the crystal's foot as under it, so one
    /// comes for the other as it leaves the floor and nothing is seen to change.
    public var inGlass: Float { smooth(0, 0.06, held?.up ?? 0) }
    /// Half the longer side of its front as that stands on the crystal's foot, in the crystal's radii: its own size as it
    /// leaves the floor, and in the hand as much as goes on the foot.
    public var frontHalf: Float {
        guard let held, held.up < 1 else { return Self.inHand }
        let size = plan.slabs[held.slab].size
        // On the screen it goes evenly from the one to the other, as the glass round it does.
        let scale = camera.see(SIMD3(crystal.at.x, -crystal.at.y, crystal.high), in: frame).scale
        let own = max(size.x, size.y) / 2 * scale
        let glass = mix(crystalSize * scale, hand.radius, held.up)
        return mix(own, Self.inHand * hand.radius, held.up) / glass
    }
    /// The same in the hand.
    public static let inHand = Float(LongPlayer.numbers.held.half * LongPlayer.numbers.held.shows)

    /// Where a puzzle is and how it lies, on the floor or on the crystal's foot; how large, over its own size; and how
    /// much of its shade is on the floor.
    public func lying(_ index: Int) -> (at: SIMD3<Float>, turn: simd_quatf, size: Float, shade: Float) {
        let (slab, own) = (plan.slabs[index], turn(of: index))
        let up = rocking[index].sink
        guard let held, held.slab == index else { return (SIMD3(slab.middle.x, -slab.middle.y, up), own, 1, 1) }
        let pose = crystalPose
        let size = 2 * frontHalf * pose.size / max(slab.size.x, slab.size.y)
        // As it was set by hand on the floor, and square in the crystal.
        let turn = pose.turn * simd_slerp(own, simd_quatf(ix: 0, iy: 0, iz: 0, r: 1), smooth(0, 0.3, held.up))
        let foot = pose.at - turn.act(SIMD3(0, 0, 0.004))
        return (foot, turn, size, 1 - smooth(0, 0.3, held.up))
    }

    /// Half the sides of its back as that lies on the crystal's foot, in the crystal's radii: at rest as large on the
    /// screen as the front is through the glass, and coming to that by the angle of the turn alone.
    public var backHalf: SIMD2<Float> {
        guard let held else { return .zero }
        let size = plan.slabs[held.slab].size
        let sides = LongPlayer.sides(rows: Double(size.y), cols: Double(size.x))
        let half = LongPlayer.heldHalf(sides, eye: Double(frame.focal / hand.radius), turn: Double(held.turn))
        return SIMD2(Float(half.wide), Float(half.tall))
    }
    /// Where its corners are on the screen.
    public var backCorners: [SIMD2<Float>] {
        let (pose, half) = (crystalPose, backHalf)
        return [SIMD2<Float>(-1, -1), SIMD2(1, -1), SIMD2(1, 1), SIMD2(-1, 1)].map { corner in
            let on = pose.turn.act(SIMD3(corner * half, 0)) * pose.size
            return camera.see(pose.at + on, in: frame).at
        }
    }
    /// The crystal's light behind the puzzle it holds: how strong, and where that is brightest, across and down.
    public var behind: SIMD3<Float> {
        guard let held else { return .zero }
        return SIMD3(
            smooth(0.15, 0.8, held.up) * (isDark ? 0.92 : 0.72) * lamp, clamp(0.5 - sin(held.turn) * 0.62, 0.02, 0.98),
            clamp(0.47 - sin(held.tip) * 0.7, 0.05, 0.95))
    }
    /// How much darker the floor is behind a puzzle in the hand, and while only one month has the light.
    public var dim: Float { 1 - (1 - 0.42 * lifted) * rings.ground(isDark) }
}
