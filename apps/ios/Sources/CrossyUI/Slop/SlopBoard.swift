// The plain board: black squares moving while patterns are tried, then the room's own grid with the pattern that
// is final, on the very frame it will be solved in.

#if os(iOS)
    import CrossyDesign
    import CrossySlop
    import CrossyStore
    import SwiftUI

    extension SlopPattern {
        var grid: GridPuzzle { GridPuzzle(rows: size, cols: size, blocks: blocks, numbers: numbers) }
    }

    /// What a waiting room is laid out from: the solving screen's own layout.
    struct SlopFrame: Equatable {
        let layout: SolveLayout
        let size: Int
        var screen: CGSize { layout.screen }
        var board: CGRect { layout.boardFrame(rows: size, cols: size) }
        var slot: CGRect { layout.clueSlot }
        var bottom: CGFloat { max(layout.safeArea.bottom, 16) }

        init(_ proxy: GeometryProxy, text: DynamicTypeSize, size: Int) {
            let insets = proxy.safeAreaInsets
            layout = SolveLayout.make(
                screen: CGSize(
                    width: proxy.size.width + insets.leading + insets.trailing,
                    height: proxy.size.height + insets.top + insets.bottom),
                safeArea: SolveSafeArea(top: insets.top, bottom: insets.bottom), textSize: SlotTextSize(text))
            self.size = size
        }
        func cell(at point: CGPoint) -> Int? {
            guard board.contains(point) else { return nil }
            let side = board.width / CGFloat(size)
            let col = min(size - 1, Int((point.x - board.minX) / side))
            let row = min(size - 1, Int((point.y - board.minY) / side))
            return row * size + col
        }
        func square(_ cell: Int) -> CGRect {
            let side = board.width / CGFloat(size)
            return CGRect(
                x: board.minX + CGFloat(cell % size) * side, y: board.minY + CGFloat(cell / size) * side, width: side,
                height: side)
        }
    }

    extension View {
        /// Stands at a frame of the screen.
        func placed(_ frame: CGRect) -> some View {
            self.frame(width: max(0, frame.width), height: max(0, frame.height)).position(x: frame.midX, y: frame.midY)
        }
    }

    struct SlopBoard: View {
        let blocks: [SlopBlock]
        let pattern: SlopPattern?
        let frame: SlopFrame
        let ground: GridGround
        let isStill: Bool
        /// Nobody is in it: the room's grid draws from a store, and this one stays empty.
        @State private var store = GameStore()

        var body: some View {
            ZStack {
                tried.placed(frame.board)
                if let pattern {
                    CrossyGridView(
                        store: store, puzzle: pattern.grid, ground: ground, selection: nil,
                        occlusion: frame.layout.gridOcclusion(rows: frame.size, cols: frame.size),
                        onPlaceCursor: { _ in })
                        .placed(frame.layout.gridViewport)
                        .mask { Rectangle().placed(frame.board.insetBy(dx: -0.5, dy: -0.5)) }
                        .transition(.opacity.animation(.easeOut(duration: 0.25).delay(isStill ? 0 : 0.35)))
                }
            }
            .allowsHitTesting(false)
        }

        private var tried: some View {
            let side = frame.board.width / CGFloat(frame.size)
            return ZStack(alignment: .topLeading) {
                Rectangle().fill(Color(rgb: ground.board.cell))
                ForEach(blocks) { block in
                    Rectangle().fill(Color(rgb: ground.board.block))
                        .frame(width: side, height: side)
                        .scaleEffect(block.isOn ? 1 : 0.2)
                        .opacity(block.isOn ? 1 : 0)
                        .offset(x: CGFloat(block.cell % frame.size) * side, y: CGFloat(block.cell / frame.size) * side)
                }
                // With less motion a pattern changes by a short fade, and nothing slides.
                .id(isStill ? blocks.filter(\.isOn).map(\.cell).hashValue : 0)
                .transition(.opacity)
                .animation(
                    isStill ? .easeOut(duration: 0.2) : .spring(response: 0.42, dampingFraction: 0.78), value: blocks)
                Canvas { context, size in
                    var lines = Path()
                    for i in 0...frame.size {
                        let at = CGFloat(i) * side
                        lines.move(to: CGPoint(x: at, y: 0))
                        lines.addLine(to: CGPoint(x: at, y: size.height))
                        lines.move(to: CGPoint(x: 0, y: at))
                        lines.addLine(to: CGPoint(x: size.width, y: at))
                    }
                    context.stroke(lines, with: .color(Color(rgb: ground.board.gridLine)), lineWidth: 1)
                }
            }
            .clipped()
        }
    }
#endif
