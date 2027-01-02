// Reacting in a room (PROTOCOL.md section 9), all of it: the fan of the person's own five, what they send from it, and
// everybody's stickers on the board. It hears the store. ReactionKeyFan and the endgame's own key draw the fan and
// report the hand to it, and the sticker layers draw the stickers.

import CrossyProtocol
import CrossyStore
import Foundation
import Observation
import SwiftUI

@MainActor
@Observable
final class RoomReactions {
    /// The one fan of the room, whichever key it is open at (ReactionFanModel has its grammar).
    var fan: ReactionFanModel { didSet { if fan.openedAt != oldValue.openedAt { closeIfIdle() } } }
    /// Everybody's, each for its five seconds.
    let stickers = ReactionModel()

    @ObservationIgnored private let store: GameStore
    @ObservationIgnored private let selection: SelectionModel
    @ObservationIgnored private let flare: RoomFlare
    @ObservationIgnored private let senses: RoomSenses
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private let now: () -> Date
    @ObservationIgnored private var puzzle: GridPuzzle?
    @ObservationIgnored private var idling: Task<Void, Never>?
    /// Less motion: the fan is there, or not, with no travel.
    @ObservationIgnored var isStill = false

    /// `five`: what the fan offers, in its order (D25).
    init(
        store: GameStore, selection: SelectionModel, flare: RoomFlare, five: [String] = ReactionPolicy.defaultSet,
        senses: RoomSenses = RoomSenses(), sleep: (@MainActor (Duration) async throws -> Void)? = nil,
        now: @escaping () -> Date = { .now }
    ) {
        (self.store, self.selection, self.flare, self.senses, self.now) = (store, selection, flare, senses, now)
        self.sleep = sleep ?? { try await Task.sleep(for: $0) }
        fan = ReactionFanModel(emojis: five)
        // The key that calls the room is at the fan's end, and a call closes the fan as a reaction does (FLARE.md F5).
        flare.onKeyCalled = { [weak self] in self?.roomCalled() }
    }

    private var time: TimeInterval { now().timeIntervalSinceReferenceDate }
    private var motion: Animation? { isStill ? nil : .crossyChrome }

    // MARK: - The fan

    /// A touch elsewhere: a fan that stands yields, and the touch still does what it does (DESIGN.md section 4).
    func tapAway() {
        // Every key comes here, and a fan that is not open is not drawn again for it.
        guard fan.phase == .tapOpen else { return }
        withAnimation(motion) { fan.tapAway() }
    }

    private func roomCalled() { withAnimation(motion) { fan.called(holding: fan.phase == .heldOpen) } }

    /// A fan that stands is over after a while of nothing. One opened since has its own while (`idleExpired`).
    private func closeIfIdle() {
        idling?.cancel()
        guard fan.openedAt != nil else { return }
        idling = Task { [weak self, sleep] in
            // A little past it: the clock that wakes this and the one that `idleExpired` reads can disagree by a hair.
            let life = ReactionFanModel.tapOpenIdleSeconds + 0.02
            guard (try? await sleep(.seconds(life))) != nil, !Task.isCancelled, let self else { return }
            withAnimation(motion) { fan.idleExpired(at: time) }
        }
    }

    // MARK: - Sending

    /// Where the reader stands, or in an endgame, which shows no cursor, the square that its rule names
    /// (EndgameReactionTarget). Only one of the person's own five goes, and no more than five in a second. Whoever
    /// watches reacts like anybody.
    func fire(_ emoji: String, at cell: Int? = nil) {
        guard fan.emojis.contains(emoji), ReactionSetSpec.isReactionEmoji(emoji) else { return }
        let cell = cell ?? selection.selection.cell
        guard stickers.send(userId: store.selfUserId ?? "you", emoji: emoji, cell: cell, at: time) else { return }
        store.react(emoji: emoji, cell: cell)
        senses.feel(.reactionSent)
    }

    // MARK: - Hearing

    /// From now on this hears every reaction, and nothing else may: the store tells one listener.
    func listen() { store.onReaction = { [weak self] in self?.reacted($0) } }

    /// The board is another from here on: a live room stands before its puzzle has loaded.
    func told(_ puzzle: GridPuzzle) { self.puzzle = puzzle }

    /// The person chose another five. A fan that is open closes, which is the safe reading of a change under a finger.
    func offer(_ five: [String]) { if five != fan.emojis { fan = ReactionFanModel(emojis: five) } }

    /// The reader is out of the room.
    func leave() { idling?.cancel() }

    /// Anything is drawn, whoever's five it is of, on any square there is. Near the reader's word it is felt too.
    private func reacted(_ said: ReactionMessage) {
        guard let puzzle, (0..<puzzle.cellCount).contains(said.cell), !puzzle.blocks.contains(said.cell) else { return }
        stickers.receive(userId: said.userId, emoji: said.emoji, cell: said.cell, at: time)
        let isNear = ReactionProximity.landsNearActiveWord(
            cell: said.cell, selection: selection.selection, puzzle: puzzle)
        if isNear, ReactionSettings.receiveHapticsEnabled { senses.feel(.reactionLanded) }
    }

    // MARK: - Evidence

    /// A step of a scripted hand (the demo's `-demoFanScript`), as the key's own gesture takes it.
    func play(_ step: ReactionFanScriptStep) {
        var effect = ReactionFanModel.Effect.none
        withAnimation(motion) {
            switch step {
            case .hold:
                fan.holdBegan()
            case .slide(let slot):
                if fan.phase != .heldOpen { fan.holdBegan() }
                fan.holdMoved(over: slot)
            case .release(let slot, let onKey):
                effect = fan.holdEnded(over: slot, onButton: onKey, at: time)
            case .tapEmoji(let slot):
                effect = fan.tapEmoji(at: slot)
            case .callDown:
                flare.keyDown()
            case .callUp:
                flare.keyUp(fromSlide: fan.phase == .heldOpen)
            }
        }
        if case .fire(let emoji) = effect { fire(emoji) }
    }
}

/// What a reaction hears for as long as the room stands, whatever is drawn of it.
struct ReactionListens: ViewModifier {
    let reactions: RoomReactions
    let puzzle: GridPuzzle
    /// The person's own, followed live. Nil has the default five.
    let sets: ReactionSetStore?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .onChange(of: reduceMotion, initial: true) { _, isStill in reactions.isStill = isStill }
            .onChange(of: puzzle, initial: true) { _, puzzle in reactions.told(puzzle) }
            .onChange(of: sets?.slots) { _, five in if let five { reactions.offer(five) } }
            .onAppear { reactions.listen() }
            .onDisappear { reactions.leave() }
    }
}
