// A stand-in for the camera, debug only (the review harness): the simulator has no camera, so
// the camera sheet's live states cannot be seen there without one. The stand-in answers the
// sheet's CodeCamera with a drawn frame, what a phone held up to a TV across the room would
// see, and can read that frame's code after a moment, as a real scanner would.
//
//   -demoCamera tv        a TV waiting to show a room: its code's squares and its QR
//   -demoCamera invite    a TV in a room's lobby: the board and the join QR
//   -demoCamera off       the camera refused: the card, with the way to Settings
//   -demoCameraReads <ms> the stand-in reads its code that long after the window opens
//   -demoCameraReach <x>  how far the stand-in says it zooms (8 when not given)
//
// It zooms as a lens would: the drawing scales about the window's middle, under the lens's
// darkened corners.
//
// Evidence only: a drawing, never a camera frame, and the code it reads is a fixture's.

#if DEBUG

    import CrossyDesign
    import SwiftUI

    public enum CodeCameraStandIn {
        public enum Scene: String, Sendable {
            case tv, invite, off

            /// What the drawn QR holds, and the stand-in reads.
            var payload: String {
                switch self {
                case .tv, .off: "https://crossy.ing/tv/ABC347"
                case .invite: "https://crossy.ing/AB23CD45"
                }
            }

            var code: String {
                switch self {
                case .tv, .off: "ABC347"
                case .invite: "AB23CD45"
                }
            }
        }

        /// The stand-in a launch line asks for, or nil when it asks for none.
        @MainActor
        public static func requested(_ arguments: [String]) -> CodeCamera? {
            guard let index = arguments.firstIndex(of: "-demoCamera"),
                arguments.indices.contains(index + 1),
                let scene = Scene(rawValue: arguments[index + 1])
            else { return nil }
            if scene == .off {
                return CodeCamera(
                    authority: { false }, view: { _ in AnyView(EmptyView()) }, openSettings: {})
            }
            var reads: Duration?
            if let at = arguments.firstIndex(of: "-demoCameraReads"),
                arguments.indices.contains(at + 1), let ms = Int(arguments[at + 1])
            {
                reads = .milliseconds(ms)
            }
            var reach = CodeZoom.ceiling
            if let at = arguments.firstIndex(of: "-demoCameraReach"),
                arguments.indices.contains(at + 1), let most = Double(arguments[at + 1])
            {
                reach = most
            }
            return CodeCamera(
                authority: { true },
                view: { feed in
                    AnyView(
                        CodeCameraStandInFrame(
                            scene: scene, reads: reads, reach: reach, feed: feed))
                },
                openSettings: {})
        }
    }

    /// The drawn frame: a wall at night, a TV a little off square, its QR in the middle of the
    /// picture where a person would hold it.
    @available(iOS 17.0, macOS 14.0, *)
    struct CodeCameraStandInFrame: View {
        let scene: CodeCameraStandIn.Scene
        let reads: Duration?
        let reach: Double
        let feed: CodeCameraFeed

        var body: some View {
            Canvas { context, size in
                draw(&context, size: size)
            }
            .scaleEffect(feed.zoom)
            .animation(feed.ramp ? .easeOut(duration: 0.25) : nil, value: feed.zoom)
            .overlay {
                Canvas { context, size in
                    lens(&context, size: size)
                }
            }
            .clipped()
            .onAppear { feed.reach(reach) }
            .task {
                guard let reads else { return }
                try? await Task.sleep(for: reads)
                if !Task.isCancelled { feed.intake(scene.payload) }
            }
        }

        private func draw(_ context: inout GraphicsContext, size: CGSize) {
            let m = min(size.width, size.height)
            let frame = CGRect(origin: .zero, size: size)
            // The wall, and a lamp somewhere to the right.
            context.fill(
                Path(frame),
                with: .linearGradient(
                    Gradient(colors: [
                        Color(red: 0.13, green: 0.12, blue: 0.14),
                        Color(red: 0.05, green: 0.05, blue: 0.07),
                    ]),
                    startPoint: .zero, endPoint: CGPoint(x: 0, y: size.height)))
            context.fill(
                Path(frame),
                with: .radialGradient(
                    Gradient(colors: [
                        Color(red: 0.85, green: 0.64, blue: 0.23).opacity(0.22), .clear,
                    ]),
                    center: CGPoint(x: size.width * 1.02, y: size.height * 0.08),
                    startRadius: 0, endRadius: m * 1.1))

            context.translateBy(x: size.width / 2, y: size.height / 2)
            context.rotate(by: .degrees(-2.5))

            // The TV: its right and lower edges are in the picture, the rest runs off it.
            let screen = CGRect(x: -2.2 * m, y: -1.2 * m, width: 2.6 * m, height: 1.58 * m)
            context.fill(
                Path(roundedRect: screen.insetBy(dx: -0.025 * m, dy: -0.025 * m), cornerRadius: 0.03 * m),
                with: .color(Color(red: 0.02, green: 0.02, blue: 0.03)))
            context.fill(
                Path(roundedRect: screen, cornerRadius: 0.012 * m),
                with: .linearGradient(
                    Gradient(colors: [
                        Color(red: 0.09, green: 0.10, blue: 0.15),
                        Color(red: 0.055, green: 0.063, blue: 0.09),
                    ]),
                    startPoint: CGPoint(x: screen.minX, y: screen.minY),
                    endPoint: CGPoint(x: screen.maxX, y: screen.maxY)))

            switch scene {
            case .tv, .off: squares(&context, m: m)
            case .invite: board(&context, m: m)
            }
            qr(&context, m: m)
        }

        /// The lens: darker toward the corners, whatever the zoom.
        private func lens(_ context: inout GraphicsContext, size: CGSize) {
            let m = min(size.width, size.height)
            let frame = CGRect(origin: .zero, size: size)
            context.fill(
                Path(frame),
                with: .radialGradient(
                    Gradient(colors: [.clear, .black.opacity(0.45)]),
                    center: CGPoint(x: size.width / 2, y: size.height / 2),
                    startRadius: m * 0.45, endRadius: max(size.width, size.height) * 0.85))
        }

        private var bone: Color { Color(red: 0.93, green: 0.92, blue: 0.89) }

        /// The QR on its plate, in the middle of the picture.
        private func qr(_ context: inout GraphicsContext, m: CGFloat) {
            let side = 0.27 * m
            let plate = CGRect(x: -side / 2, y: -side / 2, width: side, height: side)
            context.fill(Path(roundedRect: plate, cornerRadius: side * 0.06), with: .color(bone))
            guard let matrix = InviteQR.matrix(for: scene.payload) else { return }
            let quiet = 2
            let module = side / CGFloat(matrix.size + quiet * 2)
            var dark = Path()
            for (y, row) in matrix.modules.enumerated() {
                for (x, on) in row.enumerated() where on {
                    dark.addRect(
                        CGRect(
                            x: plate.minX + CGFloat(x + quiet) * module,
                            y: plate.minY + CGFloat(y + quiet) * module,
                            // A hair over, so neighbours meet without a seam.
                            width: module + 0.3, height: module + 0.3))
                }
            }
            context.fill(dark, with: .color(Color(red: 0.07, green: 0.07, blue: 0.09)))
            if scene == .invite {
                let code = scene.code
                let spaced = String(code.prefix(4)) + " " + String(code.suffix(4))
                context.draw(
                    Text(verbatim: spaced)
                        .font(.system(size: 0.05 * m, weight: .semibold, design: .monospaced))
                        .foregroundColor(bone.opacity(0.9)),
                    at: CGPoint(x: 0, y: side / 2 + 0.06 * m))
            }
        }

        /// A waiting TV's code: six squares in two threes, to the left of the QR.
        private func squares(_ context: inout GraphicsContext, m: CGFloat) {
            let side = 0.17 * m
            let gap = 0.02 * m
            let group = 0.08 * m
            var x = -0.24 * m - 6 * side - 4 * gap - group
            let y = -side / 2
            for (index, glyph) in scene.code.enumerated() {
                let cell = CGRect(x: x, y: y, width: side, height: side)
                context.fill(
                    Path(roundedRect: cell, cornerRadius: side * 0.08),
                    with: .color(Color(red: 0.19, green: 0.21, blue: 0.25)))
                context.draw(
                    Text(verbatim: String(glyph))
                        .font(.system(size: side * 0.62, weight: .medium))
                        .foregroundColor(bone),
                    at: CGPoint(x: cell.midX, y: cell.midY))
                x += side + (index == 2 ? group : gap)
            }
        }

        /// A lobby's board: slate squares and a few blocks, to the left of the join QR.
        private func board(_ context: inout GraphicsContext, m: CGFloat) {
            let cell = 0.15 * m
            let line = 0.009 * m
            let blocks: Set<Int> = [3, 9, 16, 22, 30, 37, 45, 51]
            for row in 0..<7 {
                for column in 0..<8 {
                    let rect = CGRect(
                        x: -0.26 * m - CGFloat(8 - column) * cell,
                        y: -0.62 * m + CGFloat(row) * cell, width: cell - line, height: cell - line)
                    let block = blocks.contains(row * 8 + column)
                    context.fill(
                        Path(rect),
                        with: .color(
                            block
                                ? Color(red: 0.016, green: 0.016, blue: 0.03)
                                : Color(red: 0.19, green: 0.21, blue: 0.25)))
                }
            }
        }
    }

#endif
