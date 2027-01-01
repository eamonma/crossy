// The layouts a wide window has: one list, and one entry in it for each. Adding one is an entry here and files of its
// own. The room, the keys, the menu in the bar and the other layouts know nothing of it. Which of them a person has is
// WideChoice's.

import CrossyCopy
import SwiftUI

struct WideLayout: Identifiable, Sendable {
    /// What is stored for it. Once shipped it never changes.
    let id: String
    let name: @MainActor @Sendable () -> String
    /// A little picture of it, in the menu and the bar.
    let picture: WidePicture
    /// It has the letter keys wherever there are any. One that wants none is always asked as if they were away.
    var hasKeys = true
    /// Where everything stands, solved with keys or with none. The finished room's story is the same in all of them.
    let solving: @Sendable (WideSums) -> WidePlaces
    /// What it puts beside the board.
    let beside: @MainActor @Sendable (BesideBoard) -> AnyView

    /// The board, and every clue beside it. It is what a wide window opens with.
    static let lists = WideLayout(
        id: "lists", name: { Copy.solve.wideLayout.lists }, picture: .lists, solving: { ListsPlaces.of($0) }
    ) { AnyView(ListsBeside(space: $0.space, clue: $0.clue, lists: $0.lists)) }

    /// The largest board, and the two clues through your square.
    static let ways = WideLayout(
        id: "ways", name: { Copy.solve.wideLayout.ways }, picture: .ways, solving: { WaysPlaces.of($0) }
    ) { AnyView(WaysBeside(space: $0.space, clue: $0.clue, lists: $0.lists)) }

    static let all = [lists, ways]

    /// The layout stored by this name. One that cannot be read is Both lists.
    static func named(_ id: String?) -> WideLayout { all.first { $0.id == id } ?? lists }

    /// Nil for a window the phone's room suits better.
    func places(in window: WideWindow) -> WidePlaces? {
        let holds = window.holds == .keys && !hasKeys ? .noKeys : window.holds
        guard let sums = WideSums(window.holding(holds)) else { return nil }
        if holds == .story { return sums.story() }
        var places = solving(sums)
        // With no keys to bring back there is no button for them.
        if !hasKeys { places.keysButton = nil }
        return places
    }
}
