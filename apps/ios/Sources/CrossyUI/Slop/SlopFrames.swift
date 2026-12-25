#if os(iOS) && (DEBUG || SLOP_FRAMES)
    import Metal
    import OSLog
    import QuartzCore

    /// How fast the poster is really drawn, in the log once a second: a Debug build, or a Release build made with
    /// SLOP_FRAMES to measure one. `log stream --predicate 'category == "slop.frames"'`.
    @MainActor
    final class SlopFrames {
        static let shared = SlopFrames()
        private let log = Logger(subsystem: "com.eamonma.Crossy", category: "slop.frames")
        private var last: CFTimeInterval?
        private var gaps: [Double] = []
        private nonisolated(unsafe) var gpu: [Double] = []
        private let lock = NSLock()

        func tick(_ work: any MTLCommandBuffer) {
            work.addCompletedHandler { [self] work in
                lock.withLock { gpu.append(work.gpuEndTime - work.gpuStartTime) }
            }
            let now = CACurrentMediaTime()
            defer { last = now }
            guard let last, now - last < 1 else { return }
            gaps.append(now - last)
            guard gaps.reduce(0, +) >= 1 else { return }
            let sorted = gaps.sorted()
            let drawn = lock.withLock {
                defer { gpu = [] }
                return gpu.max() ?? 0
            }
            log.notice(
                "\(sorted.count) frames, middle \(sorted[sorted.count / 2] * 1000, format: .fixed(precision: 1)) ms, slowest \(sorted.last! * 1000, format: .fixed(precision: 1)) ms, drawing at most \(drawn * 1000, format: .fixed(precision: 1)) ms"
            )
            gaps = []
        }
    }
#endif
