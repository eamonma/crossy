// The words that stand where the letters were, for somebody with none: that they are watching, or that the room has ended.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The abandoned room (EXPERIENCE.md: terminal and quiet): the board freezes with a one-line notice, nothing else.
/// Browsing stays live above.
@available(iOS 18.0, macOS 14.0, *)
struct EndedWords: View {
    let ground: GridGround
    let place: CGRect

    var body: some View {
        Text(verbatim: Copy.room.ended)
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(Color(rgb: ground.tokens.number))
            .frame(maxWidth: .infinity)
            .frame(width: place.width, height: place.height)
            .position(x: place.midX, y: place.midY)
    }
}

/// The spectator edge (EXPERIENCE.md Watching): the full live room, read-only, one affordance. The deck leaves; the
/// words are plain (ID-5).
@available(iOS 18.0, macOS 14.0, *)
struct WatchingWords: View {
    let ground: GridGround
    let place: CGRect
    let notice: RoomNoticeModel
    let onJoinIn: () -> Void

    var body: some View {
        // In a wide window there is one row for it.
        ViewThatFits(in: .vertical) {
            VStack(spacing: 10) { words }
            HStack(spacing: 16) { words }
        }
        .frame(width: place.width, height: place.height)
        .position(x: place.midX, y: place.midY)
    }

    private var words: some View {
        Group {
            Text(verbatim: Copy.room.spectator.status)
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(Color(rgb: ground.tokens.number))
                .fixedSize()
            Button(action: onJoinIn) {
                Text(verbatim: Copy.room.spectator.joinIn)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .frame(maxWidth: .infinity)
                    .frame(height: 46)
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .modifier(ChromeGlassSurface(cornerRadius: 23))
            .says(.joinIn(notice.gameId), in: notice.places)
        }
    }
}
