// The reader's own face on the two keys, as a thing that can be moved until its answer has been sent. One owner of
// where it is: the finger while one is down, and otherwise one spring that starts from wherever the finger left it
// and at the finger's own speed. An answer goes to the server a moment after the face has come to rest, and is the
// server's from then on (PROTOCOL.md section 10): the face gives a little under a finger after that, and stays. All
// of it is numbers against a clock that is handed in, so every way a hand can move it is a test (VoteFaceTests).

import CrossyDesign
import Foundation
import Observation
import SwiftUI

/// The three places the face can rest, on one level, and how far it can be taken.
struct VoteFaceSeats: Equatable {
    let socket: CGPoint
    let keep: CGPoint
    let check: CGPoint
    let radius: CGFloat
    /// Half the socket's width: nearer the middle than this is the middle.
    let half: CGFloat
    /// Where the face's own middle can be.
    let bounds: CGRect
}

struct VoteFaceHold: Equatable {
    enum Rest: Equatable {
        case socket, keep, check
        var answer: Bool? { self == .socket ? nil : self == .check }
    }

    /// From when the face has come to rest until the answer is given. From letting go it is a second at the
    /// most: the face takes about a third of one to arrive.
    static let moment = 0.7
    /// How far a finger that came down beside the face goes before it is a slide and not a press.
    static let slop: CGFloat = 8
    /// The answer has to be on its way by then.
    static let margin = 0.35
    /// The seconds in which a face nobody has moved falls to Keep solving.
    static let last = 8.0
    /// How far ahead of itself a throw is taken to be going, and the speed under which it is no throw.
    static let ahead: CGFloat = 0.14
    static let slow: CGFloat = 120

    private(set) var seats: VoteFaceSeats
    private(set) var at: CGPoint
    private(set) var speed = CGVector.zero
    /// Where it rests, or is going.
    private(set) var rest = Rest.socket
    /// The answer that has been sent. It cannot be moved.
    private(set) var counted: Rest?
    /// The key a finger is down on without having moved.
    private(set) var pressed: Rest?
    /// When it came to rest somewhere that is not yet the answer.
    private(set) var restedAt: Double?
    private(set) var isFalling = false
    var end: Double?
    var isStill = false

    private struct Hand: Equatable {
        let from: CGPoint
        /// From the finger to the face. Kept, so that the face never jumps to the finger.
        var offset: CGVector
        let isOnFace: Bool
        var hasMoved = false
    }
    private var hand: Hand?
    private var goal: CGPoint
    private var response = Self.settle
    private var isOver = false
    private var last: Double?

    /// How far a sent answer gives under a finger.
    private static let give: CGFloat = 12
    private static let settle = 0.32
    private static let damping = 0.84
    private static let fall = 6.5

    init(_ seats: VoteFaceSeats, counted: Rest? = nil) {
        self.seats = seats
        self.counted = counted
        rest = counted ?? .socket
        at = Self.seat(rest, seats)
        goal = at
    }

    var isHeld: Bool { hand != nil }
    /// Something here has yet to happen by itself.
    var isMoving: Bool { hand == nil && (at != goal || restedAt != nil) }

    // MARK: - The finger

    mutating func down(_ p: CGPoint) {
        guard hand == nil, !isOver else { return }
        if counted != nil {
            hand = Hand(from: p, offset: .zero, isOnFace: true)
            return
        }
        let isOnFace = hypot(p.x - at.x, p.y - at.y) <= seats.radius + 10
        hand = Hand(from: p, offset: CGVector(dx: at.x - p.x, dy: at.y - p.y), isOnFace: isOnFace)
        speed = .zero
        // Taking hold of the face, or of anything here, stops an answer that was about to be given.
        restedAt = nil
        isFalling = false
        if !isOnFace { pressed = zone(p.x) }
    }

    mutating func move(_ p: CGPoint) {
        guard var now = hand else { return }
        if counted != nil {
            // Held where it is, and felt to be.
            at = CGPoint(
                x: goal.x + FingerGlide.rubber(p.x - now.from.x, Self.give),
                y: goal.y + FingerGlide.rubber(p.y - now.from.y, Self.give))
            return
        }
        if !now.isOnFace, !now.hasMoved {
            guard hypot(p.x - now.from.x, p.y - now.from.y) >= Self.slop else { return }
            // From here on it is one to one, and what the finger had already gone is not made up for.
            now.offset = CGVector(dx: at.x - p.x, dy: at.y - p.y)
            pressed = nil
        }
        now.hasMoved = true
        hand = now
        at = held(CGPoint(x: p.x + now.offset.dx, y: p.y + now.offset.dy))
    }

    mutating func up(_ p: CGPoint, speed thrown: CGVector) {
        guard let now = hand else { return }
        hand = nil
        pressed = nil
        guard counted == nil else { return }
        guard now.isOnFace || now.hasMoved else { return go(to: zone(p.x)) }
        speed = thrown
        let isThrown = abs(thrown.dx) > Self.slow
        go(to: zone(at.x + (isThrown ? thrown.dx * Self.ahead : 0)))
    }

