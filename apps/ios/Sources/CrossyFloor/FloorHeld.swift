// A puzzle taken up into the crystal. The slab leaves its place and the glass comes up to the reader with it. It
// is turned under a finger: one way over, to its back, and the other way takes its squares off again in the
// order they were placed. Pressed and kept pressed it gives, and that is the way into its room. Pure.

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
    /// It is on its way home.
    public internal(set) var isReleased = false
    /// How far it is turned to the right, and tipped toward the reader.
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
    static let over: Float = 0.8
    /// How far a finger turns it past its back, whose sheen is to be played with, and tips it either way; and the
    /// seconds its back takes to come up where it was not ready.
    static let past = Float(LongPlayer.numbers.hand.past)
    static let tips = Float(LongPlayer.numbers.hand.tips)
    static let comes = Float(LongPlayer.numbers.hand.comes)
    /// How far past flat it swings, after how many seconds, and how quickly it comes back.
    static let swings: (radians: Float, seconds: Float, homeHz: Float) = (16 * .pi / 180, 0.24, 1.8)
    mutating func swing() { if !isReleased { (arriving, arrivedFrom, isSwinging) = (0, turn, false) } }
    mutating func stopSwinging() { (arriving, isSwinging) = (nil, false) }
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
            held!.isReleased = false
            held!.swing()
            return
        }
        land(isQuiet: true)
        send(to: slab)
        takes = slab
    }
    public mutating func putBack() {
        takes = nil
        guard held != nil else { return }
        held!.isReleased = true
        held!.stopSwinging()
        held!.turnsTo = 0
        (held!.effort, held!.effortSpeed, held!.isPressed, held!.from) = (0, 0, false, nil)
        (held!.isPlayed, held!.alongTo) = (false, 1)
    }
    public mutating func turnOver() {
        guard held != nil, held!.isReleased == false else { return }
        held!.stopSwinging()
        held!.turnsTo = held!.turnsTo > 1 ? 0 : .pi
        told.append(.turns)
    }
    /// Into its room, as a press that was kept up would.
    public mutating func goThrough() {
        guard let slab = held?.slab, opens(slab), held?.isGoing == false else { return }
        (held!.isGoing, held!.isPressed, held!.from, held!.turnsTo) = (true, false, nil, 0)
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

    /// A finger comes down while a puzzle is up. Whether it is on the crystal.
    public mutating func pressHand(at p: SIMD2<Float>) -> Bool {
        guard held != nil, !held!.isReleased, !held!.isGoing else { return false }
        let hand = hand
        let isOn = simd_distance(p, hand.middle) < hand.radius * 1.06
        held!.from = isOn ? SIMD2(held!.turn, held!.tip) : nil
        if isOn { held!.stopSwinging() }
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
        held!.turn = clamp(from.x + far.x / (radius * 0.92), -FloorHeld.takes - 0.12, .pi + FloorHeld.past)
        held!.tip = clamp(from.y + far.y / (radius * 1.5), -FloorHeld.tips, FloorHeld.tips)
        (held!.turnSpeed, held!.tipSpeed) = (0, 0)
        held!.isPlayed = held!.turn < -0.04
        held!.alongTo = held!.isPlayed ? clamp(1 + (held!.turn + 0.04) / (FloorHeld.takes - 0.04), 0, 1) : 1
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
            if held!.turnsTo > 1 { return turnOver() }
            // It gives a little, to say that there is more.
            held!.effortSpeed += 8
            held!.effort = max(held!.effort, 0.03)
            return
        }
        guard wasOn else { return }
        let on = held!.turn + speed.x / hand.radius * 0.16
        let was = held!.turnsTo
        held!.turnsTo = held!.turn > 0 && on > FloorHeld.over + (was > 1 ? 1.2 : 0) ? .pi : 0
        if held!.turnsTo != was { told.append(.turns) }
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
        let to: Float = held!.isReleased ? 0 : 1
        var now = held!
        spring(&now.up, &now.upSpeed, to: to, hz: to > 0 ? 3 : 2.5, damp: isCalm ? 1 : to > 0 ? 0.78 : 0.72, dt)
        held = now
        if held!.isReleased, held!.up <= 0.001 {
            land(isQuiet: false)
            return true
        }
        if abs(held!.up - to) + abs(held!.upSpeed) > 0.003 { return true }
        (held!.up, held!.upSpeed) = (to, 0)
        return false
    }
    /// Home, once and hard.
    private mutating func land(isQuiet: Bool) {
        guard let was = held else { return }
        held = nil
        for index in herd.indices where herd[index].hasStoodAside {
            (herd[index].hasStoodAside, herd[index].goesHome) = (false, true)
        }
        guard !isQuiet else { return }
        let force = clamp(-was.upSpeed / 9, 0.2, 1)
        told.append(.lands(force))
        rock(was.slab, force: force)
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
        guard var now = held, now.from == nil || now.isGoing else { return false }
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
        if now.turn < 0, now.along < 1, now.turnsTo == 0, !now.isReleased {
            // It comes round as its squares come back.
            now.turn = min(now.turn + dt * 3, -(1 - now.along) * (FloorHeld.takes - 0.04) - 0.04)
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
        let full = facing * simd_quatf(angle: held.turn, axis: SIMD3(0, 1, 0)) * simd_quatf(angle: held.tip, axis: SIMD3(1, 0, 0))
        let turn = simd_slerp(low.turn, full, clamp(u, 0, 1))
        // In the hand it is turned about its middle, and not about its foot.
        let back = turn.act(SIMD3(0, 0, FloorShapes.crystalHigh * 0.42 * size * clamp(u, 0, 1)))
        return FloorPose(at: camera.eye(in: frame) + (ray - axes.near) * away - back, turn: turn, size: size)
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
    /// How much darker the floor is behind a puzzle in the hand.
    public var dim: Float { 0.42 * lifted }
}
