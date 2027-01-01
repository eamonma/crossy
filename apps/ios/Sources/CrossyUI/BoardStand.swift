// Where the board is drawn, as one thing that can be moved. A board is fitted to its window again at each size it is
// given, so to grow smoothly it has to be given every size on the way, and what stands over it there. An animated
// `frame` gives it the last one at once and uncovers it.

import SwiftUI

struct BoardStand<Board: View>: View, @MainActor Animatable {
    var place: CGRect
    /// How far down the board's own space its window begins (GridOcclusion.top).
    var top: CGFloat
    @ViewBuilder let board: (_ top: CGFloat) -> Board

    var animatableData: AnimatablePair<CGRect.AnimatableData, CGFloat> {
        get { AnimatablePair(place.animatableData, top) }
        set {
            place.animatableData = newValue.first
            top = newValue.second
        }
    }

    var body: some View {
        board(top)
            .frame(width: place.width, height: place.height)
            .position(x: place.midX, y: place.midY)
    }
}