    /// The system took the touch away: the face goes to whatever it is over.
    mutating func cancel() {
        guard let now = hand else { return }
        hand = nil
        pressed = nil
        guard counted == nil else { return }
        go(to: now.isOnFace || now.hasMoved ? zone(at.x) : rest)
    }

    /// By name, for a hand that does not see where the keys are.
    mutating func choose(_ check: Bool) { if counted == nil, !isOver { go(to: check ? .check : .keep) } }

    /// The answer the server has, which may have been given on another device. Nil for one that never arrived: the
    /// face is back between the keys, to be moved again.
    mutating func take(_ answer: Bool?) {
        hand = nil
        pressed = nil
        go(to: answer.map { $0 ? .check : .keep } ?? .socket)
        counted = answer == nil ? nil : rest
    }

    // MARK: - Where it is

    /// What is under the face's own middle. What is lit is what letting go would choose.
    func zone(_ x: CGFloat) -> Rest {
        if x < seats.socket.x - seats.half { return .keep }
        if x > seats.socket.x + seats.half { return .check }
        return .socket
    }

    /// How much of a key's own colour shows for the face over it, from 0 to 1: half at the socket's edge.
    func lit(_ key: Rest) -> Double {
        let over = key == .keep ? seats.socket.x - at.x : at.x - seats.socket.x
        let t = min(1, max(0, (over - seats.half * 0.55) / (seats.half * 0.9)))
        return max(Double(t * t * (3 - 2 * t)), pressed == key ? 0.8 : 0)
    }

    /// How far the answer on a key has gone in: 0 as the face lands, 1 once it is given.
    func sure(_ key: Rest, at now: Double) -> Double {
        if counted == key { return 1 }
        guard rest == key, let restedAt, hand == nil else { return 0 }
        return min(1, max(0, (now - restedAt) / Self.moment))
    }

    // MARK: - The clock

    /// The answer, the once it is to be given.
    mutating func tick(_ now: Double) -> Bool? {
        let dt = min(1 / 20, max(0, now - (last ?? now)))
        last = now
        if let end, !isOver, now >= end - Self.margin { return timeUp() }
        guard hand == nil else { return nil }
        if let end, counted == nil, rest == .socket, !isFalling, now >= end - (isStill ? Self.last / 2 : Self.last) {
            isFalling = true
            goal = seats.keep
            response = isStill ? 0.2 : Self.fall
        }
        walk(dt)
        guard rest.answer != nil, counted == nil else { return nil }
        if restedAt == nil {
            let far = hypot(at.x - goal.x, at.y - goal.y)
            if far < 3, hypot(speed.dx, speed.dy) < 60 { restedAt = now }
            return nil
        }
        guard let from = restedAt, now - from >= Self.moment else { return nil }
        return send()
    }

    /// The time is over. Whatever the face is over then is the answer, finger or no finger.
    private mutating func timeUp() -> Bool? {
        isOver = true
        if let now = hand, counted == nil {
            let over = now.isOnFace || now.hasMoved ? zone(at.x) : pressed ?? rest
            hand = nil
            pressed = nil
            go(to: over)
        }
        return rest.answer != nil && counted == nil ? send() : nil
    }

    private mutating func send() -> Bool? {
        restedAt = nil
        counted = rest
        return rest.answer
    }

    private mutating func go(to next: Rest) {
        rest = next
        goal = Self.seat(next, seats)
        response = Self.settle
        restedAt = nil
        isFalling = false
    }

    private mutating func walk(_ dt: Double) {
        guard at != goal, dt > 0 else { return }
        let steps = max(1, Int((dt * 480).rounded(.up)))
        let w = 2 * Double.pi / response
        let damping = isFalling || isStill ? 1 : Self.damping
        for _ in 0..<steps {
            let h = dt / Double(steps)
            speed.dx += CGFloat((-w * w * Double(at.x - goal.x) - 2 * damping * w * Double(speed.dx)) * h)
            speed.dy += CGFloat((-w * w * Double(at.y - goal.y) - 2 * damping * w * Double(speed.dy)) * h)
            at.x += speed.dx * CGFloat(h)
            at.y += speed.dy * CGFloat(h)
        }
        if hypot(at.x - goal.x, at.y - goal.y) < 0.25, hypot(speed.dx, speed.dy) < 3 { (at, speed) = (goal, .zero) }
    }

    /// One to one over the keys, and less and less past them.
    private func held(_ p: CGPoint) -> CGPoint {
        func within(_ x: CGFloat, _ low: CGFloat, _ high: CGFloat) -> CGFloat {
            x < low ? low + FingerGlide.rubber(x - low, 24) : x > high ? high + FingerGlide.rubber(x - high, 24) : x
        }
        return CGPoint(
            x: within(p.x, seats.bounds.minX, seats.bounds.maxX), y: within(p.y, seats.bounds.minY, seats.bounds.maxY))
    }

