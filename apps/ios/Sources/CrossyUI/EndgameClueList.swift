// The clue list in the endgame room (ROADMAP 18.5.4). A room still solving reaches the list from
// the clue slot. The endgame's record takes the slot's space, so the list stands in the room's
// bar beside the back button and opens as a system sheet over the record, resting in the
// record's space so the board stays whole. Its rows are the slot list's rows (ClueListRow,
// shared with ClueChrome), but not the solve's emphasis: a solved room has every word filled and
// shows no cursor, so every row stands at full strength and the word open in Story is the current
// one. A chosen clue lands the cursor where a row tap lands it today, and opens that word's Story
// in the endgame (EndgameCommand.openClue), its clue as the title.

import CoreGraphics
import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The list's rules, pure.
public enum EndgameClueList {
    /// The list stands in the bar only in the endgame room: the opted-out finished board keeps
    /// the slot's list, and a room still solving has the slot.
    public static func standsInBar(_ surface: PostGameSurface) -> Bool { surface == .endgame }

    /// What choosing a clue does: the cursor lands where a row tap lands it today (17.4), so a
    /// reaction sent next anchors on the chosen word, and the endgame opens the word by its
    /// clue, never by a square (a square is two words).
    public struct Choice: Equatable, Sendable {
        public let selection: GridSelection
        public let word: EndgameClue
    }

    public static func choice(_ clue: ClueEntry, filled: Set<Int>) -> Choice {
        Choice(
            selection: ClueBrowserList.rowTapTarget(clue, filled: filled),
            word: EndgameClue(number: clue.number, direction: clue.isAcross ? .across : .down))
    }

    /// One direction's rows as the endgame lists them. A solved room fills every word, so the
    /// solve's rule (a filled word goes quiet, ClueBrowserList.rows) would grey every row; here
    /// every clue stands at full strength. The endgame shows no cursor, so nothing crosses and
    /// nothing is referenced: the word open in Story, if one is, is the current row.
    public static func rows(_ clues: [ClueEntry], open: EndgameClue?) -> [ClueBrowserList.Row] {
        clues.map { clue in
            let isOpen =
                open.map { $0.number == clue.number && ($0.direction == .across) == clue.isAcross }
                ?? false
            return ClueBrowserList.Row(
                clue: clue, isCurrent: isOpen, isCrossing: false, isDimmed: false)
        }
    }

    /// The endgame's word a clue names, or nil when it holds none.
    public static func word(_ clue: EndgameClue, in words: [EndgameWord]) -> EndgameWord? {
        words.first { $0.clue == clue }
    }

    /// The sheet's resting height: the space the keyboard left, from the board's floor (the clue
    /// slot's top) down, so the board stays whole beneath it (RETHINK rules 6 and 7). The system
    /// measures a height detent above the bottom safe area, so that inset comes off. A drag
    /// takes it to the large height.
    public static func restingHeight(in layout: SolveLayout) -> CGFloat {
        layout.screen.height - layout.clueSlot.minY - max(0, layout.safeArea.bottom)
    }

    /// The pill's name: the list's own, as everywhere else (ID-5).
    public static var pillLabel: String { Copy.solve.clueList.title }

    /// A row as VoiceOver reads it: the slot's list row, unchanged.
    public static func spokenRow(_ clue: ClueEntry) -> String {
        ClueSpeech.listRow(number: clue.number, isAcross: clue.isAcross, clue: clue.text)
    }
}

/// The pill in the bar: the list glyph, the system's glass capsule on 26 (the back button's
/// recipe), the plain bar material below it.
@available(iOS 17.0, macOS 14.0, *)
struct ClueListPill: View {
    let ground: GridGround
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "list.bullet")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .frame(width: 28, height: 28)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(Text(verbatim: EndgameClueList.pillLabel))
    }
}

