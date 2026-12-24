// One puzzle card (the library tab): geometry fingerprint, title, author, and the
// one action that starts a fresh game from this upload (POST /games, the
// replay-without-reupload path the empty state points at; the web gallery mirrors
// it). The card is paper, not glass (DESIGN.md §1). It carries no people row — a
// puzzle has no members, and people are the only color a card earns — so the action
// is the card's only tint-free control.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// A puzzle as the card renders it, plain data (the RoomCardModel pattern: CrossyUI
/// names its own types, protocol twins stay in their ring, AD-2). The composition
/// root maps `GET /puzzles` rows here.
public struct PuzzleCardModel: Identifiable, Equatable, Sendable {
    public let puzzleId: String
    /// Display metadata, null when the document carried none (§12).
    public let title: String?
    public let author: String?
    public let rows: Int
    public let cols: Int
    /// The puzzle's black squares, pattern only (INV-6), as a room card has them. Empty from a
    /// server that sends none, which draws the bare lattice.
    public let mask: [String]

    public var id: String { puzzleId }

    public init(puzzleId: String, title: String?, author: String?, rows: Int, cols: Int, mask: [String]) {
        self.puzzleId = puzzleId
        self.title = title
        self.author = author
        self.rows = rows
        self.cols = cols
        self.mask = mask
    }

    /// The headline: the title when the document carried one, else the honest
    /// geometry (the RoomCard fallback, same words).
    public var headline: String {
        if let title, !title.isEmpty { return title }
        return Copy.puzzles.untitled(cols: cols, rows: rows)
    }

    /// The author under the title, absent rather than empty when the document
    /// carried none.
    public var subline: String? {
        guard let author, !author.isEmpty else { return nil }
        return author
    }
}

/// The card itself: the room card's paper grammar with a trailing "New game" action.
/// The face and facts lead; the action follows, in flight while its `POST /games` is
/// out (the label reads puzzles.starting and the control is inert, so a double tap never
/// fires a second create). A per-card failure line reads beneath, inline, no toast.
/// Loading (`PuzzleCard.loading`), the same body draws blank paper in each slot, the
/// action included, so the loaded card lands on the frame its placeholder held.
public struct PuzzleCard: View {
    /// nil while the library's first load is out.
    private let model: PuzzleCardModel?
    private let ground: GridGround
    private let showsBlocks: Bool
    private let starting: Bool
    private let failure: String?
    private let onStart: () -> Void

    public init(
        model: PuzzleCardModel,
        ground: GridGround,
        showsBlocks: Bool = false,
        starting: Bool = false,
        failure: String? = nil,
        onStart: @escaping () -> Void = {}
    ) {
        self.model = model
        self.ground = ground
        self.showsBlocks = showsBlocks
        self.starting = starting
        self.failure = failure
        self.onStart = onStart
    }

    private init(loadingOn ground: GridGround) {
        self.model = nil
        self.ground = ground
        self.showsBlocks = false
        self.starting = false
        self.failure = nil
        self.onStart = {}
    }

    /// The card before its puzzle arrives: the typical upload's lines (a title and an
    /// author) and the action's footprint.
    public static func loading(ground: GridGround) -> PuzzleCard {
        PuzzleCard(loadingOn: ground)
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 14) {
                Group {
                    if let model, showsBlocks {
                        PuzzleSilhouetteView(
                            rows: model.rows, cols: model.cols, mask: model.mask, ground: ground)
                    } else if let model {
                        GeometryFingerprintView(rows: model.rows, cols: model.cols, ground: ground)
                    } else {
                        BlankBlock(Rectangle(), ground: ground)
                    }
                }
                .frame(width: 52, height: 52)

                VStack(alignment: .leading, spacing: 4) {
                    if let model {
                        Text(verbatim: model.headline)
                            .font(CardLineStyle.headline.font)
                            .foregroundStyle(Color(rgb: ground.tokens.ink))
                            .lineLimit(1)
                        if let subline = model.subline {
                            Text(verbatim: subline)
                                .font(CardLineStyle.subline.font)
                                .foregroundStyle(Color(rgb: ground.tokens.number))
                                .lineLimit(1)
                        }
                    } else {
                        BlankLine(.headline, width: 0.7, ground: ground)
                        BlankLine(.subline, width: 0.45, ground: ground)
                    }
                }
                Spacer(minLength: 0)

                startButton
            }

            if let failure {
                Text(verbatim: failure)
                    .font(.system(size: 13))
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .background(CardPaper(cornerRadius: 16, ground: ground))
    }

    /// The one control: a quiet ink capsule (paper's own ink token, no glass, no
    /// color). In flight it reads puzzles.starting and disables, so a double tap never
    /// fires a second `POST /games`. Loading, a blank capsule holds the button's own
    /// footprint (its label measured, never drawn) and nothing is tappable.
    @ViewBuilder
    private var startButton: some View {
        if let model {
            Button(action: onStart) {
                startFace(starting ? Copy.puzzles.starting : Copy.puzzles.start)
                    .foregroundStyle(Color(rgb: ground.tokens.cell))
                    .background(
                        Capsule().fill(Color(rgb: ground.tokens.ink))
                            .opacity(starting ? 0.55 : 1))
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .disabled(starting)
            .accessibilityLabel(
                Text(verbatim: Copy.puzzles.startLabel(title: model.headline)))
        } else {
            startFace(Copy.puzzles.start)
                .hidden()
                .background(BlankBlock(Capsule(), ground: ground))
                .accessibilityHidden(true)
        }
    }

    /// The button's label and padding, the one geometry its loaded and blank forms share.
    private func startFace(_ label: String) -> some View {
        Text(verbatim: label)
            .font(.system(size: 14, weight: .semibold))
            .padding(.horizontal, 14)
            .frame(height: 34)
    }
}

#Preview("Puzzle cards, loading beside loaded") {
    let puzzle = PuzzleCardModel(
        puzzleId: "preview", title: "A door left ajar", author: "June Park", rows: 9, cols: 9,
        mask: ["...##....", "....#....", "....#....", "##.....#.", "...#.#...", ".#.....##", "....#....", "....#....", "....##..."])
    return VStack(spacing: 0) {
        ForEach(GridGround.allCases, id: \.self) { ground in
            VStack(spacing: 10) {
                PuzzleCard.loading(ground: ground)
                PuzzleCard(model: puzzle, ground: ground, showsBlocks: true)
            }
            .padding(16)
            .background(Color(rgb: ground.tokens.canvas))
        }
    }
}
