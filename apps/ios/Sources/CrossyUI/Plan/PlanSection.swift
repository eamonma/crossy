// "Your plan" in Settings: the plan's name, and for each thing that is counted how many are left, when the count
// resets and a square for each. Asking for a puzzle puts the puzzle's own black squares in one, and pressing
// them opens its room.
//
// A section of the first page and not a page of its own: there is one thing to read, it is read at a glance, and
// a row that led to it would have to say most of it.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// What Settings needs to show the plan.
public struct PlanOnSettings {
    let plan: PlanModel
    /// The person came to read their plan, so the section is brought into view.
    let isWanted: Bool
    let onOpenGame: (_ gameId: String) -> Void

    @MainActor public init(plan: PlanModel, isWanted: Bool, onOpenGame: @escaping (String) -> Void) {
        self.plan = plan
        self.isWanted = isWanted
        self.onOpenGame = onOpenGame
    }
}

@available(iOS 17.0, macOS 14.0, *)
struct PlanSection: View {
    let on: PlanOnSettings
    let g: SettingsGround
    static let id = "plan"

    private var plan: PlanModel { on.plan }

    var body: some View {
        Section {
            if let usage = plan.shown {
                PlanNameRow(plan: usage.plan)
                    .settingsRow(g)
                    // Whoever reads their plan here has no need of a card that says so.
                    .onAppear { plan.closeCard() }
                    .onChange(of: plan.card != nil) { plan.closeCard() }
                    .id(Self.id)
                ForEach(usage.limits, id: \.name) { limit in
                    PlanLimitRow(limit: limit, plan: usage.plan, g: g, onOpenGame: on.onOpenGame)
                        .settingsRow(g)
                }
            } else if plan.hasFailed {
                SettingsErrorLine(text: Copy.plan.loadFailed)
                    .settingsRow(g)
                    .id(Self.id)
                Button {
                    Task { await plan.retry() }
                } label: {
                    Text(verbatim: Copy.plan.retry).foregroundStyle(g.ink)
                }
                .settingsRow(g)
            } else {
                PlanLoadingRows(g: g)
            }
        } header: {
            Text(verbatim: Copy.plan.title).foregroundStyle(g.explanation)
        }
    }
}

/// How tall the name's line is, drawn or set, and how tall the drawn name stands in it.
private let nameLine: CGFloat = 41
private let nameHeight: CGFloat = 38

@available(iOS 17.0, macOS 14.0, *)
private struct PlanNameRow: View {
    let plan: Plan
    @Environment(\.gridGround) private var ground
    @ScaledMetric(relativeTo: .largeTitle) private var line = nameLine
    @ScaledMetric(relativeTo: .largeTitle) private var height = nameHeight

    var body: some View {
        Group {
            if plan == .deluxe {
                DeluxeName().frame(maxHeight: height)
            } else {
                Text(verbatim: PlanWords.name(plan))
                    .font(.largeTitle.bold())
                    .lineLimit(1)
                    .minimumScaleFactor(0.4)
            }
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
        .frame(maxWidth: .infinity, minHeight: line, alignment: .leading)
        .padding(.vertical, 8)
        .accessibilityIdentifier("plan-name")
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct PlanLimitRow: View {
    let limit: LimitUsage
    let plan: Plan
    let g: SettingsGround
    let onOpenGame: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        thing
                        Spacer(minLength: 0)
                        left
                    }
                    VStack(alignment: .leading, spacing: 0) {
                        thing
                        left
                    }
                }
                // "Tomorrow" is today after midnight.
                TimelineView(.everyMinute) { context in
                    Text(verbatim: PlanWords.line(limit, now: context.date))
                        .font(.footnote)
                        .foregroundStyle(g.explanation)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("plan-limit")
            if let squares = PlanSquare.of(limit) {
                PlanSquares(squares: squares, plan: plan, onOpenGame: onOpenGame)
            } else {
                bar
            }
        }
        .padding(.vertical, 8)
    }

