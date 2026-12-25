@testable import CrossyStudioAccount

/// Let everything that can go on, go on. All of a test runs on the main actor, one piece after another.
@MainActor
func breathe() async {
    for _ in 0..<40 { await Task.yield() }
}

/// Time that passes only when told to.
@MainActor
final class TestTime {
    private struct Timer {
        let id: Int
        let at: Int
        let run: () -> Void
    }
    private(set) var now = 1_000_000
    private var timers: [Timer] = []
    private var next = 0

    var clock: StudioClock {
        StudioClock(now: { self.now }, after: { self.after($0, $1) })
    }

    @discardableResult
    func after(_ ms: Int, _ run: @escaping () -> Void) -> StudioClock.Work {
        next += 1
        let id = next
        timers.append(Timer(id: id, at: now + ms, run: run))
        return { self.timers.removeAll { $0.id == id } }
    }

    func sleep(_ ms: Int) async {
        await withCheckedContinuation { done in after(ms) { done.resume() } }
    }

    func pass(_ ms: Int) async {
        let end = now + ms
        await breathe()
        while let first = timers.min(by: { ($0.at, $0.id) < ($1.at, $1.id) }), first.at <= end {
            timers.removeAll { $0.id == first.id }
            now = max(now, first.at)
            first.run()
            await breathe()
        }
        now = end
    }

    /// Let time pass, a little at a time, until this holds, for two minutes at most.
    func until(_ holds: () -> Bool) async -> Bool {
        for _ in 0..<2400 {
            if holds() { return true }
            await pass(50)
        }
        return holds()
    }
}
