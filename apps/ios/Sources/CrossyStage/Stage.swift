// A show on a board, made ready once and asked for as many moments as anybody wants. It is told the time and has no
// clock and no randomness, so a browser, a server and a phone paint the same.

import CrossyProtocol
import Foundation

public struct Stage: Sendable {
    private enum Track: Hashable, CaseIterable { case x, y, turn, size, see, glow, eyes, paper }
    private struct Swing {
        let about: StagePlace
        var legs: [Leg] = []
    }
    private enum Looked {
        case place(StagePlace)
        case actor(Int)
    }
    /// What a show does to one actor.
    private struct Part {
        let actor: Actor
        var legs: [Track: [Leg]] = [:]
        var swings: [Swing] = []
        var shakes: [(at: Double, takes: Double, by: Double)] = []
        var colors: [(at: Double, color: String)] = []
        var looks: [(at: Double, to: Looked)] = []
        /// When it first leaves its place, its turn or its size.
        var leaves = Double.infinity
    }
    /// One as it is at a moment, before it is known how it is painted.
    private struct There {
        let part: Part
        let pose: StagePose
        let see: Double
        let glow: Double
        let eyes: Double
        let paper: Double
        let color: String?
        let moved: Bool

        var isAbove: Bool { glow > Stage.glows || eyes > Stage.glows || paper > 0.5 }
    }

    private static let glows = 0.05
    private static let eyesShow = 0.03
    /// What is this near to its place has not left it.
    private static let near = (place: 0.02, size: 0.02, turn: 0.5)
    private static let nothing = 0.001
    /// From a letter's middle to where it is asked what it lies on, for its size.
    private static let reaches = 0.2

    private let show: StageShow
    private let cols: Int
    private var parts: [Part]
    private var dark: [Leg] = []
    private var torch: (x: [Leg], y: [Leg], wide: [Leg]) = ([], [], [])

    /// `rows` are the solved grid, a letter for each square and `#` for a black one.
    public init(_ show: StageShow, rows: [String]) {
        let cast = Cast(rows, show)
        self.show = show
        cols = cast.cols
        parts = cast.all.map { Part(actor: $0) }
        for event in show.events {
            light(event)
            act(event, cast)
        }
        for i in parts.indices {
            for (track, legs) in parts[i].legs { parts[i].legs[track] = legs.inOrder(by: \.at) }
            for j in parts[i].swings.indices { parts[i].swings[j].legs = parts[i].swings[j].legs.inOrder(by: \.at) }
            parts[i].colors = parts[i].colors.inOrder(by: \.at)
            parts[i].looks = parts[i].looks.inOrder(by: \.at)
        }
    }

    // MARK: - Made ready

    private mutating func light(_ event: StageEvent) {
        if let to = event.dark { dark.append(Leg(at: event.at, takes: event.takes, ease: .glide, goes: .to(to))) }
        guard let to = event.torch else { return }
        // One that is off opens where it is wanted.
        var isOn = false
        if case .to(let wide)? = torch.wide.last?.goes { isOn = wide > 0 }
        func goes(_ to: Double) -> Leg {
            Leg(at: event.at, takes: isOn ? event.takes : 0, ease: event.ease ?? .glide, goes: .to(to))
        }
        torch.x.append(goes(to.at.x + 0.5))
        torch.y.append(goes(to.at.y + 0.5))
        torch.wide.append(Leg(at: event.at, takes: min(0.3, event.takes), ease: .glide, goes: .to(to.wide)))
    }

