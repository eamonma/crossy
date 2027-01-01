// How fast the last ending played on this device: counted in debug builds alone, and said on the lab's page.

import Foundation
import QuartzCore
import os

public enum EndingFrames {
    #if DEBUG
        private struct Count {
            var play = 0.0
            var ms: [Double] = []
            var times: [TimeInterval] = []
            var spent: [TimeInterval] = []
        }
        private static let count = OSAllocatedUnfairLock(initialState: Count())

        static func drawn<Made>(_ play: TimeInterval, _ ms: Double, _ draw: () -> Made) -> Made {
            let start = CACurrentMediaTime()
            let made = draw()
            let end = CACurrentMediaTime()
            count.withLock { count in
                if count.play != play { count = Count(play: play) }
                count.times.append(start)
                count.ms.append(ms)
                count.spent.append(end - start)
            }
            return made
        }
        /// More of the frame that was last counted: another of its sheets.
        static func also(_ draw: () -> Void) {
            let start = CACurrentMediaTime()
            draw()
            let took = CACurrentMediaTime() - start
            count.withLock { count in
                if let last = count.spent.indices.last { count.spent[last] += took }
            }
        }

        public static var said: String {
            let count = count.withLock { $0 }
            let waits = zip(count.times.dropFirst(), count.times).map { $0 - $1 }
            let gaps = waits.sorted()
            guard let longest = gaps.last, let at = waits.firstIndex(of: longest), let first = count.times.first, let last = count.times.last else { return "" }
            let spent = count.spent.sorted()
            return String(
                format: "The last ending: %.0f frames a second, %d of %d later than 20 ms, the longest wait %.0f ms, at %.1f s. "
                    + "Writing one down took %.1f ms, and %.1f at most.",
                Double(gaps.count) / max(0.001, last - first), gaps.filter { $0 > 0.020 }.count, gaps.count,
                longest * 1000, count.ms[at] / 1000, spent[spent.count / 2] * 1000, (spent.last ?? 0) * 1000)
        }
    #else
        static func drawn<Made>(_ play: TimeInterval, _ ms: Double, _ draw: () -> Made) -> Made { draw() }
        static func also(_ draw: () -> Void) { draw() }
    #endif
}
