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
#endif
