// What the desk has no way to know: the time, a new id, chance, and what this device keeps for it.
import Foundation

@MainActor
public struct DeskOutside {
    /// The date, in milliseconds.
    public var now: () -> Double
    /// Milliseconds since some moment.
    public var elapsed: () -> Double
    public var newId: () -> String
    /// Under 2 to the 31st.
    public var newSeed: () -> Int
    /// Runs something once so many milliseconds have gone.
    public var after: (_ ms: Double, _ run: @escaping @MainActor () -> Void) -> Void

    public init(
        now: @escaping () -> Double, elapsed: @escaping () -> Double, newId: @escaping () -> String,
        newSeed: @escaping () -> Int,
        after: @escaping (_ ms: Double, _ run: @escaping @MainActor () -> Void) -> Void
    ) {
        self.now = now
        self.elapsed = elapsed
        self.newId = newId
        self.newSeed = newSeed
        self.after = after
    }

    public static var device: DeskOutside {
        DeskOutside(
            now: { (Date().timeIntervalSince1970 * 1000).rounded() },
            elapsed: { ProcessInfo.processInfo.systemUptime * 1000 },
            newId: { UUID().uuidString.lowercased() },
            newSeed: { Int.random(in: 1..<2_147_483_648) },
            after: { ms, run in
                DispatchQueue.main.asyncAfter(deadline: .now() + .microseconds(Int(ms * 1000))) {
                    MainActor.assumeIsolated(run)
                }
            })
    }
}

/// What a person chose for every puzzle, by the desk's own keys. The app keeps it and reads none of it.
@MainActor
public protocol DeskStorage: AnyObject {
    var kept: [String: String] { get }
    func keep(_ key: String, _ value: String)
}

@MainActor
public final class DeskDefaults: DeskStorage {
    private let store: UserDefaults
    private let name: String

    public init(_ store: UserDefaults = .standard, name: String = "studio.desk") {
        self.store = store
        self.name = name
    }
    public var kept: [String: String] { store.dictionary(forKey: name) as? [String: String] ?? [:] }
    public func keep(_ key: String, _ value: String) {
        var all = kept
        all[key] = value
        store.set(all, forKey: name)
    }
}
