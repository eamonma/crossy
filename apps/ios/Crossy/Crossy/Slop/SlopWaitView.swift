//
//  SlopWaitView.swift
//  Crossy
//
//  A waiting room as the arrival flow pushes it: one page for the wait and for the game it becomes, so that the
//  board on it never moves. It holds what both need, for as long as the page is up.
//

import CrossyUI
import SwiftUI

struct SlopWaitView<Room: View>: View {
    @State private var model: SlopRoomModel
    @State private var landing = SlopLanding()
    private let onLeave: () -> Void
    private let onRoom: (String) -> Void
    private let room: (String, SlopLanding) -> Room

    init(
        slop: SlopModel, roomId: String, onLeave: @escaping () -> Void, onRoom: @escaping (String) -> Void,
        @ViewBuilder room: @escaping (String, SlopLanding) -> Room
    ) {
        _model = State(initialValue: slop.room(roomId))
        self.onLeave = onLeave
        self.onRoom = onRoom
        self.room = room
    }

    var body: some View {
        SlopWaitScreen(model: model, landing: landing, onLeave: onLeave, onGone: onLeave, onRoom: onRoom) { gameId in
            room(gameId, landing)
        }
        .modifier(RoomNavBarChrome())
    }
}
