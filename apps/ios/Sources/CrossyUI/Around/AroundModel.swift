// Stepping back from the board (PROTOCOL.md section 12g for the colours). The board gets smaller where it
// is and everyone in the room stands round it, each in their colour. Nothing else in the room moves: the
// clue, your square and the keys stay where they are, so the next letter goes where you can see.
//
// There by the faces in the bar, or a pinch past the whole board. Back by either of those, a press on the
// board or beside everybody, or anything that acts on the puzzle. The twin of
// apps/web/src/around/useStepBack.tsx. The motion is AroundMotion's; this runs its clock and says who.
//
// The screen reads `isOpen`, `isShown` and `picked`. Only the board reads `motion` and `light`, which
// change a frame at a time, so nothing else in the room renders for them, and only the free colours read
// `fan`, so the board is not drawn again while they move.

import CrossyDesign
import Foundation
import Observation
import SwiftUI

/// Somebody, or a free colour, round the board.
struct AroundOne: Equatable, Sendable, Identifiable {
    let id: String
    let stands: AroundPicture.Stands

    /// A free colour's own place: the ids of people are never this.
    static func free(_ index: Int) -> AroundOne { AroundOne(id: "free \(index)", stands: .free(index)) }
}

@MainActor
@Observable
final class AroundModel {
    private(set) var isOpen = false
    /// As it was when a pinch took hold.
    @ObservationIgnored private var wasOpen = false
    /// Longer than `isOpen`: until the board is back at its size.
    private(set) var isShown = false
    /// Whose place is pressed.
    private(set) var picked: String?
    /// Everybody round the board who has a place there, the reader first, and then the free colours.
    private(set) var standing: [AroundOne] = []
    /// The free colours in the order they stand in, and where. Known before they are asked for, and there
    /// until they have gone back.
    private(set) var free: [Int] = []
    private(set) var colours: [AroundPlaces.Colour] = []
    private(set) var motion = AroundMotion()
    private(set) var fan = AroundFan()
    private(set) var light = AroundLight()

    /// How the board stands stepped back; nil where there is too little room, or too many people.
    var back: AroundBack? {
        didSet { if back == nil, isShown { drop() } }
    }
    /// The board and the room round it have been measured, so that no `back` means no room.
    private(set) var isMeasured = false

    @ObservationIgnored var reduceMotion = false
    /// The board has settled away from a person's own press or pinch.
    @ObservationIgnored var onSettledAway: () -> Void = {}
    /// Before stepping back: write down what is half typed.
    @ObservationIgnored var leave: () -> Void = {}

    @ObservationIgnored private let clock: () -> Double
    @ObservationIgnored private let runs: Bool
    @ObservationIgnored private var running: Task<Void, Never>?
    @ObservationIgnored private var looking: Task<Void, Never>?
    /// The next arrival away is to be felt.
    @ObservationIgnored private var isFelt = false

    /// `runs` false leaves the clock to the tests.
    init(clock: @escaping () -> Double = { Date().timeIntervalSinceReferenceDate }, runs: Bool = true) {
        self.clock = clock
        self.runs = runs
    }

    var people: [AroundOne] { standing.filter { !$0.stands.isFree } }
    /// The people in the room. An outline is nobody's company.
    var here: Int { people.filter { $0.stands != .toCome }.count }
    /// Alone too: only a room that opens this way by itself wants somebody else there (`AroundOpening`).
    var canStep: Bool { back != nil && here > 0 }

    /// The reader's own place is pressed, and there are colours to change to.
    var offers: Bool { isOpen && picked != nil && picked == standing.first?.id && !free.isEmpty }

    // MARK: - Who stands there

    /// The board as it lies in its band, for everybody there is, the ones still to come among them. They have
    /// a place in the order they are given, as far as places go.
    func measure(board: CGRect, room: CGRect, people: [AroundOne], free: [Int]) {
        let toCome = people.filter { $0.stands == .toCome }
        let here = people.count - toCome.count
        let outlines = AroundPlaces.outlines(board: board, room: room, people: here, toCome: toCome.count)
        let next = AroundPlaces.stepBack(board: board, room: room, people: here + outlines)
        if next != back { back = next }
        isMeasured = true
        let without = Set(toCome.dropFirst(outlines).map(\.id))
        stand(people.filter { !without.contains($0.id) }, free: free)
    }

