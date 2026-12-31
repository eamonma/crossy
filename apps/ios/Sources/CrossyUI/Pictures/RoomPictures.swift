// A room's pictures as the solve screen takes them: the pictures, and this person's Plain grid. The composition
// root brings both, as it brings the room's other parts, by the environment.

import CrossyDesign
import SwiftUI

public struct RoomPictures {
    let pictures: BoardPictures
    /// This device's own switches, `plainGrid` among them. The store and not a Binding: one that is read as a
    /// view is drawn gives what it was made with, so a change would not be seen.
    let prefs: NavigationSettingsStore

    public init(pictures: BoardPictures, prefs: NavigationSettingsStore) {
        self.pictures = pictures
        self.prefs = prefs
    }

    /// A finished board leaves them out, and so does a person who wants the plain grid.
    @MainActor
    func isDrawn(in status: RoomStatus) -> Bool {
        !prefs.plainGrid && status != .completed && pictures.isPictured
    }

    /// The Plain grid switch, where there is a picture for it to take off. Its sheet is a room's that is being
    /// solved.
    @MainActor
    func plainGrid(in status: RoomStatus) -> Binding<Bool>? {
        guard status == .ongoing, pictures.isPictured else { return nil }
        let (prefs, isOn) = (prefs, prefs.plainGrid)
        return Binding(get: { isOn }, set: { prefs.plainGrid = $0 })
    }
}

private struct RoomPicturesKey: EnvironmentKey {
    nonisolated(unsafe) static let defaultValue: RoomPictures? = nil
}

extension EnvironmentValues {
    public var roomPictures: RoomPictures? {
        get { self[RoomPicturesKey.self] }
        set { self[RoomPicturesKey.self] = newValue }
    }
}

extension CrossyGridView {
    /// The board with the room's pictures on it. A finished board leaves them out.
    @MainActor
    func pictured(_ room: RoomPictures?, on ground: GridGround, status: RoomStatus) -> some View {
        let isDrawn = room?.isDrawn(in: status) == true
        return pictured(
            isDrawn ? room?.pictures.art(on: ground) : nil,
            words: status == .completed ? nil : room?.pictures.words,
            reach: isDrawn ? room?.pictures.reach ?? .none : .none
        )
        .modifier(PicturesReady(pictures: room?.pictures, ground: ground, isPlain: !isDrawn))
    }
}

/// Asks for the pictures once the puzzle is known, and measures them on the ground the board has.
private struct PicturesReady: ViewModifier {
    let pictures: BoardPictures?
    let ground: GridGround
    let isPlain: Bool
    @Environment(\.displayScale) private var displayScale

    private struct Asked: Equatable {
        let names: [String]
        let ground: GridGround
        let isPlain: Bool
        let displayScale: CGFloat
    }

    func body(content: Content) -> some View {
        content.task(
            id: Asked(names: pictures?.names ?? [], ground: ground, isPlain: isPlain, displayScale: displayScale)
        ) {
            await pictures?.prepare(on: ground, isPlain: isPlain, displayScale: displayScale)
        }
    }
}
