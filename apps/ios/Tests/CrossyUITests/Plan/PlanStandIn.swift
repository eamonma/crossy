import CrossyProtocol
import Foundation

@testable import CrossyUI

/// A server for the plan's tests: it answers what the test set, and keeps what it was asked.
@MainActor
final class PlanStandIn: PlanPort {
    private(set) var calls: [String] = []
    var answer: Usage?
    var closes = true
    /// Runs after an answer is chosen and before it is given, to do something meanwhile.
    var before: (String) async -> Void = { _ in }

    func usage() async -> Usage? {
        calls.append("usage")
        let answer = answer
        await before("usage")
        return answer
    }
    func closeCard() async -> Bool {
        calls.append("close")
        await before("close")
        return closes
    }
    var reads: Int { calls.count { $0 == "usage" } }
    var closings: Int { calls.count { $0 == "close" } }
}

enum PlanMade {
    static let mask = ["..#", "...", "#.."]
    static func puzzles(_ count: Int) -> [UsedPuzzle] {
        (0..<count).map { UsedPuzzle(gameId: "g\($0)", title: "Puzzle \($0)", mask: mask) }
    }
    static func usage(
        _ plan: Plan = .deluxe, count: Int = 5, hours: Int = 24, left: Int = 5, resetsAt: String? = nil,
        puzzles: [UsedPuzzle]? = [], card: Bool = false
    ) -> Usage {
        Usage(
            plan: plan,
            limits: [
                LimitUsage(
                    name: .slopPuzzles, count: count, hours: hours, left: left, resetsAt: resetsAt, lastUsedAt: nil,
                    puzzles: puzzles)
            ], card: card)
    }
}
