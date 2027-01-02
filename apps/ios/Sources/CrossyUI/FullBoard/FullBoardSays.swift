// A full board that is wrong, as somebody solving is told of it (design/check-vote/UX.md U12): one line in the clue bar
// with Check puzzle on it, until the first letter or move, and then small at the bar's end. FullBoard says when, and the
// bar how it makes way for the clue (InPlace/ClueBarSays.swift).

import CrossyCopy
import CrossyStore
import Observation
import SwiftUI

@MainActor
@Observable
final class FullBoardWords {
    /// Somebody alone is asked whether to check.
    var isConfirming = false
    @ObservationIgnored private var now = FullBoard.quiet

    /// The room is as it reads here. Nil for whoever only watches, who is not told. `onCheck` is the press on the
    /// button, which takes the words with it: held where there is somebody to ask.
    func read(
        _ reading: FullBoardReading?, in notice: RoomNoticeModel, isAlone: Bool = true,
        onCheck: @escaping () -> Void = {}
    ) {
        let was = now
        now = reading.map(was.reading) ?? .quiet
        guard (now == .says) != (was == .says) else { return }
        let place = Place.fullBoard(notice.gameId)
        guard now == .says else { return notice.places.withdraw(place) }
        notice.places.offer(Copy.check.full.notRight, at: place, way: Copy.check.action, isHeld: !isAlone) { [weak self] in
            self?.now = .over
            onCheck()
        } gone: { [weak self] in
            self?.now = .over
        }
    }
}

/// The words, in the room that `vote` is asked in.
struct FullBoardSays: ViewModifier {
    let store: GameStore
    let vote: RoomVote
    let notice: RoomNoticeModel
    let puzzle: GridPuzzle
    @State private var words = FullBoardWords()

    private var reading: FullBoardReading? {
        guard store.participants.first(where: { $0.userId == store.selfUserId })?.role != .spectator else { return nil }
        return FullBoardReading(store, squares: puzzle.playableCellCount)
    }

    func body(content: Content) -> some View {
        content
            .onChange(of: reading, initial: true) { _, reading in
                words.read(reading, in: notice, isAlone: vote.isAlone) {
                    if vote.isAlone { words.isConfirming = true } else { check() }
                }
            }
            .onChange(of: vote.isAlone) { _, isAlone in notice.places.isHeld(.fullBoard(notice.gameId), !isAlone) }
            .onDisappear { words.read(nil, in: notice) }
            .checkConfirmation(isPresented: $words.isConfirming, onCheck: check)
    }

    /// A square emptied meanwhile is no full board, and nothing is asked.
    private func check() { _ = vote.propose(over: puzzle) }
}
