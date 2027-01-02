// The moment a room's puzzle is solved (design/post-game/ENDGAME.md sections 3 and 5.9): whether this phone saw it, what
// it waits for, when it begins, and when the finished page may have the board. Where it is, is one value,
// `RoomFinish.stage`, read from the room as it is now and from what has been given here. So there is no pass in which the
// room is over and nobody has said what that means, and nothing outside this file can move it.
//
// It is given once in a room (INV-3): one haptic, one sound where this phone is to make it, the bloom and the confetti.
// None of that is for a room that was opened finished, whatever reconnects follow.
//
// Where it meets the rest of the room:
//   What the puzzle ends with (Ending/PuzzleEnding.swift) is asked for here, and a finish waits for it and no longer.
//   What the room is drawn with (FinishAnswers.swift) is asked for here, and the bloom waits for whose squares are whose.
//   Crosstopher (CrosstopherInRoom.swift) hears that it has begun, and by which letter.
//   A room opened finished holds its letters back (FinishedOpening.swift), which asks here whether the solve was seen.
//
// The twin of Android's RoomFinish.kt, with the same stages. Where the two differ:
//   The bloom. Android's starts in the colours of whoever wrote last, and takes those of whoever was right first when they
//   come. Here it waits for them, so that no square is seen to change hands (owner ruling 2026-07-13), and `blooms` lasts
//   until it is over. Where they never come the page never has the board, and its bisque fires by itself.
//   Whether the bloom says nobody's name. Android's asks whether there are titles or a TV. Here the page's bisque is over
//   every board that has a page, so every such bloom is plain until it has fired (EndgameFiring.plainBloom).
//   The titles' staging is the page's own here (EndgameSurface), which has the board by then, and not the finish's.
//   When the titles count from is read anew each time. An ending that came too late for this phone may still say how long
//   it is on the room's TV, and the titles wait for its end there.

import CrossyDesign
import CrossyProtocol
import CrossyStore
import Foundation
import Observation

/// Where a finished room is in its finish.
enum FinishStage: Equatable {
    /// It was solved before this phone saw it being solved. The page stands from the first.
    case openedFinished
    /// It has just been solved here. The board stays as it was solved, and nothing of the finish is seen yet.
    case waits
    /// It has begun, and the board blooms or is about to.
    case blooms
    /// It has been given, and the page stands. The titles' ceremony is the page's.
    case stands
}

@MainActor
@Observable
final class RoomFinish {
    /// What a finish needs to know of its room, beside what the store says.
    struct Room {
        let puzzle: GridPuzzle
        /// The finished page's two reads. Without them the room finishes on its board, and is asked for no ending.
        var endgame: EndgameSource?
        /// Who was right first. Without it the board blooms in the colours of whoever wrote last.
        var analysis: FinishAnswers.Analysis?
        /// What the puzzle ends with, where that can be asked.
        var ending: PuzzleEnding?
        var isStill = false
        /// Nothing is drawn round the letters, the ending least of all.
        var isPlain = false
        var ground = GridGround.studio
        /// The screen's own points to a square, for the ending's pictures.
        var points: CGFloat = 1
        var hasTV: @MainActor () -> Bool = { false }
    }

    private var gate = CelebrationGate()
    /// What has been given here: nothing, the bloom that is on, or all of it.
    private var given: FinishStage?
    /// The square whose letter finished the board, for a phone that heard it land. The store forgets it with its next
    /// snapshot, which a lost connection brings while the finish waits.
    private(set) var lastLetter: Int?
    /// When it began here, on the reference clock: the titles and Crosstopher go by it after it is over, too.
    private(set) var beganAt: TimeInterval?
    /// When the board began to take its colours.
    private var bloomedAt: TimeInterval?
    /// The standing glass is clear, through the bloom's tint and hold (DESIGN.md section 4).
    private(set) var isClear = false
    /// When the confetti began to fall, while it falls.
    private(set) var confettiSince: TimeInterval?

    let sound: FinishSound
    @ObservationIgnored private let store: GameStore
    @ObservationIgnored private let answers: FinishAnswers
    @ObservationIgnored private let senses: RoomSenses
    /// ID-1's two switches: the board's colours, and the confetti.
    @ObservationIgnored private let hasColours: Bool
    @ObservationIgnored private let hasConfetti: Bool
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private let now: () -> TimeInterval

