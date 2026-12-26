// The crews just left, each with a line over the tabs and the time to undo it. A finger on the line stops the
// time, and a line swiped away leaves nothing to undo.

import CrossyCopy
import CrossyDesign
import SwiftUI

public struct CrewLeftLines: View {
    private let crews: CrewsModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(crews: CrewsModel) { self.crews = crews }

    public var body: some View {
        Group {
            if !crews.left.isEmpty {
                VStack(spacing: 8) {
                    ForEach(crews.left) { CrewLeftLine(left: $0, crews: crews) }
                }
                .padding(.horizontal, 16).padding(.bottom, 8)
            }
        }
        .animation(CrewMotion.settle(reduceMotion), value: crews.left)
    }
}

private struct CrewLeftLine: View {
    let left: CrewLeft
    let crews: CrewsModel
    @Environment(\.gridGround) private var ground

    var body: some View {
        let said = Copy.crews.said.left(crew: left.called)
        HStack(spacing: 12) {
            Text(verbatim: said).font(.subheadline).foregroundStyle(Color(rgb: ground.tokens.ink))
            Spacer(minLength: 0)
            Button { crews.stay(left.crewId) } label: {
                Text(verbatim: Copy.crews.said.undo).font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            // Two crews can have a line at once.
            .accessibilityHint(Text(verbatim: said))
        }
        .padding(.horizontal, 14)
        .modifier(CrewBannerPaper())
        .crewSwipeAway(onHeld: { crews.hold(left.crewId, $0) }) { crews.putAway(left.crewId) }
        .onAppear {
            // The page that was left is still going, and its own words must not take the place of these.
            var spoken = AttributedString(said)
            spoken.accessibilitySpeechAnnouncementPriority = .high
            AccessibilityNotification.Announcement(spoken).post()
        }
        .onDisappear { crews.hold(left.crewId, false) }
    }
}