    private mutating func act(_ event: StageEvent, _ cast: Cast) {
        let who = event.who.flatMap(cast.named)
        for (i, n) in who.enumerated() {
            let (home, middle) = (parts[n].actor.home, parts[n].actor.middle)
            let at = event.at + Double(i) * (event.each ?? 0)
            func go(_ track: Track, _ goes: Leg.Goes, hop: Double? = nil) {
                parts[n].legs[track, default: []].append(
                    Leg(at: at, takes: event.takes, ease: event.ease ?? .glide, goes: goes, hop: hop))
                if track == .x || track == .turn || track == .size { parts[n].leaves = min(parts[n].leaves, at) }
            }
            if let to = event.to {
                go(.x, .to(to.x + Double(i) * (event.row ?? 0) + middle - home.x))
                go(.y, .to(to.y + middle - home.y), hop: event.hop)
            }
            if let by = event.by {
                go(.x, .by(by.x))
                go(.y, .by(by.y), hop: event.to == nil ? event.hop : nil)
            }
            if let hop = event.hop, event.to == nil, event.by == nil {
                go(.x, .by(0))
                go(.y, .by(0), hop: hop)
            }
            let said: [(Track, Double?)] = [
                (.turn, event.turn), (.size, event.size), (.see, event.see), (.glow, event.glow), (.eyes, event.eyes),
                (.paper, event.paper),
            ]
            for case (let track, let to?) in said { go(track, .to(to)) }
            if let by = event.shake { parts[n].shakes.append((at, event.takes, by)) }
            if let color = event.color { parts[n].colors.append((at, color)) }
            switch event.look {
            case .place(let place)?: parts[n].looks.append((at, .place(StagePlace(place.x + 0.5, place.y + 0.5))))
            case .actor(let name)?:
                if let one = cast.named(name).first { parts[n].looks.append((at, .actor(one))) }
            case nil: break
            }
            if let swing = event.swing {
                let about: StagePlace =
                    switch event.pivot {
                    case .place(let place)?: StagePlace(place.x + middle, place.y + middle)
                    case .actor(let name)?: cast.all[cast.named(name).first ?? who[0]].home
                    case nil: cast.all[who[0]].home
                    }
                let j: Int
                if let known = parts[n].swings.firstIndex(where: { $0.about == about }) {
                    j = known
                } else {
                    j = parts[n].swings.count
                    parts[n].swings.append(Swing(about: about))
                }
                // All of them as one, so none is later than another.
                parts[n].swings[j].legs.append(
                    Leg(at: event.at, takes: event.takes, ease: event.ease ?? .glide, goes: .to(swing)))
                parts[n].leaves = min(parts[n].leaves, event.at)
            }
        }
    }

    // MARK: - At a moment

    private func there(_ part: Part, _ time: Double) -> There {
        let t = min(time, show.home)
        // Every letter is back in its place at the end, whatever the show says.
        let back = 1 - StageEase.glide.at(clamp((time - show.home) / StageLimit.back))
        let actor = part.actor
        func from(_ track: Track, _ rest: Double) -> Double {
            guard let legs = part.legs[track] else { return rest }
            return rest + (legs.value(at: t, before: rest) - rest) * back
        }
        var (x, y) = (actor.home.x + from(.x, 0), actor.home.y + from(.y, 0))
        var turn = from(.turn, 0)
        let size = max(0, from(.size, 1))
        for swing in part.swings {
            let by = swing.legs.value(at: t, before: 0) * back
            if by == 0 { continue }
            let a = by * .pi / 180
            let (dx, dy) = (x - swing.about.x, y - swing.about.y)
            x = swing.about.x + dx * cos(a) - dy * sin(a)
            y = swing.about.y + dx * sin(a) + dy * cos(a)
            turn += by
        }
        let moved =
            hypot(x - actor.home.x, y - actor.home.y) > Self.near.place || abs(size - 1) > Self.near.size
            || abs(turn) > Self.near.turn
        for shake in part.shakes where time > shake.at && time < shake.at + shake.takes {
            let by = shake.by * (1 - farOn(shake.at, shake.takes, time)) * back
            x += by * sin(71 * time + Double(actor.number))
            y += by * cos(57 * time + 2 * Double(actor.number))
        }
        let glow = from(.glow, 0)
        let own = actor.kind == .letter && glow > Self.glows ? StageGround.glow : nil
        return There(
            part: part, pose: StagePose(x: x, y: y, turn: turn, size: size),
            see: clamp(from(.see, actor.kind == .prop ? 0 : 1)), glow: glow, eyes: from(.eyes, 0),
            paper: from(.paper, 0), color: back > 0.5 ? part.colors.last { $0.at <= t }?.color ?? own : nil,
            moved: moved)
    }

    private func dark(_ time: Double) -> StagePainted? {
        let t = min(time, show.home)
        let see = dark.value(at: t, before: 0) * (1 - clamp((time - show.home) / 0.6))
        if see < Self.nothing { return nil }
        let wide = torch.wide.value(at: t, before: 0)
        return StagePainted(
            n: 0, at: StagePose(x: 0, y: 0, turn: 0, size: 1), see: see,
            what: .dark(
                torch: wide < Self.nothing
                    ? nil
                    : StageEvent.Torch(
                        at: StagePlace(torch.x.value(at: t, before: 0), torch.y.value(at: t, before: 0)), wide: wide))
        )
    }

