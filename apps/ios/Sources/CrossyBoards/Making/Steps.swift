// How long things take when a maker has not said (vectors/boards/steps.json). The server works it out once, before a
// strip is sent, and writes it in. Nothing that plays a strip may ask: it is here for strips that are made on the
// device itself, the lab's.

import CrossyProtocol

/// One thing that happens on the way to a board, in ms from when the board before is left.
struct StripStep: Hashable {
    enum What: String { case comes, goes, changes, moves }

    /// A thing's id, or `dark`, `gone` or `lit`.
    let of: String
    let what: What
    var from: Double
    var to: Double

    fileprivate var isOfLetters: Bool { ["dark", "gone", "lit"].contains(of) }
}

private struct Takes {
    let of: String
    let what: StripStep.What
    let ms: Double

    static let dark = 900.0
    static let gone = 500.0
    static let lit = 240.0
    static let litAtAll = 900.0...4200.0
    static let unlit = 500.0
    static let comes = 1800.0
    static let goes = 1000.0
    static let moves = 1000.0
    static let colors = 1400.0
    static let frame = 1000.0
    static let strength = 800.0
}

private func isNear(_ a: Double, _ b: Double) -> Bool { abs(a - b) < 1e-6 }

extension BoardStrip {
    /// What happens to a thing: it comes, goes or changes, and its drawing may move.
    private func takes(_ thing: StripThing, _ k: Int) -> [Takes] {
        func takes(_ what: StripStep.What, _ ms: Double) -> [Takes] {
            ms > 0 ? [Takes(of: thing.id, what: what, ms: ms)] : []
        }
        let before = held(thing, k - 1).thing(thing.id)
        let was = before?.shown ?? 0
        guard let after = held(thing, k).thing(thing.id) else { return takes(.goes, Takes.goes * was) }
        let moves = takes(
            .moves, thing.drawing == nil ? 0 : (thing.ms ?? Takes.moves) * abs(after.state - (before?.state ?? 0)))
        let more = after.shown - was
        guard isNear(more, 0), let before else {
            return takes(more > 0 ? .comes : .goes, (more > 0 ? Takes.comes : Takes.goes) * abs(more)) + moves
        }
        let (a, b) = (before.frame, after.frame)
        let stands = isNear(a.x, b.x) && isNear(a.y, b.y) && isNear(a.w, b.w) && isNear(a.h, b.h)
        let longest = max(
            before.colors == after.colors ? 0 : Takes.colors, stands ? 0 : Takes.frame,
            isNear(before.strength, after.strength) ? 0 : Takes.strength)
        return takes(.changes, longest) + moves
    }

    /// A list of squares: whether some come, some go or both.
    private func takes(
        _ of: String, _ was: [Int], _ now: [Int], _ ms: (_ come: Int, _ go: Int) -> Double
    ) -> Takes? {
        let come = now.filter { !was.contains($0) }.count
        let go = was.filter { !now.contains($0) }.count
        return come + go == 0
            ? nil : Takes(of: of, what: come == 0 ? .goes : go == 0 ? .comes : .changes, ms: ms(come, go))
    }

    /// What changes on the way to board `k`, in the order it happens, and how long all of it takes.
    func steps(to k: Int) -> (ms: Double, steps: [StripStep]) {
        if k == 0 { return (0, []) }
        let (a, b, board) = (self.board(k - 1), self.board(k), boards[k])
        let gone = takes("gone", a.gone, b.gone) { $0 > 0 && $1 > 0 ? 2 * Takes.gone : Takes.gone }
        let lit = takes("lit", a.lit, b.lit) { come, go in
            let least = Takes.litAtAll
            return (go > 0 ? Takes.unlit : 0)
                + (come == 0 ? 0 : clamp(Takes.lit * Double(come), least.lowerBound, least.upperBound))
        }
        let dark =
            isNear(a.dark, b.dark)
            ? nil : Takes(of: "dark", what: b.dark > a.dark ? .comes : .goes, ms: Takes.dark * abs(b.dark - a.dark))
        let all = things.map { takes($0, k) }

        var steps: [StripStep] = []
        var at = 0.0
        /// All at once, and the next waits for the longest.
        func together(_ all: [Takes?]) {
            let all = all.compactMap(\.self)
            steps += all.map { StripStep(of: $0.of, what: $0.what, from: at, to: at + $0.ms) }
            at += all.map(\.ms).max() ?? 0
        }
        func only(_ one: Takes?, goes: Bool) -> Takes? { one.flatMap { ($0.what == .goes) == goes ? $0 : nil } }
        together([dark, only(gone, goes: false), only(lit, goes: true)])
        together(all.filter { $0.first?.what != .comes }.flatMap(\.self))
        for one in all where one.first?.what == .comes { for each in one { together([each]) } }
        together([only(gone, goes: true)])
        together([only(lit, goes: false)])

        let ms = board.ms ?? min(StripLimit.ms.most, at)
        let share = at == 0 ? 0 : ms / at
        func said(_ step: StripStep) -> BoardPart? {
            switch step.of {
            case "dark": board.dark?.when
            case "gone": board.gone?.when
            case "lit": board.lit?.when
            default: step.what == .moves ? board.things[step.of]?.moves : board.things[step.of]?.when
            }
        }
        let timed = steps.map { step in
            var step = step
            if let part = said(step) {
                (step.from, step.to) = (part.from * ms, part.to * ms)
            } else {
                (step.from, step.to) = (step.from * share, step.to * share)
            }
            return step
        }
        return (
            ms,
            timed.enumerated().sorted { ($0.element.from, $0.offset) < ($1.element.from, $1.offset) }.map(\.element)
        )
    }

    /// The same strip with every time written out, so that a player works out none.
    var timed: BoardStrip {
        BoardStrip(
            things: things,
            boards: boards.enumerated().map { k, board in
                if k == 0 { return board }
                let (exact, steps) = steps(to: k)
                func when(_ of: String, moves: Bool = false) -> BoardPart? {
                    guard exact > 0, let step = steps.first(where: { $0.of == of && ($0.what == .moves) == moves })
                    else { return nil }
                    // Under 2 ms of the longest ending.
                    return BoardPart(rounded(step.from / exact, to: 1e4), rounded(step.to / exact, to: 1e4))
                }
                var board = board
                board.ms = rounded(exact)
                board.hold = rounded(board.hold ?? 0)
                for id in board.things.keys {
                    if let part = when(id) { board.things[id]?.when = part }
                    if let part = when(id, moves: true) { board.things[id]?.moves = part }
                }
                if let part = when("dark") { board.dark?.when = part }
                if let part = when("gone") { board.gone?.when = part }
                if let part = when("lit") { board.lit?.when = part }
                return board
            })
    }
}
