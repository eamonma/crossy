// A crew's floor over the whole screen. It has every gesture there is on that screen.

#if os(iOS)
    import SwiftUI

    struct FloorScreen: View {
        /// Nil until it has been worked out, and then there is only the ground.
        let laid: FloorLaid?
        let chairs: [FloorChair]
        let ground: GridGround
        /// How long frames take, over the floor. For a debug build.
        @Binding var showsTimes: Bool
        var isCalmed = false
        @State private var times: FloorTimes.Told?
        @State private var drawnAt: CGFloat = 0
        @Environment(\.accessibilityReduceMotion) private var reducesMotion

        var body: some View {
            GeometryReader { proxy in
                let safe = proxy.safeAreaInsets
                FloorCanvas(
                    laid: laid, chairs: chairs, look: FloorLook(ground), isCalm: reducesMotion || isCalmed,
                    insets: UIEdgeInsets(top: max(safe.top + 8, 116), left: 12, bottom: safe.bottom + 28, right: 12),
                    onThree: { showsTimes.toggle() },
                    onTimes: showsTimes ? { (times, drawnAt) = ($0, $1) } : nil
                )
                .ignoresSafeArea()
            }
            .background(color.ignoresSafeArea())
            .overlay(alignment: .bottomLeading) { if showsTimes { readout } }
            .defersSystemGestures(on: .all)
            .persistentSystemOverlays(.hidden)
        }

        private var color: Color {
            let ground = FloorLook(ground).ground
            return Color(red: Double(ground.x), green: Double(ground.y), blue: Double(ground.z))
        }

        private var readout: some View {
            let now = times ?? .init()
            func line(_ name: String, _ time: (mid: Double, worst: Double)) -> String {
                String(format: "%@ %.1f ms, worst %.1f", name, time.mid, time.worst)
            }
            return Text(
                verbatim: [
                    String(format: "%.0f a second, %d late of 240", now.rate, now.late), line("moves", now.step),
                    line("draws", now.draw), String(format: "at %.1fx, %d drawn", Double(drawnAt), now.drawn),
                ].joined(separator: "\n")
            )
            .font(.system(.footnote, design: .monospaced))
            .padding(10)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
            .padding(12)
            .allowsHitTesting(false)
        }
    }

    private struct FloorCanvas: UIViewRepresentable {
        let laid: FloorLaid?
        let chairs: [FloorChair]
        let look: FloorLook
        let isCalm: Bool
        let insets: UIEdgeInsets
        let onThree: () -> Void
        let onTimes: ((FloorTimes.Told, CGFloat) -> Void)?

        final class Reader {
            var task: Task<Void, Never>?
        }
        func makeCoordinator() -> Reader { Reader() }
        func makeUIView(context: Context) -> FloorSurface { FloorSurface(frame: .zero) }
        func updateUIView(_ view: FloorSurface, context: Context) {
            view.insets = insets
            view.isCalm = isCalm
            view.dress(look)
            if let laid { view.lay(laid, chairs: chairs) }
            #if DEBUG
                view.onThree = onThree
            #endif
            let reader = context.coordinator
            if onTimes == nil {
                reader.task?.cancel()
                reader.task = nil
            } else if reader.task == nil, let onTimes {
                // Four times a second, whether or not anything is drawn, so that it is seen to stand still.
                reader.task = Task { [weak view] in
                    while !Task.isCancelled, let view {
                        onTimes(view.times.told, view.drawnAt)
                        try? await Task.sleep(for: .milliseconds(250))
                    }
                }
            }
        }
        static func dismantleUIView(_ view: FloorSurface, coordinator: Reader) { coordinator.task?.cancel() }
    }
#endif
