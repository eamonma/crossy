// The picture over "Make room for cross-references", drawn (MakeRoomPicture holds the facts, the
// clock and the colours). It sits on the plate the other Solving demos use. No ink frame, no
// letters, no initials: everything here but the named word or the friends is a hairline or quiet
// type. Replay is an icon in the corner, so that the label does not compete.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct MakeRoomPictureView: View {
    let isOn: Bool
    let accentColor: CrossyDesign.RGBColor
    let markStyle: BoardMarkStyle
    let g: SettingsGround

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var play: MakeRoomPlay
    /// Bumped when a change ends, so the picture stops drawing frames.
    @State private var tick = 0

    init(
        isOn: Bool, accentColor: CrossyDesign.RGBColor, markStyle: BoardMarkStyle,
        g: SettingsGround
    ) {
        self.isOn = isOn
        self.accentColor = accentColor
        self.markStyle = markStyle
        self.g = g
        _play = State(initialValue: MakeRoomPlay(isOn: isOn))
    }

    private static let cell: CGFloat = 40
    /// Room over the grid for the clue.
    private static let gridTop: CGFloat = 24
    private static let hairline: CGFloat = 1
    static let designSize = CGSize(
        width: cell * CGFloat(MakeRoomPicture.columns) + hairline,
        height: gridTop + cell * CGFloat(MakeRoomPicture.rows) + hairline)

    var body: some View {
        let _ = tick
        let renderedAt = Date().timeIntervalSinceReferenceDate
        let moving = play.restsAt.map { renderedAt < $0 } ?? false
        TimelineView(.animation(minimumInterval: nil, paused: !moving)) { timeline in
            // A paused timeline keeps the date it stopped at, so never before this render.
            let now = max(timeline.date.timeIntervalSinceReferenceDate, renderedAt)
            let frame = play.frame(at: now)
            Canvas { context, size in
                let scale = size.width / Self.designSize.width
                context.scaleBy(x: scale, y: scale)
                draw(frame, &context)
            }
        }
        .aspectRatio(Self.designSize.width / Self.designSize.height, contentMode: .fit)
        .frame(maxWidth: Self.designSize.width)
        .padding(.top, 12)
        .padding(.bottom, 16)
        .frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(g.canvas))
        // The explanation under the switch says it; VoiceOver reads the explanation.
        .accessibilityHidden(true)
        .overlay(alignment: .topTrailing) { replay }
        .onChange(of: isOn) { _, isOn in
            play.press(
                isOn: isOn, at: Date().timeIntervalSinceReferenceDate, reduceMotion: reduceMotion)
        }
        .onChange(of: reduceMotion) { _, still in if still { play = MakeRoomPlay(isOn: isOn) } }
        .onDisappear { play = MakeRoomPlay(isOn: isOn) }
        .task(id: play) {
            guard let end = play.restsAt else { return }
            let left = end - Date().timeIntervalSinceReferenceDate
            try? await Task.sleep(for: .seconds(max(0, left) + 0.02))
            if !Task.isCancelled { tick &+= 1 }
        }
    }

    @ViewBuilder
    private var replay: some View {
        if !reduceMotion {
            Button {
                play.replay(at: Date().timeIntervalSinceReferenceDate)
            } label: {
                Image(systemName: "arrow.counterclockwise")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(g.explanation)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(verbatim: Copy.settings.solving.replay))
        }
    }

    private func draw(_ frame: MakeRoomPicture.Frame, _ context: inout GraphicsContext) {
        let paint = MakeRoomPaint(ground: g.ground, you: accentColor, style: markStyle)
        let edge = Self.hairline / 2
        func rect(_ square: Int) -> CGRect {
            CGRect(
                x: edge + Self.cell * CGFloat(square % MakeRoomPicture.columns),
                y: edge + Self.gridTop + Self.cell * CGFloat(square / MakeRoomPicture.columns),
                width: Self.cell, height: Self.cell)
        }
        let squares = 0..<(MakeRoomPicture.columns * MakeRoomPicture.rows)
        for square in squares {
            context.fill(Path(rect(square)), with: .color(Color(rgb: paint.square(square, frame))))
        }
        var lattice = Path()
        for square in squares { lattice.addRect(rect(square)) }
        context.stroke(
            lattice, with: .color(Color(rgb: g.ground.board.gridLine)), lineWidth: Self.hairline)

        for square in squares {
            guard let dot = paint.dot(square, frame) else { continue }
            let box = rect(square)
            let radius = Self.cell * MakeRoomPaint.dotRadius
            context.fill(
                Path(
                    ellipseIn: CGRect(
                        x: box.midX - radius, y: box.midY - radius, width: radius * 2,
                        height: radius * 2)),
                with: .color(Color(rgb: dot)))
        }

        context.stroke(
            Path(rect(frame.you).insetBy(dx: 2.5, dy: 2.5)), with: .color(g.explanation),
            lineWidth: 1.5)

        let first = MakeRoomPicture.named[0]
        context.draw(
            Text(verbatim: "\(MakeRoomPicture.number)")
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(Color(rgb: paint.number(on: paint.square(first, frame)))),
            at: CGPoint(x: rect(first).minX + 4, y: rect(first).minY + 3), anchor: .topLeading)
        if frame.showsClue {
            context.draw(
                Text(verbatim: Copy.settings.solving.board.makeRoom.clue)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(g.explanation),
                at: CGPoint(x: edge, y: Self.gridTop - 6), anchor: .bottomLeading)
        }
    }
}
