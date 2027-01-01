// One direction's clues, every one of them, with the faces of whoever is on each. Both lists has two of these in
// sight, and Both ways opens them at the board's sides.

import CrossyDesign
import SwiftUI

struct ClueColumn: View {
    let isAcross: Bool
    let lists: ClueLists
    let ground: GridGround
    /// The size of the type, over the size at the system's own.
    let scale: CGFloat
    var chosen: () -> Void = {}
    /// The clues in sight.
    @State private var seen: Set<String> = []
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var rows: [ClueBrowserList.Row] { isAcross ? lists.across : lists.down }
    /// Yours, or the one that crosses it.
    private var standing: ClueBrowserList.Row? { rows.first { $0.isCurrent } ?? rows.first { $0.isCrossing } }
    private var glide: Animation? { reduceMotion ? nil : .crossyChrome }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: ClueSpeech.directionName(isAcross: isAcross))
                .font(.system(size: 13 * scale, weight: .semibold))
                .foregroundStyle(Color(rgb: ground.tokens.number))
                .padding(.leading, 10)
                .padding(.bottom, 4)
                .accessibilityAddTraits(.isHeader)
            Rectangle().fill(Color(rgb: ground.board.gridLine)).frame(height: 1)
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(rows) { row in
                            ClueColumnRow(
                                row: row, people: lists.people[row.id] ?? [], mark: lists.marks[row.id], scale: scale,
                                ground: ground
                            ) {
                                lists.jump(row.clue)
                                chosen()
                            }
                            .equatable()
                            .modifier(AsksByName(clue: row.clue, asking: lists.asking))
                            .id(row.id)
                        }
                    }
                    .scrollTargetLayout()
                    .padding(.vertical, 6)
                }
                .modifier(CluesInSight { seen = $0 })
                .scrollIndicators(.hidden)
                .mask { Self.fade }
                .overlay(alignment: .topTrailing) { faces(over: true, proxy) }
                .overlay(alignment: .bottomTrailing) { faces(over: false, proxy) }
                .onChange(of: standing?.id, initial: true) { was, now in
                    guard let now, let to = ClueFollow.target(now, in: rows.map(\.id), seen: seen) else { return }
                    withAnimation(was == now ? nil : glide) { proxy.scrollTo(to, anchor: .center) }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .contain)
    }

    private static var fade: some View {
        VStack(spacing: 0) {
            LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom).frame(height: 8)
            Color.black
            LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom).frame(height: 22)
        }
    }

    /// Whoever is on a clue out of sight. A press goes to the nearest of them.
    private func faces(over: Bool, _ proxy: ScrollViewProxy) -> some View {
        let ids = ClueFollow.beyond(rows.map(\.id), seen: seen, over: over) { lists.people[$0] != nil }
        let people = ids.flatMap { lists.people[$0] ?? [] }
        return ZStack {
            if let nearest = ids.first {
                Button {
                    withAnimation(glide) { proxy.scrollTo(nearest, anchor: .center) }
                } label: {
                    HStack(spacing: 5) {
                        ClueFaces(people: people, most: 6, ground: ground)
                        Image(systemName: over ? "chevron.up" : "chevron.down").font(.system(size: 11, weight: .bold))
                            .foregroundStyle(Color(rgb: ground.tokens.number))
                    }
                    .padding(.leading, 5)
                    .padding(.trailing, 9)
                    .frame(height: 32)
                    .modifier(ChromeGlassSurface(cornerRadius: 16))
                    .padding(6)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                // Each row says who is on it, and a screen reader can go to any of them.
                .accessibilityHidden(true)
                .transition(reduceMotion ? .opacity : .scale(scale: 0.7).combined(with: .opacity))
            }
        }
        .animation(.checkVoteSettle, value: people.map(\.userId))
    }
}

/// The clues that can be read where the list is now.
private struct CluesInSight: ViewModifier {
    let tell: (Set<String>) -> Void

    @ViewBuilder func body(content: Content) -> some View {
        // The tests' own host is older than any phone.
        if #available(iOS 18.0, macOS 15.0, *) {
            content.onScrollTargetVisibilityChange(idType: String.self, threshold: 0.6) { tell(Set($0)) }
        } else {
            content
        }
    }
}

/// Faces that lie a little over one another.
private struct ClueFaces: View {
    let people: [RosterMember]
    let most: Int
    let ground: GridGround

    var body: some View {
        HStack(spacing: -7) {
            ForEach(people.prefix(most)) { RosterPuckView(member: $0, ground: ground, diameter: 22) }
        }
    }
}

private struct ClueColumnRow: View, Equatable {
    let row: ClueBrowserList.Row
    let people: [RosterMember]
    let mark: AskMark?
    let scale: CGFloat
    let ground: GridGround
    let act: () -> Void

    nonisolated static func == (a: Self, b: Self) -> Bool {
        a.row == b.row && a.people.map(\.userId) == b.people.map(\.userId) && a.mark == b.mark && a.scale == b.scale
            && a.ground == b.ground
    }

    var body: some View {
        let ink = Color(rgb: ground.tokens.ink)
        let weight: Font.Weight = row.isCurrent ? .semibold : .regular
        Button(action: act) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(verbatim: "\(row.clue.number)")
                    .font(.system(size: 13 * scale, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                    .frame(width: 24 * scale, alignment: .trailing)
                VStack(alignment: .leading, spacing: 0) {
                    Text(clueProse: row.clue, size: 16 * scale, weight: weight)
                        .font(.system(size: 16 * scale, weight: weight))
                        .foregroundStyle(ink)
                        .multilineTextAlignment(.leading)
                    if let mark { AskRowNote(mark: mark) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .opacity(row.isDimmed ? 0.42 : 1)
                if !people.isEmpty {
                    ClueFaces(people: people, most: 3, ground: ground)
                        .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 5.5 * scale }
                        .transition(.scale(scale: 0.6).combined(with: .opacity))
                }
            }
            .padding(.leading, 4)
            .padding(.trailing, 8)
            .padding(.vertical, 8)
            .frame(minHeight: 44)
            .background(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(ink.opacity(row.isCurrent ? 0.1 : row.isCrossing ? 0.05 : row.isReferenced ? 0.03 : 0)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .animation(.checkVoteSettle, value: people.map(\.userId))
        .accessibilityLabel(Text(verbatim: ClueSpeech.listRow(row)))
        .accessibilityValue(Text(verbatim: people.map(\.displayName).joined(separator: ", ")))
        .accessibilityAddTraits(row.isCurrent ? .isSelected : [])
    }
}
