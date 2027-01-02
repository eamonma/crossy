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
        guard sight.isFinished else { return takeBack(crews) }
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

    /// The first word that the room was over was wrong. Nothing of it is left for when it is (INV-3).
    private func takeBack(_ crews: CrewFinishRoom?) {
        guard offer != nil else { return }
        (offer, isGiven) = (nil, false)
        crews?.crews.finish(nil)
    }
}

/// Hears the room for it, and has what it asks over the room: who is in the crew it makes, and whether the puzzle may
/// come out of its crew.
struct FinishOffers: ViewModifier {
    let atFinish: CrewsAtFinish
    let sight: FinishSight
    @Environment(\.crewFinish) private var crewFinish
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// What a finish says of itself to the crews, whenever any of it changes.
    private struct Watch: Equatable {
        let room: FinishedRoom?
        let isPlaying: Bool
        let crews: CrewsModel.Crews?
    }

    private var room: FinishedRoom? { atFinish.room(crewFinish, sight) }

    func body(content: Content) -> some View {
        let offer = atFinish.offer
        content
            .sheet(isPresented: Binding(get: { offer?.isMaking == true }, set: { offer?.isMaking = $0 })) {
                if let offer, let room {
                    MakeCrewForm(offer.form(at: room)) { crewFinish?.made($0, offer) }
                }
            }
            .confirmationDialog(
                offer?.question?.title ?? "",
                isPresented: Binding(get: { offer?.question != nil }, set: { if !$0 { offer?.question = nil } }),
                titleVisibility: .visible, presenting: offer?.question
            ) { question in
                Button(question.yes, role: .destructive) {
                    if let offer, let room { Task { await offer.confirm(at: room) } }
                }
            } message: { question in
                Text(verbatim: question.body)
            }
            .onChange(
                of: Watch(room: room, isPlaying: sight.isPlaying, crews: crewFinish?.crews.crews), initial: true
            ) { atFinish.stand(crewFinish, sight, isStill: reduceMotion) }
            .onAppear { atFinish.offer?.hasLeft = false }
            .onDisappear { atFinish.offer?.hasLeft = true }
    }
}
