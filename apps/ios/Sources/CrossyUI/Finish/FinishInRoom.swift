// How a room's finish hears the room (RoomFinish.swift), and the confetti that falls at it.

import CrossyProtocol
import CrossyStore
import SwiftUI

struct FinishListens: ViewModifier {
    let finish: RoomFinish
    let answers: FinishAnswers
    let store: GameStore
    let puzzle: GridPuzzle
    let endgame: EndgameSource?
    let analysis: FinishAnswers.Analysis?
    let ground: GridGround
    @Environment(\.roomEnding) private var ending
    @Environment(\.roomPictures) private var pictures
    @Environment(\.roomParty) private var party
    @Environment(\.displayScale) private var displayScale
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var room: RoomFinish.Room {
        RoomFinish.Room(
            puzzle: puzzle, endgame: endgame, analysis: analysis, ending: ending, isStill: reduceMotion,
            isPlain: pictures?.prefs.plainGrid == true, ground: ground,
            points: min(GridCamera.maxCellPoints, 500 / CGFloat(puzzle.cols)) * displayScale,
            hasTV: { party?.hasTV == true })
    }

    func body(content: Content) -> some View {
        content
            .onChange(of: answers.areOwnersToCome(by: analysis)) { finish.bloom(room) }
            // Any of the three may change alone, and the finish takes no harm from a second look.
            .onChange(of: store.status) { finish.look(room) }
            .onChange(of: finish.waits(for: ending, hasPage: endgame != nil)) { _, waits in
                if !waits { finish.look(room) }
            }
            .onChange(of: store.sync) { finish.look(room) }
            .onAppear { finish.look(room) }
            .finishSound(
                finish.sound, isSolving: store.status == .ongoing,
                openSquares: puzzle.playableCellCount - store.filledCount,
                finishedAt: store.completedAt.flatMap(AmbientClock.parse))
    }
}

/// A restrained drift over the board, in the colours of whoever solved here, between the paper and the glass. There is
/// none under less motion, and none once it is over.
struct FinishConfetti: View {
    let finish: RoomFinish
    let people: [Participant]
    let ground: GridGround

    /// Deterministically seeded, so the field is the same across the few draws that it lives through.
    private var field: ConfettiField {
        ConfettiField.make(
            colors: people.filter { $0.role != .spectator }.map {
                ground.rosterColor(GridPresence.rosterColor(wireColor: $0.color, userId: $0.userId))
            })
    }

    var body: some View {
        if let since = finish.confettiSince { ConfettiOverlay(field: field, startedAt: since) }
    }
}
