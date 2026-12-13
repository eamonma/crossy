// A word's view, as state (design/post-game/ENDGAME-SURFACE.md section 5): which word is open,
// the square a tap opened it from, and where its Steady replay stands. Pure: the forms hold one
// and Story draws what it reads.

import CrossyProtocol
import Foundation

struct WordDetailState: Equatable {
    /// A replay running: the step it ran from, and when, on the reference clock, at which rate.
    /// `played` is the play seconds already run when it was last retimed.
    struct Run: Equatable {
        let from: Int
        let at: TimeInterval
        let rate: Double
        var played: Double = 0

        func elapsed(at t: TimeInterval) -> Double { played + max(0, t - at) * rate }
    }

    let word: EndgameWord
    /// The board's play was running when the view opened, and resumes when it closes.
    let resumePlay: Bool
    /// The square a tap opened it from, nil when it opened another way. It rides on the open word
    /// and goes when it closes, so tap, Back, tap opens the same word again.
    var cell: Int?
    var run: Run?
    /// Keystrokes landed while the replay is held. Nil with nothing held: the word stands whole.
    var held: Int?
    /// Where a thumb left the playhead on the tape, in tape points, set with the step in the same
    /// call so the tape, the board and the rows read one state on one frame.
    var head: CGFloat?
    /// A thumb is driving the replay: squares change without a fade.
    var underFinger = false
    /// Which way the last move between words went, for the page's slide.
    var direction = 1

    /// A word opens with its replay running from the top.
    init(
        opening word: EndgameWord, resumePlay: Bool, cell: Int?, at t: TimeInterval, rate: Double = 1,
        direction: Int = 1
    ) {
        self.word = word
        self.resumePlay = resumePlay
        self.cell = cell
        self.direction = direction
        run = Run(from: 0, at: t, rate: rate)
    }

    var running: Bool { run != nil }

    /// The playhead: whole keystrokes landed, and the next on its way.
    func position(at t: TimeInterval, clock: EndgameSteadyClock, count: Int) -> Double {
        if let run { return clock.position(elapsed: run.elapsed(at: t), from: run.from) }
        return Double(min(held ?? count, count))
    }

    func step(at t: TimeInterval, clock: EndgameSteadyClock, count: Int) -> Int {
        if let run { return min(count, clock.step(elapsed: run.elapsed(at: t), from: run.from)) }
        return min(held ?? count, count)
    }

    /// The running replay has played its last keystroke and its closing step.
    func done(at t: TimeInterval, clock: EndgameSteadyClock) -> Bool {
        guard let run else { return false }
        return run.elapsed(at: t) >= clock.duration(from: run.from) - 1e-9
    }

    /// The word stands whole and nothing is held: the view at rest.
    func atRest(at t: TimeInterval, clock: EndgameSteadyClock, count: Int) -> Bool {
        !running && step(at: t, clock: clock, count: count) >= count
    }

    /// Stop on a step. The board shows the word as it stood then.
    mutating func hold(_ step: Int, head: CGFloat? = nil, underFinger: Bool = false) {
        run = nil
        held = max(0, step)
        self.head = head
        self.underFinger = underFinger
    }

    /// The replay has run out: the word stands whole.
    mutating func rest(count: Int) {
        hold(count)
        held = nil
    }

    /// Run from the held step, or from the top when the word stands whole.
    mutating func play(count: Int, at t: TimeInterval, rate: Double = 1) {
        var from = held ?? count
        if from >= count { from = 0 }
        held = nil
        head = nil
        underFinger = false
        run = Run(from: from, at: t, rate: rate)
    }

    /// A change of speed scales play seconds from here on; the playhead stays where it stands.
    mutating func retime(rate: Double, at t: TimeInterval) {
        guard let old = run else { return }
        var next = Run(from: old.from, at: t, rate: rate)
        next.played = old.elapsed(at: t)
        run = next
    }
}
