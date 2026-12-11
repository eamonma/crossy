// A word's detail in the bay (design/post-game/ENDGAME-SURFACE.md section 5): the word alone
// replays on the board with every try, wrong letters and erasures included, while its strip fills
// in step. It is a detour: it takes the log's space, the log stays beneath it, and one press
// returns to where the log was.
//
// The strip shows who typed what by colour, as the board does. Its spoken form is one line of
// counts and never names who typed a wrong letter.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The detail's state: which word, and its replay's clock.
struct WordDetailState: Equatable {
    let word: EndgameWord
    /// When the replay began on the reference clock, or nil when it shows the word whole.
    var startedAt: TimeInterval?
    /// The board's play was running when the detail opened, and resumes when it closes.
    let resumePlay: Bool
}

struct WordDetailView: View {
    let replay: EndgameWordReplay
    let word: EndgameWord
    /// Keystrokes landed so far.
    let step: Int
    let running: Bool
    /// The first pick that belongs to the word, if any.
    let pick: RenderedPick?
    let people: EndgamePeople
    let ground: GridGround
    let onBack: () -> Void
    let onReplay: () -> Void
    let onMove: (Int) -> Void

    /// The most tries shown under a square before the rest become a count.
    static let triesShown = 3

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var label: String { EndgameSentences.clueName(word.clue) }

    private var timeText: String {
        if running, step > 0 {
            return EndgameSentences.clockDigits(replay.keystrokes[step - 1].atSeconds)
        }
        guard let span = replay.span else { return "" }
        return Copy.endgame.word.span(
            first: EndgameSentences.clockDigits(span.first),
            last: EndgameSentences.clockDigits(span.last))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Button(action: onBack) {
                    HStack(spacing: 4) {
                        Image(systemName: "chevron.left")
                            .font(.system(size: 15, weight: .semibold))
                        Text(verbatim: Copy.endgame.word.back)
                            .font(.system(.subheadline, weight: .semibold))
                    }
                    .frame(minWidth: BayMetrics.target, minHeight: BayMetrics.target, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .foregroundStyle(ink)
                Spacer(minLength: 8)
                Button(action: onReplay) {
                    HStack(spacing: 6) {
                        Image(systemName: running ? "arrow.counterclockwise" : "play.fill")
                            .font(.system(size: 12, weight: .bold))
                        Text(verbatim: running ? Copy.endgame.word.again : Copy.endgame.word.replay(label: label))
                            .font(.system(.footnote, weight: .semibold))
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 34)
                    .foregroundStyle(Color(rgb: ground.board.cell))
                    .background(Capsule().fill(ink))
                    .frame(minHeight: BayMetrics.target)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressScale())
            }

            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(verbatim: label)
                                .font(.system(.title3, weight: .semibold))
                            Spacer(minLength: 8)
                            Text(verbatim: timeText)
                                .font(.system(.footnote, weight: .medium).monospacedDigit())
                                .foregroundStyle(ink.opacity(0.6))
                                .contentTransition(.numericText())
                        }
                        if let text = word.text, !text.isEmpty {
                            Text(verbatim: text)
                                .font(.system(.subheadline))
                                .foregroundStyle(ink.opacity(0.6))
                                .lineLimit(1)
                        }
                    }
                    .foregroundStyle(ink)
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(.isHeader)

                    strip

                    Text(
                        verbatim: [
                            Copy.endgame.word.squares(count: word.cells.count),
                            Copy.endgame.word.typed(count: replay.typed),
                            Copy.endgame.word.people(count: replay.people),
                        ].joined(separator: " \u{00B7} ")
                    )
                    .font(.system(.footnote, weight: .medium).monospacedDigit())
                    .foregroundStyle(ink.opacity(0.55))