/// The list as a system sheet: Across then Down, every clue at full strength (EndgameClueList.rows),
/// opening on the word open in the endgame, or at the top.
@available(iOS 17.0, macOS 14.0, *)
struct EndgameClueListSheet: View {
    let ground: GridGround
    let acrossRows: [ClueBrowserList.Row]
    let downRows: [ClueBrowserList.Row]
    /// The resting detent's height (EndgameClueList.restingHeight).
    let restingHeight: CGFloat
    let onChoose: (ClueEntry) -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ClueListSection(
                        ground: ground, title: ClueSpeech.directionName(isAcross: true),
                        rows: acrossRows, onChoose: choose)
                    ClueListSection(
                        ground: ground, title: ClueSpeech.directionName(isAcross: false),
                        rows: downRows, onChoose: choose)
                }
                .padding(.top, 10)
                .padding(.bottom, 14)
            }
            .scrollIndicators(.hidden)
            .onAppear {
                guard let id = ClueBrowserList.openingRowId(across: acrossRows, down: downRows)
                else { return }
                proxy.scrollTo(id, anchor: .center)
            }
        }
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        #if os(iOS)
            .presentationDetents([.height(restingHeight), .large])
            .presentationDragIndicator(.visible)
        #endif
    }

    private func choose(_ clue: ClueEntry) {
        dismiss()
        onChoose(clue)
    }
}

/// One direction of the clue list: its heading and today's rows (ClueChrome's list and the
/// endgame room's sheet draw the same rows). A tap reports the clue; the caller decides what
/// choosing it does.
@available(iOS 17.0, macOS 14.0, *)
struct ClueListSection: View {
    let ground: GridGround
    let title: String
    let rows: [ClueBrowserList.Row]
    let onChoose: (ClueEntry) -> Void

    var body: some View {
        Text(verbatim: title.uppercased())
            .font(.system(size: 11, weight: .semibold))
            .tracking(1.2)
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .padding(.horizontal, 18)
            .padding(.top, 12)
            .padding(.bottom, 4)
            // A heading, so VoiceOver's headings rotor jumps between Across and Down.
            .accessibilityLabel(Text(verbatim: title))
            .accessibilityAddTraits(.isHeader)
        ForEach(rows) { row in
            ClueListRow(ground: ground, row: row, onChoose: onChoose)
        }
    }
}

/// One clue row: the number in the gutter, the clue's prose, the achromatic emphasis.
@available(iOS 17.0, macOS 14.0, *)
struct ClueListRow: View {
    let ground: GridGround
    let row: ClueBrowserList.Row
    let onChoose: (ClueEntry) -> Void

    var body: some View {
        Button {
            onChoose(row.clue)
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(verbatim: "\(row.clue.number)")
                    .font(.system(size: 13, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                    .frame(width: 26, alignment: .trailing)
                // Styled clue prose when the clue carries runs, plain otherwise
                // (byte-identical to the old verbatim). The base size and weight match
                // the .font below, so italic and bold stay relative to this row's font
                // and sub/sup shrink within it; sub/sup line-height containment lives in
                // the mapper, so a tight list row never grows.
                Text(clueProse: row.clue, size: 14, weight: row.isCurrent ? .semibold : .regular)
                    .font(.system(size: 14, weight: row.isCurrent ? .semibold : .regular))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(
                // Achromatic emphasis (DESIGN.md §3): the current word leans on
                // weight and a quiet ink wash, the crossing word on half of one,
                // and a clue the current one names on a fainter rung still.
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(Color(rgb: ground.tokens.ink).opacity(
                        row.isCurrent
                            ? 0.10 : row.isCrossing ? 0.05 : row.isReferenced ? 0.03 : 0))
                    .padding(.horizontal, 8)
            )
            .opacity(row.isDimmed ? 0.4 : 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(
            Text(
                verbatim: ClueSpeech.listRow(
                    number: row.clue.number, isAcross: row.clue.isAcross, clue: row.clue.text)))
    }
}