    func stand(_ people: [AroundOne], free: [Int]) {
        let at = AroundPlaces.places(people.map(\.id))
        let next = people + free.indices.map(AroundOne.free)
        if next != standing { standing = next }
        if free != self.free { self.free = free }
        let spots = back.map { AroundPlaces.colours(free.count, between: people.compactMap { at[$0.id] }, $0) } ?? []
        if spots != colours { colours = spots }
        var walks = at
        for (i, spot) in spots.enumerated() { walks[AroundOne.free(i).id] = spot.walk }
        // Under the board nobody is seen walking.
        motion.stand(walks, unseen: fan.isIn ? Set(spots.indices.map { AroundOne.free($0).id }) : [])
        if let picked, !people.contains(where: { $0.id == picked }) { self.picked = nil }
        if isShown, !canStep { drop() }
        turnColours()
    }

    /// Out while the reader's own place is pressed, and back under the board as it is let go of.
    private func turnColours() {
        var next = fan
        next.go(out: offers, still: reduceMotion)
        if next != fan { fan = next }
        if isShown { run() }
    }

    // MARK: - There and back

    /// The faces in the bar.
    func toggle() { isOpen ? close() : step() }

    /// Step back. A room does by itself as it opens (`felt` false), and that is not a person's own.
    func step(felt: Bool = true) {
        looking?.cancel()
        guard canStep, !isOpen else { return }
        leave()
        isFelt = felt
        isShown = true
        isOpen = true
        motion.go(toBoard: false, still: reduceMotion, at: clock())
        run()
    }

    /// Back at the board. Whatever acts on the puzzle does this.
    func close() {
        guard isOpen else { return }
        looking?.cancel()
        picked = nil
        isOpen = false
        motion.go(toBoard: true, still: reduceMotion, at: clock())
        turnColours()
    }

    /// The board as it was, at once: a finish is a finish on that board.
    func drop() {
        looking?.cancel()
        running?.cancel()
        running = nil
        isOpen = false
        isShown = false
        picked = nil
        motion.stop()
        fan.stop()
        light = AroundLight()
    }

    /// How a room opens: a look round, or until whoever started it does something.
    func open(_ how: AroundOpening) {
        guard how == .look || how == .wait else { return }
        step(felt: false)
        guard how == .look, isOpen else { return }
        looking = Task { [weak self] in
            try? await Task.sleep(for: .seconds(AroundOpening.lookSeconds))
            if !Task.isCancelled { self?.close() }
        }
    }

    // MARK: - A press on somebody

    func pick(_ id: String?) {
        looking?.cancel()
        guard isOpen else { return }
        picked = picked == id ? nil : id
        turnColours()
    }

    /// Whoever is lit on a finished board already, by their part of what everyone was like. Somebody with
    /// no place round it is nobody here.
    func show(_ id: String?) {
        guard isOpen else { return }
        let next = id.flatMap { id in people.contains { $0.id == id } ? id : nil }
        guard next != picked else { return }
        picked = next
        turnColours()
    }

    /// One person's squares, lit on the board. Nil puts everyone else's back.
    func lit(_ lit: AroundLit?) {
        light.show(lit, at: clock())
        run()
    }

    // MARK: - A pinch over the board

    /// Whether a pinch that begins now is this view's. Larger is a zoom at the board, and a board zoomed in
    /// stops at its whole self first; on its way it can be taken either way.
    func takesPinch(smaller: Bool, fromWholeBoard: Bool) -> Bool {
        guard canStep else { return false }
        if isShown { return motion.isAway ? !smaller : true }
        return smaller && fromWholeBoard
    }

    func hold(ratio: Double) {
        looking?.cancel()
        if !isShown {
            leave()
            isShown = true
        }
        isFelt = false
        wasOpen = isOpen
        motion.hold(ratio: ratio, at: clock())
        run()
    }

    func pinch(_ scale: Double) {
        let isBack = motion.pinch(scale, at: clock())
        guard isBack != isOpen else { return }
        isOpen = isBack
        if !isBack { picked = nil }
        turnColours()
    }

    /// The fingers did not mean it: everybody goes back to where the pinch had them from.
    func takeBack() {
        guard motion.isHeld else { return }
        _ = motion.release(at: clock())
        isOpen = wasOpen
        if !isOpen { picked = nil }
        motion.go(toBoard: !isOpen, still: reduceMotion, at: clock())
        turnColours()
    }

    /// The fingers are up. Said twice where one of them lifts first, and once is enough.
    func release() {
        guard motion.isHeld else { return }
        let isBack = motion.release(at: clock())
        isOpen = isBack
        if !isBack { picked = nil }
        isFelt = isBack
        motion.go(toBoard: !isBack, still: reduceMotion, at: clock())
        turnColours()
    }

    // MARK: - The clock

