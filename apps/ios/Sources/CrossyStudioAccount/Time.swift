// The time, and being told, both passed in so a test can run a day in a moment.
import Foundation

/// Milliseconds since 1970, and a call back after some of them.
public struct StudioClock: Sendable {
    public typealias Work = @MainActor () -> Void
    public let now: @MainActor () -> Int
    /// The answer takes it back.
    public let after: @MainActor (Int, @escaping Work) -> Work

    public init(
        now: @escaping @MainActor () -> Int,
        after: @escaping @MainActor (Int, @escaping Work) -> Work
    ) {
        self.now = now
        self.after = after
    }

    /// The phone's.
    public static let device = StudioClock(
        now: { Int(Date().timeIntervalSince1970 * 1000) },
        after: { wait, run in
            let task = Task {
                try? await Task.sleep(for: .milliseconds(wait))
                if !Task.isCancelled { run() }
            }
            return { task.cancel() }
        })
}

/// Who wants to know that something changed.
@MainActor
public final class Listeners {
    private var listeners: [Int: () -> Void] = [:]
    private var next = 0

    public init() {}

    /// The answer stops it.
    @discardableResult
    public func add(_ listener: @escaping () -> Void) -> () -> Void {
        next += 1
        let mine = next
        listeners[mine] = listener
        return { [weak self] in self?.listeners[mine] = nil }
    }

    public func tell() {
        for key in listeners.keys.sorted() { listeners[key]?() }
    }
}

/// Work that waits its turn: each piece starts when the one before it has ended.
@MainActor
final class InOrder {
    private var last: Task<Void, Never>?

    func add(_ work: @escaping @MainActor () async -> Void) {
        let before = last
        last = Task {
            await before?.value
            await work()
        }
    }

    /// Everything asked for so far has ended.
    func done() async { await last?.value }
}
