// Asking the account for something until it answers. A call that got no answer goes again, later and later,
// and at once when there is a reason to think it would work now. Only for calls that can be repeated. The
// twin of apps/web/src/studio/account/asking.ts.

@MainActor
final class Asking {
    private struct Waiting {
        let why: NoAnswer
        let go: () -> Void
    }
    private let clock: StudioClock
    private var isStopped = false
    private var waiting: [Int: Waiting] = [:]
    private var next = 0
    /// `trouble` says something else now.
    var changed: () -> Void = {}

    init(clock: StudioClock) { self.clock = clock }

    /// Why there is no answer yet.
    var trouble: NoAnswer? { waiting.min { $0.key < $1.key }?.value.why }

    /// Nil when `stop` came first.
    func ask<Answer>(_ call: () async -> Result<Answer, NoAnswer>) async -> Answer? {
        var failures = 0
        while !isStopped {
            let answer = await call()
            if isStopped { break }
            switch answer {
            case .success(let answer): return answer
            case .failure(let why): await wait(why, failures)
            }
            failures += 1
        }
        return nil
    }

    /// Until the time is up, or someone wakes it. A sign-in has no time.
    private func wait(_ why: NoAnswer, _ failures: Int) async {
        next += 1
        let mine = next
        await withCheckedContinuation { continuation in
            var cancel: () -> Void = {}
            let go = { [self] in
                guard waiting.removeValue(forKey: mine) != nil else { return }
                cancel()
                changed()
                continuation.resume()
            }
            waiting[mine] = Waiting(why: why, go: go)
            if case .offline(let asked) = why {
                cancel = clock.after(waitAfter(failures: failures, asked: asked)) { go() }
            }
            changed()
        }
    }

    /// Ask again now.
    func wake() { waiting.values.forEach { $0.go() } }

    func stop() {
        isStopped = true
        wake()
    }
}