    private static func seat(_ rest: Rest, _ seats: VoteFaceSeats) -> CGPoint {
        switch rest {
        case .socket: seats.socket
        case .keep: seats.keep
        case .check: seats.check
        }
    }

    /// The keys are another size now: the text setting, or another phone.
    mutating func stand(on next: VoteFaceSeats) {
        guard next != seats else { return }
        seats = next
        goal = Self.seat(rest, next)
        if hand == nil { (at, speed) = (goal, .zero) }
    }
}

/// The same, against the screen's own clock.
@MainActor
@Observable
final class VoteFace {
    /// Read by what is drawn again for every frame, and by nothing else.
    private(set) var hold: VoteFaceHold? { didSet { note() } }
    /// The moment the last frame was drawn for.
    private(set) var now = 0.0
    @ObservationIgnored var onAnswer: (Bool) -> Void = { _ in }
    /// A finger tried to move an answer that has been sent.
    @ObservationIgnored var onTried: () -> Void = {}
    @ObservationIgnored private var running: Task<Void, Never>?
    @ObservationIgnored private var waking: Task<Void, Never>?

    private static func clock() -> Double { Date().timeIntervalSinceReferenceDate }

    /// Whether a hand, or an answer on its way, needs the keys to stay. Told only as it changes.
    private(set) var isBusy = false
    private(set) var isHeld = false

    private func note() {
        let held = hold?.isHeld ?? false
        let busy = hold.map { $0.isHeld || ($0.rest != .socket && $0.rest != $0.counted) } ?? false
        if held != isHeld { isHeld = held }
        if busy != isBusy { isBusy = busy }
    }

    func begin(counted: VoteFaceHold.Rest?, end: Date?) {
        running?.cancel()
        running = nil
        hold = hold.map { VoteFaceHold($0.seats, counted: counted) }
        first = counted
        until(end)
    }
    @ObservationIgnored private var first: VoteFaceHold.Rest?

    func until(_ end: Date?) {
        hold?.end = end?.timeIntervalSinceReferenceDate
        self.end = end
        waking?.cancel()
        guard let end else { return }
        waking = Task { [weak self] in
            let wait = end.timeIntervalSinceNow - VoteFaceHold.last
            if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
            if !Task.isCancelled { self?.run() }
        }
    }
    @ObservationIgnored private var end: Date?

    func stand(on seats: VoteFaceSeats, isStill: Bool) {
        if hold == nil {
            hold = VoteFaceHold(seats, counted: first)
            hold?.end = end?.timeIntervalSinceReferenceDate
        }
        hold?.stand(on: seats)
        hold?.isStill = isStill
    }

    func down(_ p: CGPoint) {
        hold?.down(p)
        if hold?.counted != nil { return onTried() }
        if isHeld { KeyHaptics.shared.tick() }
    }

    func move(_ p: CGPoint) {
        guard let before = hold else { return }
        hold?.move(p)
        // Over another key than a moment ago.
        if let now = hold, now.zone(now.at.x) != before.zone(before.at.x) { SolveHaptics.shared.play(.travelTick) }
    }

    func up(_ p: CGPoint, speed: CGVector) {
        hold?.up(p, speed: speed)
        run()
    }

    func cancel() {
        hold?.cancel()
        run()
    }

    func choose(_ check: Bool) {
        if hold?.counted != nil { return onTried() }
        // From the small pair nothing has been drawn yet, so there is nowhere for a face to be.
        guard hold != nil else { return onAnswer(check) }
        hold?.choose(check)
        run()
    }

    /// The answer the server has, or none.
    func take(_ answer: Bool?) {
        first = answer.map { $0 ? .check : .keep }
        hold?.take(answer)
        run()
    }

    /// The vote is over, whatever the finger is doing.
    func stop() {
        running?.cancel()
        running = nil
        until(nil)
        hold = hold.map { VoteFaceHold($0.seats, counted: $0.counted) }
        first = nil
    }

    private var needsFrames: Bool {
        guard let hold else { return false }
        let isLate = hold.end.map { Self.clock() > $0 - VoteFaceHold.last - 0.1 && Self.clock() < $0 + 0.2 } ?? false
        return hold.isMoving || isLate
    }

    private func run() {
        guard running == nil else { return }
        running = Task { @MainActor [weak self] in
            #if os(iOS)
                let ticker = FrameTicker()
                defer { ticker.stop() }
                for await _ in ticker.frames() {
                    guard !Task.isCancelled, let self, self.frame() else { break }
                }
            #else
                while !Task.isCancelled, let self, self.frame() {
                    try? await Task.sleep(for: .milliseconds(8))
                }
            #endif
            if !Task.isCancelled { self?.running = nil }
        }
    }

    private func frame() -> Bool {
        now = Self.clock()
        if let answer = hold?.tick(now) { onAnswer(answer) }
        return needsFrames
    }
}
