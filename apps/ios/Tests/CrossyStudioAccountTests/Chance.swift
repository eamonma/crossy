/// Chance that comes out the same every time for one seed (mulberry32), as the website's tests have it.
@MainActor
final class Chance {
    private var a: UInt32

    init(_ seed: Int) { a = UInt32(truncatingIfNeeded: seed) }

    private func next() -> Double {
        a = a &+ 0x6d2b_79f5
        var t = (a ^ (a >> 15)) &* (1 | a)
        t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
        return Double(t ^ (t >> 14)) / 4_294_967_296
    }

    func under(_ n: Int) -> Int { Int(next() * Double(n)) }
    func chance(_ p: Double) -> Bool { next() < p }
}
