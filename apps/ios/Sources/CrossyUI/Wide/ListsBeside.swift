// Both lists, beside the board: your clue, and every clue under it, Across and Down.

import SwiftUI

struct ListsBeside: View {
    let space: BesideSpace
    let clue: ClueHere
    let lists: ClueLists
    @ScaledMetric(relativeTo: .body) private var scaled: CGFloat = 1

    /// The narrowest two lists are read side by side, and the shortest one over the other, at the system's own size.
    private static let leastWidth: CGFloat = 480
    private static let leastHeight: CGFloat = 300

    var body: some View {
        ZStack {
            Color.clear.allowsHitTesting(false)
            if space.places.clueSetter == .layout {
                // Somebody's line, or the room's, has the clue's place while it stands.
                WideClue(clue: clue.yours, ground: space.ground, size: space.type.clue + 5, number: .before)
                    .opacity(clue.isCovered ? 0 : 1)
                    .accessibilityElement()
                    .modifier(SlotAccessibilityModifier(slot: clue.slot, listOpen: true, toggleList: nil))
                    .padding(.horizontal, 10)
                    .padding(.trailing, clue.end)
                    .padding(.top, 2)
                    .stands(in: space.places.clue)
                    .accessibilitySortPriority(BesideReading.clue)
            }
            if let place = space.places.lists {
                columns(place.size)
                    .stands(in: place)
                    .transition(.opacity)
            }
        }
    }

    @ViewBuilder private func columns(_ size: CGSize) -> some View {
        let scale = min(1.6, max(0.85, scaled))
        let across = column(isAcross: true, scale)
        let down = column(isAcross: false, scale)
        if size.width / scale >= Self.leastWidth {
            HStack(spacing: 20) {
                across
                down
            }
        } else if size.height / scale >= Self.leastHeight {
            VStack(spacing: 10) {
                across
                down
            }
        } else if clue.isAcross {
            across
        } else {
            down
        }
    }

    private func column(isAcross: Bool, _ scale: CGFloat) -> some View {
        ClueColumn(isAcross: isAcross, lists: lists, ground: space.ground, scale: scale)
            .accessibilitySortPriority(isAcross ? BesideReading.across : BesideReading.down)
    }
}

/// The order a screen reader goes round the room in: the clue you are on, the board at 0, Across, Down, and the keys
/// (design/solve/FRAME.md W6).
enum BesideReading {
    static let clue = 1.0
    static let across = -1.0
    static let down = -2.0
    static let keys = -3.0
}
