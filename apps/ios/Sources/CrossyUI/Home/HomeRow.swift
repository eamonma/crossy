// A room in the list of a wide home: its black squares, its name, its people, and when somebody last played.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct HomeRow: View {
    let room: RoomCardModel
    let isMarked: Bool
    /// What the room grows out of, or nil where its table is beside the list and the board there is that.
    let zoom: RoomZoomSource?
    let onOpen: () -> Void
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        Button(action: onOpen) {
            HStack(spacing: 12) {
                if !type.isAccessibilitySize {
                    PuzzleSilhouetteView(rows: room.rows, cols: room.cols, mask: room.mask, ground: ground)
                        .frame(width: 46, height: 46)
                        .modifier(RoomZoomSourceMark(source: zoom, gameId: room.gameId))
                }
                VStack(alignment: .leading, spacing: 5) {
                    Text(verbatim: room.headline).font(.subheadline.weight(.semibold))
                        .foregroundStyle(Color(rgb: ground.tokens.ink)).lineLimit(3).multilineTextAlignment(.leading)
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 6) { faces; Spacer(minLength: 4); when }
                        VStack(alignment: .leading, spacing: 4) { faces; when }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 12).padding(.vertical, 9)
            .background { if isMarked { HomeMark() } }
            .contentShape(RoundedRectangle(cornerRadius: HomeMark.corner, style: .continuous))
        }
        .buttonStyle(CrewPressStyle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(isMarked ? .isSelected : [])
    }

    private var faces: some View {
        CrewFaces(people: room.people, size: 20, most: 5, label: room.named(you: nil))
    }

    private var when: some View {
        TimelineView(.periodic(from: .now, by: 60)) { time in
            Text(verbatim: CrewWords.ago(room.lastMoment, now: time.date))
                .font(.caption).foregroundStyle(ground.crewQuiet).lineLimit(1)
        }
    }
}

extension RoomCardModel {
    /// When it was solved, ended, last played or made, whichever its row speaks of.
    var lastMoment: String { completedAt ?? abandonedAt ?? lastActivityAt ?? createdAt }
}

/// What is chosen in the list, in the ink every chosen thing has.
struct HomeMark: View {
    static let corner: CGFloat = 18
    @Environment(\.gridGround) private var ground

    var body: some View {
        RoundedRectangle(cornerRadius: Self.corner, style: .continuous)
            .fill(Color(rgb: ground.tokens.ink).opacity(ground.isDark ? 0.16 : 0.09))
    }
}