    init(
        store: GameStore, answers: FinishAnswers, sound: FinishSound? = nil, senses: RoomSenses = RoomSenses(),
        hasColours: Bool = AttributionSwitches.completionMosaicEnabled,
        hasConfetti: Bool = AttributionSwitches.completionConfettiEnabled,
        sleep: (@MainActor (Duration) async throws -> Void)? = nil,
        now: @escaping () -> TimeInterval = { Date.now.timeIntervalSinceReferenceDate }
    ) {
        (self.store, self.answers, self.senses, self.now) = (store, answers, senses, now)
        (self.hasColours, self.hasConfetti) = (hasColours, hasConfetti)
        self.sound = sound ?? FinishSound()
        self.sleep = sleep ?? { try await Task.sleep(for: $0) }
    }

    // MARK: Where it is

    /// Nil while the room is not solved.
    var stage: FinishStage? {
        guard store.status == .completed else { return nil }
        return given ?? (gate.wasLiveOngoing ? .waits : .openedFinished)
    }

    /// This phone has seen the room being solved.
    var sawSolve: Bool { gate.wasLiveOngoing }
    /// This phone saw it, and it has begun.
    var isLive: Bool { stage == .blooms || stage == .stands }
    /// The finished page may have the board.
    var isSettled: Bool { stage == .openedFinished || stage == .stands }

    /// It waits for the `ending`, or to be told that there is none: from the very moment of the last letter, before it has
    /// been asked for, so that nothing of the finish is seen.
    func waits(for ending: PuzzleEnding?, hasPage: Bool) -> Bool {
        guard stage == .waits, hasPage, let ending else { return false }
        return ending.holds || (!ending.hasBegun && heardItLand)
    }

    /// Since when the board has had its colours, for the bloom to be drawn by. A room opened finished had them long ago,
    /// once it is known whose they are.
    var colouredSince: TimeInterval? {
        switch stage {
        case nil, .waits: nil
        case .openedFinished: hasColours && answers.owners != nil ? 0 : nil
        case .blooms, .stands: bloomedAt
        }
    }

    /// The finish that the titles count from, on the reference clock: this phone's own where it heard the last letter land,
    /// and the server's where it found out later.
    func countsFrom(_ ending: PuzzleEnding?) -> TimeInterval? {
        EndgameTitlesReveal.finishClock(
            firedAt: beganAt.map { ending?.titlesCount(from: $0) ?? $0 }, heardLive: lastLetter != nil,
            completedAt: store.completedAt)
    }

    // MARK: What moves it

    /// The room's status, its connection or what the finish waits for has changed.
    func look(_ room: Room) {
        lastLetter = store.status == .completed ? lastLetter ?? store.finalCell : nil
        ask(room)
        if !waits(for: room.ending, hasPage: room.endgame != nil) {
            var next = gate
            let begins = next.observe(status: RoomStatus(store.status), live: store.sync == .live)
            if next != gate { gate = next }
            if begins { begin(room) }
        }
        answers.ask(room.endgame, analysis: room.analysis)
    }

    /// The bloom is in the colours of whoever was right first, so it waits until they are known or will never be.
    func bloom(_ room: Room) {
        guard given == .blooms, bloomedAt == nil, !answers.areOwnersToCome(by: room.analysis) else { return }
        // Muted there is nothing to wait for (ID-1).
        guard hasColours else { return given = .stands }
        bloomedAt = now()
        isClear = !room.isStill
        after(MosaicEnvelope.clarityDuration) { $0.isClear = false }
        after(MosaicEnvelope.duration) { $0.given = .stands }
    }

    private var heardItLand: Bool { stage == .waits && (lastLetter ?? store.finalCell) != nil }

    /// Ask what the puzzle ends with, once, when it is solved and never before (INV-6). It plays by itself for whoever heard
    /// the last letter land.
    private func ask(_ room: Room) {
        guard stage != nil, room.endgame != nil, let ending = room.ending else { return }
        ending.want(plain: room.isPlain, lessMotion: room.isStill, on: room.ground)
        guard !ending.hasBegun else { return }
        ending.begin(
            landedAt: heardItLand ? now() : nil, withTV: room.hasTV(), puzzle: room.puzzle,
            letters: answers.letters(on: room.puzzle), points: room.points)
    }

    private func begin(_ room: Room) {
        given = .blooms
        beganAt = now()
        senses.feel(.completion)
        sound.begin(
            room.puzzle, heardLive: lastLetter != nil, finishedAt: store.completedAt.flatMap(AmbientClock.parse))
        bloom(room)
        // With less motion it falls not at all: what does not move is only litter.
        guard hasConfetti, !room.isStill else { return }
        confettiSince = now()
        after(ConfettiEnvelope.duration) { $0.confettiSince = nil }
    }

    private func after(_ seconds: TimeInterval, _ run: @escaping @MainActor (RoomFinish) -> Void) {
        Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(seconds))) != nil, let self else { return }
            run(self)
        }
    }
}
