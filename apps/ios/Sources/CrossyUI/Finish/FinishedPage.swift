// The finished room's page, as the room has it (design/post-game/ENDGAME.md): the board where it stood and the record in
// the space that the keys left. It is there for as long as the room is solved and no longer, so nothing that it has told
// outlives a first word that was wrong (INV-3).
//
// How the page goes is EndgameSurface's. FinishedPageLayer gives it what each owner of the room has for it. The page's
// clue list is its own too, and hangs from the room's bar.
//
// The twin of Android's FinishedPage.kt, where one thing comes back to the room: that the titles' ceremony holds it. Here
// the room reads five, each for something of its own that the page cannot draw:
//   `holdsRoom`. The bar takes no touch, as there, and neither does the way out of the app's own (RoomCeremonyHoldKey).
//   `replay`. The time in the bar is the replay's clock.
//   `rests`. The faces in the bar step back from the finished board, once there is nothing over it. `isBoardStill` is the
//   half of that which an ending that was asked for again goes by.
//   `isListOpen`. What is over the board is not stepped back from, nor called over.
//   `bloomSaysNobody` and `hasBoard`. The room's own board blooms under the page and gives it its stickers; Android's page
//   draws the bloom itself.
// Whether the titles are still to be given is asked by what the finish offers (Crews/CrewsAtFinish.swift). The word that
// is open and the titles at rest go no further than the list.

import CrossyProtocol
import Foundation
import Observation

@MainActor
@Observable
final class FinishedPage {
    /// What the page says of itself, as FinishedPageLayer hears it.
    struct Said: Equatable {
        /// The titles' ceremony plays, and nobody steps out of it.
        var hasCeremony = false
        /// The finished board stands still: no replay on it and no word open.
        var isStill = false
        /// The bisque that covers the board from the last letter has fired, and has let go of it.
        var isFired = false
        /// The titles at rest. Nil until they have been given, and in a room that has none.
        var credits: EndgameTitlesReveal.Credits?
        var openWord: EndgameClue?
    }
    var said = Said()
    /// The replay's moment changes on most frames of a play, and the time in the bar alone is drawn again for it.
    let replay = EndgameReplayReading()
    var isListOpen = false
    /// What was last asked of the page.
    private(set) var command: EndgameCommand?

    @ObservationIgnored private let finish: RoomFinish
    @ObservationIgnored private let answers: FinishAnswers

    init(finish: RoomFinish, answers: FinishAnswers) { (self.finish, self.answers) = (finish, answers) }

    // MARK: What the room reads

    var holdsRoom: Bool { said.hasCeremony }
    var isBoardStill: Bool { said.isStill }

    /// The titles are still to be given, or are being given.
    func isGiving(_ opened: FinishedOpening) -> Bool {
        if !finish.isSettled || opened.drawn == .loading || said.hasCeremony { return true }
        if finish.isLive, !said.isFired { return true }
        return !EndgameTitleWords.said(answers.titles).isEmpty && said.credits == nil
    }

    /// The finished board stands at rest, with no replay on it and no titles over it.
    func rests(_ opened: FinishedOpening) -> Bool {
        AroundFinish.rests(
            isCompleted: opened.status == .completed, showsEndgame: opened.surface.showsEndgame, isAtRest: said.isStill,
            titlesPlaying: isGiving(opened))
    }

    /// The page's own board stands over the room's.
    func hasBoard(_ opened: FinishedOpening) -> Bool {
        opened.surface.showsEndgame
            && EndgameRoomReactions.stageHoldsBoard(data: opened.onThePage, takesBoard: finish.isSettled)
    }

    /// The room's board blooms in nobody's colour while the bisque is over it (ENDGAME.md 5.9).
    func bloomSaysNobody(_ opened: FinishedOpening) -> Bool {
        EndgameFiring.plainBloom(live: finish.isLive, endgame: opened.surface.showsEndgame, released: said.isFired)
    }

    // MARK: What is asked of it

    func ask(_ action: EndgameCommand.Action) {
        command = EndgameCommand(id: (command?.id ?? 0) + 1, action: action)
    }

    /// A clue of the list: the cursor goes where a press on its row takes it in a solve, for the next reaction, and the
    /// page opens the word.
    func choose(_ clue: ClueEntry, _ selection: SelectionModel, filled: Set<Int>) {
        let choice = EndgameClueList.choice(clue, filled: filled)
        selection.jump(to: choice.selection)
        ask(.openClue(choice.word))
    }

    /// The room is not solved after all.
    func takeBack() {
        said = Said()
        replay.now = nil
        isListOpen = false
        command = nil
    }
}

extension FinishedOpening {
    /// What the page may draw with: nothing while its board still waits for its colours.
    var onThePage: EndgameData { boardWaits ? .loading : drawn }
}
