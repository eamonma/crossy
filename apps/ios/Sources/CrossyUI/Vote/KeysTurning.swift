// The keyboard on its way from the letters to two keys and back (VoteLayer.swift).

import CrossyDesign
import SwiftUI

/// How far the keyboard has turned, and whether anybody is typing on it.
@MainActor
@Observable
final class KeyTurn {
    /// 0 letters, 1 two keys. Walked, so that a key typed in the middle turns it back from where it is.
    @ObservationIgnored let glide = FingerGlide()
    var turned: Double { min(1, max(0, glide.presence)) }
    /// Past half way a finger is on the new keys and not on the letters.
    var lettersTakeTouches: Bool { turned < 0.5 }

    /// Nobody is typing, so the keyboard may turn.
    private(set) var isRested = true
    @ObservationIgnored private var resting: Task<Void, Never>?
    /// How long without a key is a rest.
    static let rest = 0.8
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void

    init(sleep: (@MainActor (Duration) async throws -> Void)? = nil) {
        self.sleep = sleep ?? { try await Task.sleep(for: $0) }
    }

    /// A letter's key.
    func press() {
        guard lettersTakeTouches else { return }
        isRested = false
        resting?.cancel()
        resting = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(Self.rest))) != nil, !Task.isCancelled else { return }
            self?.isRested = true
        }
    }

    func go(toKeys: Bool, reduceMotion: Bool) {
        glide.go(to: .zero, presence: toKeys ? 1 : 0, response: reduceMotion ? 0.2 : toKeys ? 0.5 : 0.4)
    }
}

/// The letters' keys on their way to being two: each goes to its own piece of the key on its side, where the
/// pieces meet and are one. Drawn in one pass, for whatever frame the walk is at.
struct KeysTurning: View {
    let turn: KeyTurn
    let layout: SolveLayout
    let two: VoteKeysLayout
    let ground: GridGround

    private struct Piece {
        let from: CGRect
        let to: CGRect
        let letter: String?
        let isKeep: Bool

        func at(_ go: Double) -> CGRect {
            // A little over its own size at the end, so that no seam is left between two of them.
            CGRect(
                x: from.minX + (to.minX - from.minX) * go, y: from.minY + (to.minY - from.minY) * go,
                width: from.width + (to.width - from.width) * go + go * go * 1.2,
                height: from.height + (to.height - from.height) * go + go * go * 1.2)
        }
    }

    /// In the deck's own points.
    private var pieces: [Piece] {
        let deck = layout.deck
        var rows: [[(CGRect, String?)]] = (0..<3).map { row in
            let keys = DeckLayout.keys(row: row)
            let widths = keys.map { DeckLayout.width(of: $0, deckWidth: deck.width) }
            let whole = widths.reduce(0, +) + DeckLayout.keySpacing * CGFloat(keys.count - 1)
            var x = (deck.width - whole) / 2
            let y = layout.letterRows[row].minY - deck.minY
            return zip(keys, widths).map { key, width in
                defer { x += width + DeckLayout.keySpacing }
                var letter: String?
                if case .letter(let one) = key { letter = String(one) }
                return (CGRect(x: x, y: y, width: width, height: layout.metrics.keyHeight), letter)
            }
        }
        let bar = layout.directionBar
        let halves = [
            CGRect(x: bar.minX, y: bar.minY, width: bar.width / 2, height: bar.height),
            CGRect(x: bar.midX, y: bar.minY, width: bar.width / 2, height: bar.height),
        ]
        rows.append(
            ([layout.reactionKey, layout.previousKey] + halves + [layout.nextKey, layout.pencilKey])
                .map { ($0.offsetBy(dx: -deck.minX, dy: -deck.minY), nil) })
        return rows.enumerated().flatMap { row, keys in
            [(two.keep, true), (two.check, false)].flatMap { key, isLeft -> [Piece] in
                let mine = keys.filter { ($0.0.midX < deck.width / 2 - 0.5) == isLeft }
                let width = key.width / CGFloat(max(1, mine.count))
                return mine.enumerated().map { i, one in
                    Piece(
                        from: one.0,
                        to: CGRect(
                            x: key.minX + CGFloat(i) * width, y: key.minY + CGFloat(row) * key.height / 4,
                            width: width, height: key.height / 4),
                        letter: one.1, isKeep: isLeft)
                }
            }
        }
    }

    var body: some View {
        let p = turn.turned
        if p > 0.001, p < 0.999 {
            let pieces = pieces
            let go = p * p * (3 - 2 * p)
            let fill = Color(rgb: ground.keyPaper.fill)
            let ink = Color(rgb: ground.tokens.ink)
            Canvas { context, _ in
                // Whole until the two keys are there to take their place.
                context.opacity = min(1, p / 0.1) * min(1, (1 - p) / 0.06)
                for isKeep in [true, false] {
                    let side = pieces.filter { $0.isKeep == isKeep }
                    let key = isKeep ? two.keep : two.check
                    var paint = context
                    if go > 0.5 {
                        // They become one thing with the key's own corners, and the socket opens in it.
                        let near = (go - 0.5) * 2
                        var outline = side.dropFirst().reduce(side[0].at(go)) { $0.union($1.at(go)) }
                        if near > 0.96 { outline = key }
                        let hole = two.socket.insetBy(
                            dx: two.socket.width / 2 * (1 - near), dy: two.socket.height / 2 * (1 - near))
                        paint.clip(
                            to: Path(roundedRect: outline, cornerRadius: 10 + 10 * near, style: .continuous)
                                .subtracting(Path(roundedRect: hole, cornerRadius: hole.width / 2, style: .continuous)))
                    }
                    for one in side {
                        let at = one.at(go)
                        let shape = Path(roundedRect: at, cornerRadius: 10 * (1 - go), style: .continuous)
                        paint.fill(shape, with: .color(fill))
                        paint.stroke(shape, with: .color(ink.opacity(0.16 * max(0, 1 - go / 0.8))), lineWidth: 1)
                        if let letter = one.letter, p < 0.45 {
                            paint.draw(
                                Text(verbatim: letter).font(.system(size: 21, weight: .regular))
                                    .foregroundStyle(ink.opacity(1 - p / 0.45)),
                                at: CGPoint(x: at.midX, y: at.midY))
                        }
                    }
                }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }
}

/// The real keys, as the turn has them. Until half way they are there to be hit, and a letter hit then turns
/// the keyboard back.
struct LettersAway: ViewModifier {
    let turn: KeyTurn
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        let p = turn.turned
        let takes = turn.lettersTakeTouches
        let shown = reduceMotion ? 1 - p : 1 - min(1, p / 0.12)
        content
            .opacity(takes ? max(0.004, shown) : 0)
            .allowsHitTesting(takes)
            .accessibilityHidden(p > 0.5)
    }
}
