// A letter can be read, by day and by night, whatever color somebody gave it for one of the two.

import CrossyBoards

/// For each light. Nil is the ink each app writes letters with.
public struct StageInk: Sendable, Hashable {
    public let day: String?
    public let night: String?
}

/// How light what a letter stands on is, where that is not the app's own paper.
struct StageGround: Sendable {
    let day: Double
    let night: Double
    let isOwn: Bool

    static let ownPaper = StageGround(day: 1, night: 0.19, isOwn: true)
    static let inTheDark = StageGround(0.05)
    /// A black square with no color of its own.
    static let black = StageGround(0.1)
    static let glow = "#ffd766"

    private init(day: Double, night: Double, isOwn: Bool) {
        self.day = day
        self.night = night
        self.isOwn = isOwn
    }
    private init(_ lightness: Double) { self.init(day: lightness, night: lightness, isOwn: false) }
    init(color: String) { self.init(Self.lightness(color)) }

    private static func lightness(_ color: String) -> Double {
        let parts = channels(of: color).map { Double($0) / 255 }
        return 0.3 * parts[0] + 0.59 * parts[1] + 0.11 * parts[2]
    }

    private static let darkInk = "#1c1a17"
    private static let lightInk = "#f1eee6"
    /// What is less far apart than this cannot be told apart at the size of a square on a phone.
    private static let apart = 0.25

    /// For a letter whose middle is on this, with its own color where that can be read on half of what it `reaches` or
    /// more.
    func ink(_ color: String?, reaches: [StageGround]) -> StageInk {
        let light = color.map(Self.lightness)
        func on(_ when: KeyPath<StageGround, Double>) -> String? {
            if let light {
                let reads = reaches.filter { abs(light - $0[keyPath: when]) >= Self.apart }
                if 2 * reads.count >= reaches.count { return color }
            }
            return isOwn ? nil : self[keyPath: when] > 0.5 ? Self.darkInk : Self.lightInk
        }
        return StageInk(day: on(\.day), night: on(\.night))
    }
}
