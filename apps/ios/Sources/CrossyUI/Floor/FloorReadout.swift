// How long the floor's frames take, shown over it. Debug builds only: three fingers, tapped on the floor, show it
// and hide it again.

#if DEBUG
    import SwiftUI

    struct FloorReadout: View {
        let times: FloorTimes.Told
        /// Points drawn for each of the screen's.
        let drawnAt: CGFloat

        var body: some View {
            Text(
                verbatim: [
                    String(format: "%.0f a second, %d late of 240", times.rate, times.late), line("moves", times.step),
                    line("draws", times.draw), String(format: "at %.1fx, %d drawn", Double(drawnAt), times.drawn),
                ].joined(separator: "\n")
            )
            .font(.system(.footnote, design: .monospaced))
            .padding(10)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
            .padding(12)
            .padding(.top, 48)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
        private func line(_ name: String, _ time: (mid: Double, worst: Double)) -> String {
            String(format: "%@ %.1f ms, worst %.1f", name, time.mid, time.worst)
        }
    }

    /// Each step on the way to the first frame and what came of it, large enough to be read off a screenshot.
    struct FloorStepsReadout: View {
        let steps: [String]

        /// `link` is whether frames are being asked for, and nil without anything to ask for them.
        static func lines(
            notes: [String], steps: [FloorSteps.Step], missing: [FloorStart.Need], link: Bool?,
            seats: (all: Int, onScreen: Int), size: CGSize, drawnAt: CGFloat, counts: FloorTimes.Counts
        ) -> [String] {
            var lines = notes
            lines += steps.map { step in
                let line = String(format: "%@ %.2f s", step.name, step.seconds)
                return step.error.map { "\(line) FAILED: \($0.prefix(600))" } ?? line
            }
            if !missing.isEmpty { lines.append("missing: " + missing.map { "\($0)" }.joined(separator: ", ")) }
            let runs = link.map { $0 ? "running" : "paused" } ?? "none"
            lines.append("link: \(runs), \(Int(size.width)) by \(Int(size.height)) at \(drawnAt)")
            lines.append("seats: \(seats.all), \(seats.onScreen) on the screen")
            lines.append(
                "frames: \(counts.asked) asked, \(counts.whole) whole, \(counts.presented) seen, \(counts.broken) broken")
            if let error = counts.error { lines.append("last error: \(error.prefix(600))") }
            return lines
        }

        var body: some View {
            VStack(alignment: .leading, spacing: 3) {
                ForEach(steps.indices, id: \.self) { index in
                    Text(verbatim: steps[index])
                        .foregroundStyle(steps[index].contains("FAILED") || steps[index].contains("error") ? .red : .primary)
                }
            }
            .font(.system(size: 14, weight: .medium, design: .monospaced))
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(.background, in: RoundedRectangle(cornerRadius: 10))
            .padding(8)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }
#endif
