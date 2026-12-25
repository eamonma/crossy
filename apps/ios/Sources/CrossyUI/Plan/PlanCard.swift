// "Your plan is now Deluxe": one card over the tabs, after an account is put on Deluxe, until it is closed or
// Settings has said the same. It stands where a crew's banner stands (Crews/CrewBanner.swift), on Rooms and
// Puzzles alone, and an invitation goes first.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

public enum PlanCardPlace {
    /// What the crews have to say on this page.
    public enum Invitations: Equatable, Sendable {
        case clear
        case waiting
        /// Nobody has said yet whether there is one.
        case unread
    }

    /// The two lists have room for a card. A board, the page where a puzzle is asked for, the wait for one, a
    /// crew's page and anything under a sheet have none.
    public static func stands(on screen: CrewsScreen, invitations: Invitations) -> Bool {
        guard invitations == .clear else { return false }
        switch screen {
        case .home: return true
        case .elsewhere(let page, let isCovered): return page == CrewsScreen.puzzles && !isCovered
        case .room: return false
        }
    }
}

extension CrewsScreen {
    /// Puzzles, by the name the shell gives it.
    public static let puzzles = "puzzles"
}

extension CrewsModel {
    /// For the plan's card, which waits until the crews have nothing to say.
    public var standing: PlanCardPlace.Invitations {
        guard message == nil, notices.isEmpty else { return .waiting }
        guard isOn else { return .clear }
        guard let placement else { return .unread }
        return placement.count == 0 && placement.band == nil && placement.toast == nil ? .clear : .waiting
    }
}

public struct PlanCard: View {
    private let plan: PlanModel
    private let stands: Bool
    private let onPuzzles: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// `stands`: this page has room for the card now (`PlanCardPlace`). `onPuzzles`: to Puzzles, where a puzzle
    /// is asked for.
    public init(plan: PlanModel, stands: Bool, onPuzzles: @escaping () -> Void) {
        self.plan = plan
        self.stands = stands
        self.onPuzzles = onPuzzles
    }

    public var body: some View {
        Group {
            if stands, let usage = plan.card {
                PlanCardPaper(limits: usage.limits, onPuzzles: toPuzzles, onClose: plan.closeCard)
                    .padding(.horizontal, 16).padding(.bottom, 10)
                    .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(CrewMotion.settle(reduceMotion), value: stands && plan.card != nil)
    }

    /// The card has done its work, and would stand over the puzzles.
    private func toPuzzles() {
        plan.closeCard()
        onPuzzles()
    }
}

private struct PlanCardPaper: View {
    let limits: [LimitUsage]
    let onPuzzles: () -> Void
    let onClose: () -> Void
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var type
    /// The pen has set off.
    @State private var isWritten = false
    @State private var pulled: CGFloat = 0

    /// As many rings as stand in one row.
    private static let run = 5
    private var ink: Color { Color(rgb: ground.tokens.ink) }
    /// A step up from the page at night, in the theme's own hue.
    private var paper: Color {
        let tokens = ground.tokens
        return Color(rgb: ground.isDark ? tokens.cell.mixed(toward: tokens.ink, amount: 0.06) : tokens.cell)
    }
    private var said: String { "\(Copy.plan.now) \(Copy.plan.name.deluxe)" }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: Copy.plan.now)
                .font(.headline)
                .padding(.trailing, 36)
            DeluxeName(written: isWritten || reduceMotion ? 1 : 0)
                .animation(.timingCurve(0.3, 0, 0.2, 1, duration: 0.95).delay(0.2), value: isWritten)
                .padding(.top, 14)
            ForEach(limits, id: \.name) { limit in
                // The largest words need the room.
                if limit.count <= Self.run, limit.puzzles != nil, !type.isAccessibilitySize {
                    Button(action: onPuzzles) { rings(limit.count).contentShape(Rectangle()) }
                        .buttonStyle(CrewPressStyle())
                        .padding(.top, 16)
                }
                Text(verbatim: PlanWords.has(limit))
                    .font(.subheadline)
                    .foregroundStyle(ink.opacity(0.68))
                    .padding(.top, 12)
            }
        }
        .foregroundStyle(ink)
        .fixedSize(horizontal: false, vertical: true)
        .padding(20)
        .frame(maxWidth: 480, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: 28, style: .continuous).fill(paper)
                .shadow(color: .black.opacity(ground.isDark ? 0.4 : 0.14), radius: 16, y: 6)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: said))
        .accessibilityValue(Text(verbatim: limits.map(PlanWords.has).joined(separator: ". ")))
        .accessibilityHint(Text(verbatim: Copy.plan.toPuzzles))
        .accessibilityAction(.default, onPuzzles)
        .accessibilityIdentifier("plan-card")
        .overlay(alignment: .topTrailing) {
            CrewCloseButton(label: Copy.plan.close, action: onClose).padding(6)
                .accessibilityIdentifier("plan-card-close")
        }
        .offset(y: pulled)
        .gesture(pull)
        .accessibilityElement(children: .contain)
        .accessibilityAction(.escape, onClose)
        .onAppear { isWritten = true }
        .task {
            // After whatever the page itself says on arriving.
            guard (try? await Task.sleep(for: .seconds(0.8))) != nil else { return }
            AccessibilityNotification.Announcement(([said] + limits.map(PlanWords.has)).joined(separator: ". ")).post()
        }
    }

    private func rings(_ count: Int) -> some View {
        HStack(spacing: 8) {
            ForEach(0..<Self.run, id: \.self) { place in
                if place < count {
                    let isIn = isWritten || reduceMotion
                    DeluxeRing()
                        .fill(ink)
                        .scaleEffect(isIn ? 1 : 0.6)
                        .opacity(isIn ? 1 : 0)
                        .animation(.easeOut(duration: 0.42).delay(0.7 + 0.07 * Double(place)), value: isIn)
                        .aspectRatio(1, contentMode: .fit)
                        .frame(maxWidth: .infinity)
                        .planEdge(ground)
                } else {
                    Color.clear.frame(maxWidth: .infinity, maxHeight: 0)
                }
            }
        }
    }

    /// Down and off the screen, as a banner of the system's goes.
    private var pull: some Gesture {
        DragGesture(minimumDistance: 8)
            .onChanged { pulled = $0.translation.height > 0 ? $0.translation.height : $0.translation.height / 8 }
            .onEnded { drag in
                if drag.predictedEndTranslation.height > 120 { return onClose() }
                withAnimation(CrewMotion.settle(reduceMotion)) { pulled = 0 }
            }
    }
}

extension View {
    /// The edge of a plan's square, which for an open one is all there is of it.
    func planEdge(_ ground: GridGround) -> some View {
        clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .strokeBorder(Color(rgb: ground.tokens.number), lineWidth: 1)
            }
    }
}
