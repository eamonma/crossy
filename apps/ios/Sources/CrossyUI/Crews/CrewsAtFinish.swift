// What a room says to its people's crews once it is solved, and what it then offers them: whether its titles have been
// given, and the offer (FinishOfferModel.swift), from the finish until the room is left.

import CrossyCrews
import CrossyProtocol
import CrossyStore
import SwiftUI

/// What the offer needs to know of the room.
struct FinishSight: Equatable {
    let puzzle: GridPuzzle
    /// The puzzle is solved and the room shows it so.
    let isFinished: Bool
    let me: String?
    /// The titles are still to be given, or are being given.
    let isPlaying: Bool
}

@MainActor
@Observable
final class CrewsAtFinish {
    /// Nil until there is a finish to offer something at.
    private(set) var offer: FinishOfferModel?
    /// The titles have been given once, so the next puzzle stands from then on.
    private var isGiven = false
    @ObservationIgnored private let store: GameStore

    init(store: GameStore) { self.store = store }

    /// The finished room, once it is known who is in it.
    func room(_ crews: CrewFinishRoom?, _ sight: FinishSight) -> FinishedRoom? {
        guard sight.isFinished,
            store.sync != .connecting || FinishedOpening.saysWho(store.participants, me: sight.me)
        else { return nil }
        return crews?.finished(store, sight.puzzle)
    }

    /// What the timeline ends on: nothing while the titles run for the first time.
    func rows(_ crews: CrewFinishRoom?, _ sight: FinishSight) -> [any FinishRow] {
        guard isGiven, let crews, let offer, let room = room(crews, sight) else { return [] }
        return crews.rows(room, offer)
    }

    /// Tell the crews that this is a finish, titles and all, so an invitation that follows it is asked for
    /// more often and kept for this screen.
    func stand(_ crews: CrewFinishRoom?, _ sight: FinishSight, isStill: Bool) {
        guard let crews, let room = room(crews, sight) else { return }
        let model = offer ?? FinishOfferModel(crews: crews.crews)
        if offer == nil { offer = model }
        Task { await model.learn(room) }
        let playing = sight.isPlaying && !isGiven
        if !playing, !isGiven {
            withAnimation(isStill ? CrewMotion.fade : CrewMotion.arrive) { isGiven = true }
        }
        crews.crews.finish(
            CrewsFinish(
                gameId: room.gameId, crewId: model.crewId(at: room), completedAt: room.completedAt,
                playing: playing))
    }
}
