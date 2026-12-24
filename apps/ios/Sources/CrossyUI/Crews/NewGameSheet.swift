// New game as sharing: the puzzle at the top, the reader's crews in a row as in the system share sheet,
// and one press on a crew starts the game. Only for somebody who has a crew to choose; everyone else's New
// game starts at once, as it always has.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import CrossyProtocol
import SwiftUI

struct NewGameSheet: View {
    let puzzle: PuzzleCardModel
    /// The room that has started, and whether it is for a crew.
    let onStarted: (String, Bool) -> Void
    @State private var model: NewGameModel
    @State private var presses = 0
    @State private var avatarCache = AvatarImageCache()
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    init(
        puzzle: PuzzleCardModel, crews: CrewsModel, next: NextGame?, onStarted: @escaping (String, Bool) -> Void
    ) {
        self.puzzle = puzzle
        self.onStarted = onStarted
        _model = State(initialValue: NewGameModel(puzzleId: puzzle.puzzleId, crews: crews, next: next))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                head
                if let problem = model.problem ?? model.line {
                    Text(verbatim: problem).font(.subheadline)
                        .foregroundStyle(model.problem == nil ? ground.crewQuiet : Color(rgb: ground.tokens.ink))
                        .padding(.horizontal, 20)
                        .onChange(of: model.problem) { _, now in
                            if let now { AccessibilityNotification.Announcement(now).post() }
                        }
                }
                VStack(alignment: .leading, spacing: 8) {
                    Text(verbatim: Copy.crews.newGame.with).font(.headline)
                        .foregroundStyle(Color(rgb: ground.tokens.ink)).padding(.horizontal, 20)
                        .accessibilityAddTraits(.isHeader)
                    row
                }
                anyone
            }
            .padding(.top, 32).padding(.bottom, 20)
        }
        .scrollBounceBehavior(.basedOnSize)
        .disabled(model.starting != nil)
        .animation(CrewMotion.settle(reduceMotion), value: model.starting)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        .environment(\.avatarImageCache, avatarCache)
        .sensoryFeedback(.impact(weight: .medium), trigger: presses)
        #if os(iOS)
            .presentationDetents(type.isAccessibilitySize ? [.large] : [.height(430), .large])
            .presentationDragIndicator(.visible)
        #endif
    }

    private var head: some View {
        let layout =
            type.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
            : AnyLayout(HStackLayout(spacing: 14))
        return layout {
            PuzzleSilhouetteView(rows: puzzle.rows, cols: puzzle.cols, mask: puzzle.mask, ground: ground)
                .frame(width: 72, height: 72)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: Copy.puzzles.start).font(.subheadline).foregroundStyle(ground.crewQuiet)
                Text(verbatim: puzzle.headline).font(.title2.bold())
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .accessibilityAddTraits(.isHeader)
            }
        }
        .padding(.horizontal, 20)
    }

    @ViewBuilder private var row: some View {
        if type.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 8) { choices }.padding(.horizontal, 20)
        } else {
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 4) { choices }.padding(.horizontal, 12)
            }
            .scrollIndicators(.hidden)
        }
    }

    private var choices: some View {
        ForEach(model.choices) { choice in
            Button { start(choice.whom) } label: { tile(choice) }
                .buttonStyle(CrewPressStyle())
        }
    }

    private func tile(_ choice: NewGameModel.Choice) -> some View {
        let isChosen = model.starting == choice.whom
        let layout =
            type.isAccessibilitySize
            ? AnyLayout(HStackLayout(spacing: 12)) : AnyLayout(VStackLayout(spacing: 4))
        return layout {
            CrewTable(chairs: choice.chairs, you: model.crews.you, size: 104, isMark: true) {
                if isChosen {
                    PuzzleSilhouetteView(
                        rows: puzzle.rows, cols: puzzle.cols, mask: puzzle.mask, ground: ground)
                        .frame(width: 38, height: 38)
                        .transition(reduceMotion ? .opacity : .scale(scale: 2).combined(with: .opacity))
                }
            }
            .accessibilityHidden(true)
            VStack(spacing: 2) {
                Text(verbatim: choice.title).font(.footnote.weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                if let note = choice.note {
                    Text(verbatim: note).font(.caption2).foregroundStyle(ground.crewQuiet)
                }
            }
            .lineLimit(type.isAccessibilitySize ? nil : 3)
            .multilineTextAlignment(type.isAccessibilitySize ? .leading : .center)
        }
        .frame(width: type.isAccessibilitySize ? nil : 116)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var anyone: some View {
        Button { start(.anyone) } label: {
            HStack(spacing: 12) {
                Image(systemName: "link").font(.system(size: 16, weight: .semibold))
                    .frame(width: 36, height: 36)
                    .background(Color(rgb: ground.tokens.ink).opacity(0.08), in: Circle())
                Text(verbatim: Copy.crews.newGame.anyone).font(.headline)
                Spacer(minLength: 0)
            }
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(CardPaper(cornerRadius: 18, ground: ground))
        }
        .buttonStyle(CrewPressStyle())
        .padding(.horizontal, 20)
    }

    private func start(_ whom: NewGameModel.Whom) {
        presses += 1
        Task {
            if let room = await model.start(with: whom) { onStarted(room, whom != .anyone) }
        }
    }
}
