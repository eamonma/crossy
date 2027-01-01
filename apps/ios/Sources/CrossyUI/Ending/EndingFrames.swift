// How fast the last ending played on this device: counted in debug builds alone, and said on the lab's page.

import Foundation
import QuartzCore
import os

public enum EndingFrames {
    #if DEBUG
        private struct Count {
            var play = 0.0
            var times: [TimeInterval] = []
            var spent: [TimeInterval] = []
        }
        private static let count = OSAllocatedUnfairLock(initialState: Count())

        static func drawn(_ play: TimeInterval, _ ms: Double, _ draw: () -> Void) {
            let start = CACurrentMediaTime()
            draw()
            let end = CACurrentMediaTime()
            count.withLock { count in
                if count.play != play { count = Count(play: play) }
                count.times.append(start)
                count.spent.append(end - start)
            }
        }

        public static var said: String {
            let count = count.withLock { $0 }
            let gaps = zip(count.times.dropFirst(), count.times).map { $0 - $1 }.sorted()
            guard let longest = gaps.last, let first = count.times.first, let last = count.times.last else { return "" }
            let spent = count.spent.sorted()
            return String(
                format: "The last ending: %.0f frames a second, %d of %d later than 20 ms, the longest wait %.0f ms. "
                    + "Writing one down took %.1f ms, and %.1f at most.",
                Double(gaps.count) / max(0.001, last - first), gaps.filter { $0 > 0.020 }.count, gaps.count,
                longest * 1000, spent[spent.count / 2] * 1000, (spent.last ?? 0) * 1000)
        }
    #else
        static func drawn(_ play: TimeInterval, _ ms: Double, _ draw: () -> Void) { draw() }
    #endif
}