    private var thing: some View { Text(verbatim: PlanWords.thing(limit.name)).foregroundStyle(g.ink) }
    private var left: some View {
        Text(verbatim: PlanWords.left(limit)).monospacedDigit().foregroundStyle(g.ink)
    }

    private var bar: some View {
        Capsule().fill(g.ink.opacity(0.14))
            .overlay(alignment: .leading) {
                GeometryReader { box in
                    Capsule().fill(g.ink)
                        .frame(width: box.size.width * CGFloat(limit.left) / CGFloat(max(1, limit.count)))
                }
            }
            .frame(height: 6)
            .clipShape(Capsule())
            .accessibilityHidden(true)
    }
}

/// A run of squares, as in a grid: the puzzles, a black square for one that became none, and open ones.
@available(iOS 17.0, macOS 14.0, *)
private struct PlanSquares: View {
    let squares: [PlanSquare]
    let plan: Plan
    let onOpenGame: (String) -> Void
    @Environment(\.gridGround) private var ground

    private static let columns = Array(repeating: GridItem(.flexible(), spacing: 8), count: 5)

    var body: some View {
        LazyVGrid(columns: Self.columns, spacing: 8) {
            ForEach(Array(squares.enumerated()), id: \.offset) { _, square in
                switch square {
                case .made(let puzzle): made(puzzle)
                case .used: Color(rgb: ground.silhouette.block).modifier(Place(ground: ground))
                case .open:
                    Group {
                        if plan == .deluxe {
                            DeluxeRing().fill(Color(rgb: ground.tokens.ink).opacity(0.12))
                        } else {
                            Color.clear
                        }
                    }
                    .modifier(Place(ground: ground))
                }
            }
        }
    }

    private func made(_ puzzle: UsedPuzzle) -> some View {
        Button {
            onOpenGame(puzzle.gameId)
        } label: {
            PuzzleSilhouetteView(
                rows: puzzle.mask.count, cols: puzzle.mask.first?.count ?? 0, mask: puzzle.mask, ground: ground)
                .aspectRatio(1, contentMode: .fit)
                .planEdge(ground)
                .contentShape(Rectangle())
        }
        // Or a press anywhere in the row would press every one of them.
        .buttonStyle(CrewPressStyle())
        .accessibilityLabel(Text(verbatim: Copy.plan.openPuzzle(title: PlanWords.title(puzzle))))
    }

    /// How many are left is said over the squares.
    private struct Place: ViewModifier {
        let ground: GridGround
        func body(content: Content) -> some View {
            content.aspectRatio(1, contentMode: .fit).planEdge(ground).accessibilityHidden(true)
        }
    }
}

/// As tall as what comes, so nothing under it moves.
@available(iOS 17.0, macOS 14.0, *)
private struct PlanLoadingRows: View {
    let g: SettingsGround
    @ScaledMetric(relativeTo: .largeTitle) private var line = nameLine

    var body: some View {
        block(6).frame(width: 150, height: line - 8)
            .frame(maxWidth: .infinity, minHeight: line, alignment: .leading)
            .padding(.vertical, 8)
            .loadingRegion(Copy.plan.loading)
            .settingsRow(g)
            .id(PlanSection.id)
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                words(.body, width: 0.36)
                words(.footnote, width: 0.6)
            }
            HStack(spacing: 8) {
                ForEach(0..<5, id: \.self) { _ in block(4).aspectRatio(1, contentMode: .fit) }
            }
        }
        .padding(.vertical, 8)
        .accessibilityHidden(true)
        .settingsRow(g)
    }

    private func block(_ radius: CGFloat) -> some View {
        BlankBlock(RoundedRectangle(cornerRadius: radius, style: .continuous), ground: g.ground)
    }

    /// A bar in the box of a real line, at any size of text.
    private func words(_ font: Font, width: CGFloat) -> some View {
        Text(verbatim: " ").font(font).hidden()
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay {
                GeometryReader { box in
                    block(3).frame(width: box.size.width * width, height: box.size.height * 0.55)
                        .frame(maxHeight: .infinity)
                }
            }
    }
}
