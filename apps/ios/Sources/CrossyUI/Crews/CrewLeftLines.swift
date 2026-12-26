// The crews just left, each with a line over the tabs and the time to undo it. A finger on the line stops the
// time, and a line swiped away leaves nothing to undo.

import CrossyCopy
import SwiftUI

public struct CrewLeftLines: View {
    private let crews: CrewsModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(crews: CrewsModel) { self.crews = crews }

    public var body: some View {
        Group {
            if !crews.left.isEmpty {
                VStack(spacing: 8) {
                    ForEach(crews.left) { left in
                        CrewLine(
                            text: Copy.crews.said.left(crew: left.called), onUndo: { crews.stay(left.crewId) },
                            onHeld: { crews.hold(left.crewId, $0) }, onAway: { crews.putAway(left.crewId) })
                    }
                }
                .padding(.horizontal, 16).padding(.bottom, 8)
            }
        }
        .animation(CrewMotion.settle(reduceMotion), value: crews.left)
    }
}
