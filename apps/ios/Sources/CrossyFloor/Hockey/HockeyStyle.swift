// How an animal plays. Each of the four ways has something it does well and something that can be learned about it
// (design/crews/AIR-HOCKEY.md), and is numbers alone (HockeyNumbers.Way). Pure.

import Foundation

/// Written down by its name: the numbers are this build's.
public struct HockeyStyle: Equatable, Hashable, Codable, Sendable {
    public let name: String
    var way: HockeyNumbers.Way { HockeyNumbers.own.ways[name] ?? HockeyNumbers.own.ways["steady"]! }

    private init(name: String) { self.name = name }
    public init(from decoder: any Decoder) throws {
        let name = try decoder.singleValueContainer().decode(String.self)
        self = Self.all.first { $0.name == name } ?? .steady
    }
    public func encode(to encoder: any Encoder) throws {
        var into = encoder.singleValueContainer()
        try into.encode(name)
    }

    /// A little of everything, and nothing to hold on to.
    public static let steady = HockeyStyle(name: "steady")
    /// Keeps goal, close to its line. It sends the glass back slowly, and leaves one that lies far out for a while.
    public static let keeper = HockeyStyle(name: "keeper")
    /// Goes for everything and hits hard. After a shot it is out of its place, and the goal is open.
    public static let attacker = HockeyStyle(name: "attacker")
    /// Plays off the walls, left and right in turn. It leans toward the one it will use next.
    public static let banker = HockeyStyle(name: "banker")
    public static let all = [steady, keeper, attacker, banker]

    /// Each animal's own way, by the title it stands for. One this build has no way for plays steadily.
    public static func of(_ kind: String) -> HockeyStyle {
        let name = HockeyNumbers.own.plays[kind]
        return all.first { $0.name == name } ?? .steady
    }
}
