// Bakes the backs of puzzles away from the main thread, so that no frame waits for one. One at a time, and after it
// only the last that was asked for, since only one puzzle is in the hand. The twin of
// apps/web/src/crews/floor/back/baker.ts.

import CrossyLongPlayer

/// A back and no other's.
struct FloorBackKey: Hashable, Sendable {
    let gameId: String
    let isDark: Bool
    let facts: BackFacts

    /// All of it: laid out, its strange letters drawn, and baked. About a tenth of a second of arithmetic.
    func bake() -> Baked {
        let plan = LongPlayer.plan(facts, own: FloorBackFace.width)
        return LongPlayer.bake(plan, dark: isDark, faces: FloorBackFace.faces(plan))
    }
}

@MainActor
final class FloorBaker<Made: Sendable> {
    private let bake: @Sendable (FloorBackKey) async -> Made?
    private let out: (FloorBackKey, Made) -> Void
    private var baking: FloorBackKey?
    private var next: FloorBackKey?

    /// `bake` is run off the main thread.
    init(bake: @escaping @Sendable (FloorBackKey) async -> Made?, out: @escaping (FloorBackKey, Made) -> Void) {
        (self.bake, self.out) = (bake, out)
    }

    func want(_ key: FloorBackKey) {
        next = baking == key ? nil : key
        if baking == nil { bakeNext() }
    }

    private func bakeNext() {
        (baking, next) = (next, nil)
        guard let key = baking else { return }
        let bake = bake
        Task { [weak self] in
            let made = await Task.detached(priority: .userInitiated) { await bake(key) }.value
            guard let self else { return }
            if let made { out(key, made) }
            bakeNext()
        }
    }
}
