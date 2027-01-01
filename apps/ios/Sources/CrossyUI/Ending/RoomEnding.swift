// A room's ending as the solve screen takes it: over the board while it plays, with the one way out of it, and a way to
// see it again once the finish is over. The composition root brings it by the environment, as it brings the room's
// pictures. Without one nothing waits and nothing is asked.

import CrossyCopy
import CrossyProtocol
import SwiftUI

private struct RoomEndingKey: EnvironmentKey {
    static let defaultValue: PuzzleEnding? = nil
}

extension EnvironmentValues {
    public var roomEnding: PuzzleEnding? {
        get { self[RoomEndingKey.self] }
        set { self[RoomEndingKey.self] = newValue }
    }
}

extension RoomParty {
    /// A TV is in the room, as the room last said.
    @MainActor
    var hasTV: Bool {
        var screens = 0
        // A listener first hears the room as it is known, before this returns.
        let stop = link.listen { frame in
            switch frame {
            case .snapshot(_, let count), .screens(let count): screens = count
            default: break
            }
        }
        stop()
        return screens > 0
    }
}

/// Over the room, in its own space.
struct RoomEndingLayer: View {
    let ending: PuzzleEnding
    let puzzle: GridPuzzle
    let letters: [Int: String]
    let ground: GridGround
    let pictures: RoomPictures?
    let layout: SolveLayout
    /// The finished board stands at rest, for one that was asked for again.
    let isAtRest: Bool

    @Environment(\.accessibilityReduceMotion) private var lessMotion
    @State private var isSaid = false

    private struct Wants: Equatable {
        let plain: Bool
        let lessMotion: Bool
        let ground: GridGround
    }
    private var wants: Wants {
        Wants(plain: pictures?.prefs.plainGrid == true, lessMotion: lessMotion, ground: ground)
    }

    /// A phone's finish leaves everything round the board empty until it begins, so the board may step back into it.
    /// Beside a wide window's board other things stand, and under a finished board its page.
    private var place: CGRect {
        let screen = CGRect(origin: .zero, size: layout.screen)
        let isWide = screen.width > layout.gridViewport.width + 1
        return again || isWide ? layout.gridViewport : screen
    }
    @State private var again = false
    private static let button: CGFloat = 44
    private static let air: CGFloat = 12

    /// Where the way out is: in the middle under the board. Where the finished room's page is beside the board it is in
    /// the page's place, which is empty until the finish, and over the page's controls for an ending asked for again.
    static func wayOut(_ layout: SolveLayout, again: Bool) -> CGRect {
        let foot = layout.screen.height - layout.safeArea.bottom - air - button
        let page = EndgameSurface.page(in: layout)
        guard page.isBeside(layout.gridViewport) else {
            return CGRect(
                x: 0, y: again ? layout.gridViewport.maxY + air : foot, width: layout.screen.width, height: button)
        }
        return CGRect(
            x: page.frame.minX, y: again ? EndgameDock(page: page).bar.minY - air - button : foot,
            width: page.frame.width, height: button)
    }

    var body: some View {
        let place = place
        let way = Self.wayOut(layout, again: again)
        let foot = EndgameSurface.page(in: layout).isBeside(layout.gridViewport) ? place.maxY : way.minY
        ZStack(alignment: .topLeading) {
            EndingStage(
                ending: ending, puzzle: puzzle, letters: letters, ground: ground,
                art: pictures.flatMap { $0.prefs.plainGrid ? nil : $0.pictures.art(on: ground) },
                home: home(in: place), room: room(in: place, foot: foot)
            )
            .frame(width: place.width, height: place.height)
            .clipped()
            .offset(x: place.minX, y: place.minY)
            .allowsHitTesting(ending.play != nil)
            // By the ending's own clock alone.
            .transaction { $0.animation = nil }
            ZStack {
                if ending.play != nil {
                    SkipEnding(ground: ground) { ending.skip() }.transition(.opacity)
                }
            }
            .frame(width: way.width, height: way.height)
            .offset(x: way.minX, y: way.minY)
            .animation(.easeOut(duration: 0.2), value: ending.play != nil)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .onChange(of: wants, initial: true) { _, wants in
            ending.want(plain: wants.plain, lessMotion: wants.lessMotion, on: wants.ground)
        }
        .onChange(of: ending.play) { _, play in
            guard let play else { return }
            again = play.again
            guard !isSaid else { return }
            isSaid = true
            AccessibilityNotification.Announcement(ending.words).post()
        }
        .onChange(of: isAtRest) { _, isAtRest in if !isAtRest { ending.aside() } }
        .onDisappear { ending.close() }
    }

    private func home(in place: CGRect) -> GridCamera {
        let stage = EndgameRoomReactions.stageCamera(layout: layout, rows: puzzle.rows, cols: puzzle.cols)
        let viewport = layout.gridViewport
        return GridCamera(
            scale: stage.scale,
            offset: CGPoint(
                x: stage.offset.x + viewport.minX - place.minX, y: stage.offset.y + viewport.minY - place.minY))
    }

    /// Under the room's bar, and over the way out.
    private func room(in place: CGRect, foot: CGFloat) -> CGRect {
        let top = max(place.minY, layout.safeArea.top)
        let bottom = min(place.maxY, foot)
        return CGRect(x: 0, y: top - place.minY, width: place.width, height: max(0, bottom - top))
    }
}

/// The one way out of an ending while it plays, there from its first moment.
struct SkipEnding: View {
    let ground: GridGround
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(verbatim: Copy.solve.ending.skip)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .padding(.horizontal, 18)
                .frame(minHeight: 44)
                .contentShape(Capsule())
                .modifier(ChromeGlassSurface(cornerRadius: 22))
        }
        .buttonStyle(.plain)
        .accessibilitySortPriority(2)
    }
}

/// The way to see it again, at the head of the finished room's clue list, over the titles.
struct ReplayEndingRow: View {
    let ground: GridGround
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label {
                Text(verbatim: Copy.solve.ending.replay)
            } icon: {
                Image(systemName: "play.fill").font(.system(size: 11, weight: .semibold))
            }
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(Color(rgb: ground.tokens.ink))
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .padding(.horizontal, 18)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
