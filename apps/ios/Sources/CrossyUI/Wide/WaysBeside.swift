// Both ways, beside the board: your clue at the left and the one that crosses it at the right, or the two of them under
// the board in an upright window. Neither moves as you type. A press on the one that crosses turns to it. A press on
// yours opens every clue, at the board's sides or over the keys, and choosing one, or going to another square, closes
// them.

import CrossyDesign
import SwiftUI

struct WaysBeside: View {
    let space: BesideSpace
    let clue: ClueHere
    let lists: ClueLists
    @State private var isListOpen = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @ScaledMetric(relativeTo: .body) private var scaled: CGFloat = 1

    private var ground: GridGround { space.ground }
    private var places: WidePlaces { space.places }
    private var isSide: Bool { places.clue.maxX <= space.board.minX }
    private var glide: Animation? { reduceMotion ? nil : .crossyChrome }

    var body: some View {
        ZStack {
            Color.clear.allowsHitTesting(false)
            if isSide { sides } else { under }
        }
        .background { if space.board.minY < space.window.safeArea.top { RoomBarGap() } }
        .onChange(of: clue.cell) { isListOpen = false }
        .animation(glide, value: isListOpen)
        .animation(glide, value: clue.isAcross)
    }

    // MARK: - At the sides

    /// Each side from the bar, or the board's top under it, to what stands at its foot.
    private func side(atLeft: Bool) -> CGRect {
        let top = max(space.board.minY, space.window.safeArea.top)
        let foot = (atLeft ? places.clue.minY : places.verbs.minY) - 12
        let x = atLeft ? places.clue.minX : places.verbs.minX
        return CGRect(x: x, y: top, width: places.clue.width, height: max(0, foot - top))
    }

    @ViewBuilder private var sides: some View {
        if isListOpen {
            ForEach([true, false], id: \.self) { isAcross in
                ClueColumn(
                    isAcross: isAcross, lists: lists, ground: ground, scale: min(1.35, max(0.85, scaled)),
                    chosen: { isListOpen = false }
                )
                .stands(in: side(atLeft: isAcross))
                .accessibilitySortPriority(isAcross ? BesideReading.across : BesideReading.down)
            }
            .transition(.opacity)
        } else {
            ForEach([true, false], id: \.self) { isYours in
                // A quarter of the way down, whatever the word, with the rest of the side for a long clue.
                let side = side(atLeft: isYours)
                let top = side.minY + side.height * 0.25
                note(isYours: isYours)
                    .stands(in: CGRect(x: side.minX, y: top, width: side.width, height: side.maxY - top))
            }
            .transition(.opacity)
        }
    }

    // MARK: - Under it

    private var under: some View {
        HStack(alignment: .top, spacing: 28) {
            note(isYours: true)
                .popover(isPresented: $isListOpen, arrowEdge: .top) {
                    EveryClue(lists: lists, ground: ground) { isListOpen = false }
                }
            note(isYours: false)
        }
        .opacity(clue.isCovered ? 0 : 1)
        .allowsHitTesting(!clue.isCovered)
        .stands(in: places.clue)
    }

    // MARK: - A clue

    private func note(isYours: Bool) -> some View {
        let shown = isYours ? clue.yours : clue.crossing
        return Button {
            if isYours { isListOpen.toggle() } else if shown != nil { clue.turn() }
        } label: {
            WideClue(
                clue: shown, ground: ground, size: isYours ? space.type.clue + 3 : space.type.clue - 4, number: .over,
                isQuiet: !isYours
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .modifier(NoteReads(clue: shown, slot: isYours ? clue.slot : nil, isListOpen: isListOpen) { isListOpen.toggle() })
        .accessibilitySortPriority(isYours ? BesideReading.clue : BesideReading.across)
    }
}

/// Yours is the room's clue to a screen reader, as the phone's bar is. The other one says itself.
private struct NoteReads: ViewModifier {
    let clue: ClueEntry?
    let slot: SlotAccessibility?
    let isListOpen: Bool
    let toggle: () -> Void

    @ViewBuilder func body(content: Content) -> some View {
        if let slot {
            content.modifier(SlotAccessibilityModifier(slot: slot, listOpen: isListOpen, toggleList: toggle))
        } else {
            content
                .accessibilityLabel(
                    Text(
                        verbatim: clue.map {
                            ClueSpeech.listRow(number: $0.number, isAcross: $0.isAcross, clue: $0.text)
                        } ?? ""))
                .accessibilityHidden(clue == nil)
        }
    }
}

/// Every clue, in the system's popover from the one you are on.
private struct EveryClue: View {
    let lists: ClueLists
    let ground: GridGround
    let done: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            ForEach([true, false], id: \.self) { isAcross in
                ClueColumn(isAcross: isAcross, lists: lists, ground: ground, scale: 1, chosen: done)
            }
        }
        .padding(12)
        .frame(width: 400, height: 560)
        .presentationBackground(Color(rgb: ground.tokens.canvas))
    }
}