    /// One frame. False once nothing moves.
    @discardableResult
    func tick() -> Bool {
        let now = clock()
        // Each is written only as it moves: whoever reads one is not drawn again for another.
        func advance<T: Equatable>(_ path: ReferenceWritableKeyPath<AroundModel, T>, _ on: (inout T) -> Bool) -> Bool {
            var next = self[keyPath: path]
            let moves = on(&next)
            if next != self[keyPath: path] { self[keyPath: path] = next }
            return moves
        }
        let moves = advance(\.motion) { $0.step(to: now) }
        let fades = advance(\.light) { $0.step(to: now) }
        let fans = advance(\.fan) { $0.step(to: now, depth: motion.depth) }
        if motion.isAway, isFelt {
            isFelt = false
            onSettledAway()
        }
        if motion.isAtBoard, fan.isIn, !isOpen, isShown { isShown = false }
        return moves || fades || fans
    }

    private func run() {
        guard runs, running == nil else { return }
        running = Task { @MainActor [weak self] in
            #if os(iOS)
                let ticker = FrameTicker()
                defer { ticker.stop() }
                for await _ in ticker.frames() {
                    guard !Task.isCancelled, let self, self.tick() else { break }
                }
            #else
                while !Task.isCancelled, let self, self.tick() {
                    try? await Task.sleep(for: .milliseconds(8))
                }
            #endif
            if !Task.isCancelled { self?.running = nil }
        }
    }
}

// MARK: - How a room opens

/// A room with somebody else in it opens stepped back, once: for as long as a look round takes, and for
/// whoever has just started the puzzle, until their first press or letter. Never a finished one
/// (apps/web/src/LiveApp.tsx, `opens`).
enum AroundOpening: Equatable {
    case look, wait, never
    /// The room has not said who is here, or something stands over the board: ask again.
    case notYet

    static let lookSeconds = 1.8

    static func of(
        isLive: Bool, isClear: Bool, isOver: Bool, canStep: Bool, hasCompany: Bool, hasLooked: Bool,
        isHost: Bool, hasStarted: Bool, isAllowed: Bool
    ) -> AroundOpening {
        if isOver { return .never }
        guard isLive, isClear else { return .notYet }
        guard isAllowed, canStep, hasCompany, !hasLooked else { return .never }
        return isHost && !hasStarted ? .wait : .look
    }
}

/// Which rooms this phone has looked round already since the app was opened. Coming back to a room is not
/// arriving, so it does not play again.
@MainActor
enum AroundLooked {
    private static var rooms: Set<String> = []
    static func has(_ room: String) -> Bool { rooms.contains(room) }
    static func set(_ room: String) { rooms.insert(room) }
}

// MARK: - One person's squares

/// The squares somebody filled and the one their cursor is on, in their colour.
struct AroundLit: Equatable, Sendable {
    let userId: String
    let cells: Set<Int>
    let fill: CrossyDesign.RGBColor
    let ink: CrossyDesign.RGBColor

    init(userId: String, cells: Set<Int>, color: CrossyDesign.RGBColor, ground: GridGround) {
        self.userId = userId
        self.cells = cells
        (fill, ink) = Self.paint(color, on: ground)
    }

    /// A wash under the room's ink by day. The night's colours are light, so by night it is near solid
    /// under a dark ink.
    static func paint(_ color: CrossyDesign.RGBColor, on ground: GridGround)
        -> (fill: CrossyDesign.RGBColor, ink: CrossyDesign.RGBColor)
    {
        (
            ground.board.cell.mixed(toward: color, amount: ground.isDark ? 0.88 : 0.62),
            ground.isDark ? Ground.studio.ink : ground.tokens.ink
        )
    }
}

/// How far that light has come up: their colour over their squares, and everything else stepping back.
struct AroundLight: Equatable, Sendable {
    /// What is lit, or was until it has gone.
    private(set) var lit: AroundLit?
    private(set) var coat = 0.0
    /// How far every other letter and cursor has stepped back.
    private(set) var dim = 0.0
    private var isOn = false
    private var last: Double?

    static let seconds = 0.22
    /// What is left of a letter that steps back.
    static let rest = 0.28

    mutating func show(_ next: AroundLit?, at now: Double) {
        isOn = next != nil
        guard let next else { return }
        // Another person's comes up afresh; what stands back stays back.
        if next.userId != lit?.userId { coat = 0 }
        lit = next
    }

    mutating func step(to now: Double) -> Bool {
        let dt = min(0.05, max(0, now - (last ?? now))) / Self.seconds
        let end = isOn ? 1.0 : 0.0
        guard lit != nil, coat != end || dim != end else {
            last = nil
            return false
        }
        last = now
        func toward(_ x: Double) -> Double { isOn ? min(1, x + dt) : max(0, x - dt) }
        coat = toward(coat)
        dim = toward(dim)
        if !isOn, coat == 0, dim == 0 { lit = nil }
        return true
    }

    /// The opacity of what is not theirs.
    var others: Double { 1 - dim * (1 - Self.rest) }
}