    private func eyes(_ one: There, _ time: Double) -> StageEyes? {
        if one.eyes <= Self.eyesShow { return nil }
        var look = StagePlace(0, 0)
        if let to = one.part.looks.last(where: { $0.at <= min(time, show.home) })?.to {
            let at: (x: Double, y: Double)
            switch to {
            case .place(let place): at = (place.x, place.y)
            case .actor(let n):
                let pose = there(parts[n], time).pose
                at = (pose.x, pose.y)
            }
            let (dx, dy) = (at.x - one.pose.x, at.y - one.pose.y)
            let far = hypot(dx, dy)
            if far > Self.nothing { look = StagePlace(dx / far, dy / far) }
        }
        let turned = (0.31 * time + 0.17 * Double(one.part.actor.number)).truncatingRemainder(dividingBy: 1)
        let blinks = abs(turned - 0.5) < 0.016
        return StageEyes(open: one.eyes * (blinks ? 0.1 : 1), wide: max(1, one.eyes), look: look)
    }

    public func scene(at ms: Double) -> StageScene {
        let time = max(0, ms / 1000)
        let all = parts.map { there($0, time) }
        let dark = dark(time)
        var lamp: StageEvent.Torch?
        if case .dark(let torch)? = dark?.what { lamp = torch }

        /// What each square of the grid has on it, where that is not the app's own paper.
        var ground: [Int: StageGround] = [:]
        var cells: [StageScene.Paper] = []
        for one in all {
            let actor = one.part.actor
            if actor.kind == .cell, let color = one.color {
                cells.append(StageScene.Paper(n: actor.n, color: color))
                ground[actor.n] = StageGround(color: color)
            }
            if actor.kind == .square, !one.moved, one.see >= 0.5 {
                ground[actor.n] = one.color.map { StageGround(color: $0) } ?? .black
            }
        }
        func on(_ x: Double, _ y: Double) -> StageGround {
            let (c, r) = (Int(x.rounded(.down)), Int(y.rounded(.down)))
            return (c >= 0 && c < cols ? ground[r * cols + c] : nil) ?? .ownPaper
        }
        func ink(_ one: There) -> StageInk {
            let (x, y) = (one.pose.x, one.pose.y)
            let isLit = lamp.map { hypot(x - $0.at.x, y - $0.at.y) <= 0.85 * $0.wide } ?? false
            if one.glow > Self.glows, let dark, dark.see >= 0.5, !isLit {
                return StageGround.inTheDark.ink(one.color, reaches: [.inTheDark])
            }
            let far = Self.reaches * one.pose.size
            let reaches = [(-far, -far), (-far, far), (far, -far), (far, far)].map { on(x + $0.0, y + $0.1) }
            return on(x, y).ink(one.color, reaches: reaches)
        }
        func painted(_ one: There) -> StagePainted {
            let actor = one.part.actor
            let what: StagePainted.What
            switch actor.kind {
            case .prop: what = .prop(show.props[actor.n].shapes)
            case .square:
                what = .square(
                    color: one.color, round: 0.2 * clamp(max(one.eyes, one.moved ? 0.6 : 0)), eyes: eyes(one, time))
            default:
                let printed = StageScrap.printed(actor.number)
                what =
                    one.paper > 0.5
                    ? .letter(
                        actor.letter, ink: StageInk(day: printed, night: printed), paper: StageScrap(actor.number))
                    : .letter(actor.letter, ink: ink(one), paper: nil)
            }
            return StagePainted(n: actor.n, at: one.pose, see: one.see, what: what)
        }
        let seen = all.filter {
            $0.part.actor.kind != .cell && $0.part.actor.kind != .board && $0.see > Self.nothing
                && $0.pose.size > Self.nothing
        }
        func level(_ isAbove: Bool) -> [StagePainted] {
            seen.filter { $0.isAbove == isAbove }.inOrder { $0.moved ? $0.part.leaves : -1 }.map(painted)
        }
        return StageScene(
            board: all[all.count - 1].pose, cells: cells,
            painted: level(false) + (dark.map { [$0] } ?? []) + level(true))
    }
}

extension StageShow {
    /// The whole of it, in ms. From then on the board is the finished board.
    public var length: Double { ((home + StageLimit.after) * 1000).rounded() }
    /// The one moment that stands for the whole, held still for whoever asks for less motion.
    public var stillMs: Double { (still * 1000).rounded() }

    public struct Heard: Sendable, Hashable {
        /// In ms.
        public let at: Double
        /// Nil is the quiet chord at the end, `home`, when everybody's colors return.
        public let sound: StageSound?
        /// As midi has it.
        public let note: Int?

        public init(at: Double, sound: StageSound?, note: Int?) {
            self.at = at
            self.sound = sound
            self.note = note
        }
    }

    /// What is heard and when. What each sounds like is each app's own.
    public var sounds: [Heard] {
        events.compactMap { event in
            event.sound.map { Heard(at: (event.at * 1000).rounded(), sound: $0, note: event.note) }
        } + [Heard(at: length, sound: nil, note: nil)]
    }
}
