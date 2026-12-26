// The way in on Puzzles: paper like the cards under it, cut on a slant, and behind the cut the poster is already
// up. While a puzzle is being made the same row leads back into its waiting room, and then says it is ready.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import CrossySlop
import SwiftUI

/// What Puzzles needs to offer Slop, and where its row leads.
public struct SlopOnPuzzles {
    let slop: SlopModel
    let onAsk: () -> Void
    let onRoom: (_ roomId: String) -> Void
    let onGame: (_ gameId: String) -> Void

    @MainActor public init(
        slop: SlopModel, onAsk: @escaping () -> Void, onRoom: @escaping (String) -> Void, onGame: @escaping (String) -> Void
    ) {
        self.slop = slop
        self.onAsk = onAsk
        self.onRoom = onRoom
        self.onGame = onGame
    }
}

/// A waiting room is asked for while this person is looking at Puzzles, and at once when they come back.
struct SlopWatch: ViewModifier {
    let slop: SlopModel?
    @Environment(\.scenePhase) private var phase

    func body(content: Content) -> some View {
        content.task(id: phase == .active) { if phase == .active { await slop?.watch() } }
    }
}

#if os(iOS)
    struct SlopRow: View {
        let on: SlopOnPuzzles
        @State private var stage = SlopStage()
        @State private var isInView = false
        @Environment(\.gridGround) private var ground
        @Environment(\.colorScheme) private var scheme
        @Environment(\.scenePhase) private var phase
        @Environment(\.dynamicTypeSize) private var text
        @ScaledMetric(relativeTo: .subheadline) private var newsSize = SlopNews.rowSize

        private struct Said {
            let title: String
            let line: String
            /// A picture, and so never in what is spoken.
            var news: String? = nil
            let spoken: String
            let press: () -> Void
        }

        var body: some View {
            Group {
                if let said {
                    Button {
                        SlopHand.shared.press()
                        said.press()
                    } label: { card(said) }
                        .buttonStyle(.plain)
                        .accessibilityLabel(said.spoken)
                        .accessibilityIdentifier("slop-row")
                }
            }
        }

        private var said: Said? {
            let slop = on.slop
            if let ready = slop.ready {
                let title = ready.title.map { Copy.slop.card.ready(title: SlopWords.typeset($0)) } ?? Copy.slop.line.ready
                return Said(title: title, line: Copy.slop.card.play, spoken: "\(title). \(Copy.slop.card.play)") {
                    slop.opened()
                    on.onGame(ready.gameId)
                }
            }
            if let making = slop.making, let wait = making.wait {
                let title = wait.ask.title.map(SlopWords.typeset)
                let line = SlopWords.line(making.line, wait, yours: making.isYours, tryNumber: nil)
                return Said(
                    title: title ?? Copy.slop.card.title, line: line, news: slop.headline,
                    spoken: "\(Copy.slop.card.label(title: title ?? Copy.slop.card.untitled)). \(line)"
                ) { on.onRoom(making.roomId) }
            }
            guard slop.isOn else { return nil }
            return Said(
                title: Copy.slop.newGame.make, line: Copy.slop.newGame.title,
                spoken: "\(Copy.slop.newGame.make). \(Copy.slop.newGame.title)", press: on.onAsk)
        }

        private func card(_ said: Said) -> some View {
            let isLarge = text.isAccessibilitySize
            let isTall = isLarge || said.news != nil
            let cut = isLarge ? 0.26 : 0.42
            return VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: said.title).font(.headline)
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                Text(verbatim: said.line).font(.subheadline)
                    .foregroundStyle(Color(rgb: ground.tokens.ink).opacity(0.68))
                if let news = said.news {
                    Text(headline(news)).lineLimit(nil).padding(.top, 3)
                }
            }
            .lineLimit(isLarge ? nil : 2)
            .minimumScaleFactor(isLarge ? 1 : 0.8)
            // A headline is whole, so with one the card is as tall as its words.
            .fixedSize(horizontal: false, vertical: isTall)
            .padding(.leading, 16).padding(.trailing, 12).padding(.vertical, isLarge ? 16 : isTall ? 12 : 0)
            .containerRelativeFrame(.horizontal, alignment: .leading) { width, _ in (width - 32) * (1 - cut) }
            .frame(maxWidth: .infinity, alignment: .leading)
            .frame(height: isTall ? nil : 88)
            .frame(minHeight: said.news == nil ? nil : 112)
            .background {
                SlopStageView(stage: stage, isAsleep: phase != .active || !isInView)
                GeometryReader { box in
                    SlopSlant(cut: cut)
                        .fill(Color(rgb: ground.tokens.cell))
                        .shadow(color: .black.opacity(0.45), radius: 5, x: 3)
                        .onChange(of: box.size, initial: true) { _, size in dress(size, cut: cut) }
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .strokeBorder(Color(rgb: ground.tokens.gridLine), lineWidth: 1)
            }
            .contentShape(Rectangle())
            .onScrollVisibilityChange(threshold: 0.05) { isInView = $0 }
            .modifier(SlopLightReader { stage.light = $0 })
            .onChange(of: stage.light == .moving && phase == .active && isInView, initial: true) { _, wants in
                SlopTilt.shared.want(wants, stage)
            }
            .onDisappear { SlopTilt.shared.want(false, stage) }
            .onChange(of: scheme, initial: true) { _, scheme in stage.isDark = scheme == .dark }
        }

        /// The name leans and is red, as on the strip in the waiting room.
        private func headline(_ line: String) -> AttributedString {
            var name = AttributedString("\(SlopNews.name.first) \(SlopNews.name.second)  ")
            name.font = .slopLeaning(newsSize)
            name.foregroundColor = scheme == .dark ? .slopNewsOnDark : .slopNews
            var words = AttributedString(SlopLetters.capitals(line))
            words.font = .slop(newsSize)
            words.foregroundColor = Color(rgb: ground.tokens.ink)
            return name + words
        }

        private func dress(_ size: CGSize, cut: CGFloat) {
            stage.center = CGPoint(x: 1 - cut / 2 + 0.01, y: 0.5)
            stage.shade = 0
            stage.set([
                SlopMetalLine(
                    id: "slop", text: Copy.slop.name, kind: .gold,
                    box: CGRect(
                        x: size.width * (1 - cut) + 12, y: 6, width: size.width * cut - 20, height: size.height - 12),
                    isSlammed: false)
            ])
        }
    }

    /// The left part of a card, down to a slanted cut.
    private struct SlopSlant: Shape {
        let cut: CGFloat
        func path(in rect: CGRect) -> Path {
            let edge = rect.maxX - rect.width * cut
            return Path { path in
                path.move(to: CGPoint(x: rect.minX, y: rect.minY))
                path.addLine(to: CGPoint(x: edge + 13, y: rect.minY))
                path.addLine(to: CGPoint(x: edge - 13, y: rect.maxY))
                path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
                path.closeSubpath()
            }
        }
    }
#endif
