// The finished page in the room (FinishedPage.swift): what it is given, what it says, and its clue list.

import CrossyProtocol
import CrossyStore
import SwiftUI

struct FinishedPageLayer: View {
    let page: FinishedPage
    let finish: RoomFinish
    let answers: FinishAnswers
    let opened: FinishedOpening
    let store: GameStore
    let puzzle: GridPuzzle
    let clues: ClueBook
    /// Whose phone this is.
    let me: String?
    let cursor: Int
    let reactions: RoomReactions
    /// Crosstopher, who is on the page's board at a finish.
    let wake: FinishWakeModel
    /// What its people are offered.
    let next: [any FinishRow]
    let around: AroundModel
    /// Everyone round the board, where it may be stepped back from.
    let aroundBoard: AroundBoard?
    let chrome: RoomChromeModel
    let layout: SolveLayout
    let ground: GridGround
    @Environment(\.roomEnding) private var ending
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        RoomPart { surface }
            .environment(\.writtenHands, store.finishedHands(puzzle))
        if page.hasBoard(opened) { RoomPart { stickers } }
    }

    private var surface: some View {
        EndgameSurface(
            data: opened.onThePage, puzzle: puzzle,
            words: (clues.across + clues.down).map {
                EndgameWord(
                    clue: EndgameClue(number: $0.number, direction: $0.isAcross ? .across : .down),
                    cells: $0.cells, text: $0.text)
            },
            members: EndgameMember.roster(store.participants),
            letters: answers.letters(on: puzzle), ground: ground, viewport: layout.gridViewport,
            occlusion: layout.gridOcclusion(rows: puzzle.rows, cols: puzzle.cols),
            bay: EndgameSurface.bay(in: layout),
            page: EndgameSurface.page(in: layout),
            takesBoard: finish.isSettled,
            command: page.command,
            // The room's one fan, so its dismissal seam and a change of the five
            // still close it. A reaction lands where the endgame's target rule says, since the
            // endgame shows no cursor; the cursor is its last resort.
            reactions: EndgameReactionKey(
                fan: Bindable(reactions).fan, cursor: cursor, send: { emoji, cell in reactions.fire(emoji, at: cell) }),
            // Watch replay's arrival: the replay plays from the top, once.
            takeOpening: { chrome.takeOpening() },
            // After a live finish they meet the TV's. A room opened afterwards plays none by itself.
            titles: answers.titles,
            liveFinishAt: finish.countsFrom(ending),
            // A later joiner's finished board wears its solvers' colours, as the share card does.
            owners: answers.owners,
            personalities: answers.personalities, me: me,
            finishedAt: store.completedAt.flatMap(AmbientClock.parse), next: next, around: aroundBoard,
            wake: wake)
        .onPreferenceChange(EndgameOpenWordKey.self) { word in says { $0.said.openWord = word } }
        .onPreferenceChange(EndgameReplayClockKey.self) { replay in says { $0.replay.now = replay } }
        .onPreferenceChange(EndgameBoardAtRestKey.self) { rests in says { $0.said.isStill = rests } }
        .onPreferenceChange(EndgameTitlesCreditsKey.self) { credits in says { $0.said.credits = credits } }
        .onPreferenceChange(RoomCeremonyHoldKey.self) { held in says { $0.said.hasCeremony = held } }
        .onPreferenceChange(EndgameKilnReleasedKey.self) { fired in says { $0.said.isFired = fired } }
        .onPreferenceChange(EndgamePageStateKey.self) { [chrome] state in
            Task { @MainActor in chrome.endgamePage = state }
        }
    }

    private nonisolated func says(_ what: @escaping @MainActor @Sendable (FinishedPage) -> Void) {
        Task { @MainActor in what(page) }
    }

    /// The room's stickers, on the page's own camera, so each lands on the square it names. Hit-inert, as on the board.
    private var stickers: some View {
        let viewport = layout.gridViewport
        return StageStickers(
            reactions: reactions.stickers, puzzle: puzzle,
            camera: EndgameRoomReactions.stageCamera(layout: layout, rows: puzzle.rows, cols: puzzle.cols),
            around: around, reduceMotion: reduceMotion
        )
        .frame(width: viewport.width, height: viewport.height)
        .clipped()
        .position(x: viewport.midX, y: viewport.midY)
    }
}

/// The page's clue list, resting in the record's space, and what a test's or a demo's script asks of the page. For as long
/// as the room stands, so that a room that is not solved after all is heard of.
struct FinishedPageListens: ViewModifier {
    @Bindable var page: FinishedPage
    let finish: RoomFinish
    let store: GameStore
    let puzzle: GridPuzzle
    let clues: ClueBook
    let selection: SelectionModel
    let chrome: RoomChromeModel
    /// The titles are still to be given, so there is no ending to see again yet.
    let isGiving: Bool
    /// The record's space (EndgameClueList.restingHeight).
    let restingHeight: CGFloat
    let ground: GridGround
    @Environment(\.roomEnding) private var ending

    func body(content: Content) -> some View {
        content
            .sheet(isPresented: $page.isListOpen) { list }
            .onChange(of: finish.stage == nil) { _, isUnsolved in if isUnsolved { page.takeBack() } }
            .onChange(of: chrome.endgameScriptRequest) {
                if let action = chrome.endgameScriptAction { page.ask(action) }
            }
    }

    private var list: some View {
        EndgameClueListSheet(
            ground: ground,
            // Every clue at full strength, the open word current (the solve's dimming would grey
            // a solved room's every row).
            acrossRows: EndgameClueList.rows(clues.across, open: page.said.openWord),
            downRows: EndgameClueList.rows(clues.down, open: page.said.openWord),
            restingHeight: restingHeight,
            onChoose: { page.choose($0, selection, filled: store.filled(in: puzzle)) },
            titles: page.said.credits,
            onPlayTitles: { page.ask(.playTitles) },
            onReplayEnding: ending?.replays == true && !isGiving ? { ending?.replay() } : nil)
    }
}