                    if let pick {
                        PickCaption(
                            parts: pick.parts, people: people,
                            font: .system(.subheadline, weight: .medium)
                        )
                        .foregroundStyle(ink)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(Text(verbatim: pick.text))
                    }
                }
                .padding(.bottom, 12)
            }
            .scrollIndicators(.hidden)
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: label))
    }

    /// The deepest pile of tries under any square, at most three.
    private var deepest: (tries: Int, more: Bool) {
        let counts = word.cells.map { replay.tape($0, step: step).tries.count }
        let most = counts.max() ?? 0
        return (min(Self.triesShown, most), most > Self.triesShown)
    }

    /// One column per square: the square as it stands at this step, and under it the tries
    /// before it, newest first.
    private var strip: some View {
        GeometryReader { proxy in
            let n = max(1, word.cells.count)
            let gap: CGFloat = 4
            let side = min(40, (proxy.size.width - gap * CGFloat(n - 1)) / CGFloat(n))
            HStack(alignment: .top, spacing: gap) {
                ForEach(word.cells, id: \.self) { cell in
                    let tape = replay.tape(cell, step: step)
                    VStack(spacing: 3) {
                        StripSquare(
                            value: tape.standing?.value, correct: tape.standing?.correct ?? false,
                            color: tape.standing.map { people.color($0.correct ? (ownerOf(cell) ?? $0.userId) : $0.userId) },
                            erased: false, side: side, ground: ground)
                        ForEach(Array(tape.tries.prefix(Self.triesShown).enumerated()), id: \.offset) { _, t in
                            StripSquare(
                                value: t.0.value, correct: t.0.correct, color: people.color(t.0.userId),
                                erased: t.erased, side: side * 0.66, ground: ground)
                        }
                        if tape.tries.count > Self.triesShown {
                            Text(verbatim: Copy.endgame.word.more(count: tape.tries.count - Self.triesShown))
                                .font(.system(size: max(9, side * 0.28), weight: .semibold).monospacedDigit())
                                .foregroundStyle(ink.opacity(0.5))
                        }
                    }
                    .frame(width: side)
                }
            }
        }
        .frame(height: stripHeight)
        // The strip is drawn for the eye; its spoken form is the line of counts below it, which
        // never names who typed a wrong letter.
        .accessibilityHidden(true)
    }

    private var stripHeight: CGFloat {
        // The square and the deepest pile under any square, sized for the widest the strip draws.
        let side: CGFloat = 40
        let d = deepest
        return side + CGFloat(d.tries) * (side * 0.66 + 3) + (d.more ? 16 : 0)
    }

    private func ownerOf(_ cell: Int) -> String? {
        replay.keystrokes.first { $0.cell == cell && $0.first }?.userId
    }
}

/// One square of the strip, drawn by the stage's rules: a wash for a correct letter, a ring for a
/// wrong one. A try that was erased is struck through.
private struct StripSquare: View {
    let value: String?
    let correct: Bool
    let color: CrossyDesign.RGBColor?
    let erased: Bool
    let side: CGFloat
    let ground: GridGround

    var body: some View {
        let scale = side / GridModule.unit
        ZStack {
            Rectangle().fill(Color(rgb: ground.board.cell))
            if let color, value != nil {
                if correct {
                    Rectangle().fill(Color(rgb: color).opacity(StageModule.washAlpha))
                } else {
                    RoundedRectangle(cornerRadius: StageModule.ringRadius * scale)
                        .inset(by: (StageModule.ringInset + StageModule.ringStroke / 2) * scale)
                        .stroke(Color(rgb: color), lineWidth: StageModule.ringStroke * scale)
                }
            }
            if let value {
                Text(verbatim: value)
                    .font(
                        .system(
                            size: GridModule.glyphSize(forLength: value.count) * scale,
                            weight: Font.Weight(cssAxis: ground.glyphWeight)))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
            }
            if erased {
                Path { p in
                    p.move(to: CGPoint(x: side * 0.18, y: side * 0.82))
                    p.addLine(to: CGPoint(x: side * 0.82, y: side * 0.18))
                }
                .stroke(Color(rgb: ground.tokens.ink).opacity(0.7), lineWidth: max(1, 1.4 * scale * 1.5))
            }
        }
        .frame(width: side, height: side)
        .overlay(Rectangle().stroke(Color(rgb: ground.board.gridLine), lineWidth: 0.5))
        .opacity(erased ? 0.6 : 1)
    }
}
