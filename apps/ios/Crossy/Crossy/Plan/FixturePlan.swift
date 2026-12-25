//
//  FixturePlan.swift
//  Crossy
//
//  A made-up plan for the offline walk (-i3Fixture -i3SignedIn -i3Slop ask): a stand-in for the section 12f
//  routes. Without `-i3Plan` nothing is counted, and there is no plan. Not in a Release build.
//
//    -i3Plan <plan>        free or deluxe
//    -i3PlanCount <n>      how many the plan has (2 or 5)
//    -i3PlanLeft <n>       how many are left (all of them)
//    -i3PlanMade <n>       how many of those used made a puzzle (all of them)
//    -i3PlanResets <s>     seconds until the count is whole (9 hours, or 19 days on free)
//    -i3PlanCard           the card that says the plan is now Deluxe is still to be shown
//    -i3PlanNo <why>       offline: no answer. once: none the first time. slow: ten seconds for each.
//

import CrossyProtocol
import CrossyUI
import Foundation

#if DEBUG
    final class FixturePlan: PlanPort, @unchecked Sendable {
        private let lock = NSLock()
        private var isClosed = false
        private var asked = 0
        private let began = Date()

        private static func number(_ name: String) -> Int? { LaunchFacts.value(name).flatMap(Int.init) }

        func usage() async -> Usage? {
            let (isClosed, asked) = lock.withLock {
                self.asked += 1
                return (self.isClosed, self.asked)
            }
            switch LaunchFacts.value("i3PlanNo") {
            case "offline": return nil
            case "once" where asked == 1: return nil
            case "slow": try? await Task.sleep(for: .seconds(10))
            default: break
            }
            guard let plan = LaunchFacts.value("i3Plan").flatMap(Plan.init) else {
                return Usage(plan: .free, limits: [], card: false)
            }
            let count = Self.number("i3PlanCount") ?? (plan == .deluxe ? 5 : 2)
            let usual = plan == .deluxe ? 9 * 3600 : 19 * 24 * 3600
            let resets = began.addingTimeInterval(TimeInterval(Self.number("i3PlanResets") ?? usual))
            let left = resets > Date() ? Self.number("i3PlanLeft") ?? count : count
            let used = max(0, count - left)
            let puzzles = [FixtureSlopPuzzle.small, .large]
            let made = (0..<min(used, Self.number("i3PlanMade") ?? used)).map { at in
                let puzzle = puzzles[at % puzzles.count]
                return UsedPuzzle(gameId: "fixture-plan-\(at)", title: puzzle.title, mask: puzzle.mask)
            }
            return Usage(
                plan: plan,
                limits: [
                    LimitUsage(
                        name: .slopPuzzles, count: count, hours: plan == .deluxe ? 24 : 720, left: left,
                        resetsAt: used == 0 ? nil : resets.ISO8601Format(), lastUsedAt: nil, puzzles: made)
                ], card: LaunchFacts.flag("i3PlanCard") && !isClosed)
        }
        func closeCard() async -> Bool {
            lock.withLock { isClosed = true }
            return true
        }
    }
#else
    /// A Release build has no made-up plan.
    struct FixturePlan: PlanPort {
        func usage() async -> Usage? { nil }
        func closeCard() async -> Bool { false }
    }
#endif
