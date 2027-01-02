// The endgame on iOS (design/post-game/ENDGAME.md, ENDGAME-SURFACE.md): a finished room played
// back. The surface's one entry. It takes what the device holds (the two routes' answers, the grid
// and its words, the roster and its colours, the finished board) and the room's own layout, and
// draws the form that follows (ENDGAME.md section 3):
//
//   the play   both routes answered: the board, and the page printed under it (Paper,
//              EndgamePaper.swift): the log, its captions, the transport and the word detail
//   the list   Reduce Motion, or a person without the keystrokes: the picks as a list, printed on
//              the same page (EndgameList.swift)
//   nothing    neither route answered, or the answers are on their way: the room's own finished
//              board stays, with no play control and no notice
//
// The board is drawn in the solve board's own frame (the same camera fit), so nothing moves when
// the stage takes it; the page is everything under it, to the bottom edge, for both forms. The
// device decides no moment and chooses no sentence. It looks up, formats, draws and paces.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

#if canImport(UIKit)
    import UIKit
#endif

/// Everything a form draws from, built once per answer.
@MainActor
final class EndgameModel {
    let puzzle: GridPuzzle
    let words: [EndgameWord]
    let people: EndgamePeople
    let log: EndgamePlayLog?
    let picks: [RenderedPick]
    let rows: [EndgameRow]
    /// The rows a room's position indexes (PROTOCOL.md §9a), the shown rows unfolded, mapped to
    /// these for the remote. Nil without the keystrokes.
    let roomRows: RoomRows?
    let player: EndgamePlayer?
    /// The squares that carry a pick dot at rest: every square of every pick this build can say.
    let dots: Set<Int>
    let painter: StagePainter
    /// The finished board as the room holds it, for a person without the keystrokes.
    let letters: [Int: String]
    /// Who put each square right first, as the analysis sends it to every member: the colours of
    /// the finished board for a person without the keystrokes. Empty until it lands.
    private let analysisOwners: [Int: String]
    let memory = StageMemory()
    /// The words a row can open, in the order the log meets them.
    let wordOrder: [EndgameRowWord]
    /// The log's rows as a screen reader reaches them, built once.
    let spoken: [EndgameSpokenRow]
    /// The picks as a plain list (section 3): Reduce Motion's form, and a later joiner's.
    let list: EndgameListModel
    /// The board, one word at a time, as a screen reader reads it.
    let reading: EndgameBoardReading

    init(
        data: EndgameData, puzzle: GridPuzzle, words: [EndgameWord], people: EndgamePeople,
        letters: [Int: String], owners: [Int: String] = [:]
    ) {
        self.puzzle = puzzle
        self.words = words
        self.people = people
        self.letters = letters
        self.analysisOwners = owners
        let wire: [EndgamePick]
        var keystrokes: EndgameKeystrokes?
        switch data {
        case .play(let k, let p):
            keystrokes = k
            wire = p
        case .list(let p): wire = p
        case .loading, .rest: wire = []
        }
        picks = EndgameSentences.renderAll(wire, nameOf: people.name)
        dots = Set(picks.flatMap(\.pick.cells))
        if let keystrokes {
            let log = EndgamePlayLog(keystrokes)
            self.log = log
            // The rows as iOS tells them: every pick one row as sent, the finish taking in the words
            // it reports (ENDGAME-SURFACE.md section 2.1).
            rows = EndgameRows.told(
                log: log, finished: keystrokes.rows, picks: wire, words: words, nameOf: people.name)
            // The speed is remembered on the device, 1x until changed (section 2.6).
            player = EndgamePlayer(log: log, rows: rows, speed: EndgameSpeed.stored())
            roomRows = RoomRows(
                shared: EndgameRows.logRows(
                    log: log, finished: keystrokes.rows, picks: wire, words: words,
                    nameOf: people.name),
                shown: rows)
        } else {
            log = nil
            rows = []
            player = nil
            roomRows = nil
        }
        wordOrder = EndgameRows.wordsInOrder(rows)
        spoken = EndgameSpokenRow.rows(rows)
        list = log == nil ? EndgameListModel(picks: picks) : EndgameListModel(rows: rows, words: words)
        reading = EndgameBoardReading(words: words)
        painter = StagePainter(log: log, colorOf: people.color)
    }

    /// Who put each square right first: the closing wave glazes each in its solver's colour. Read
    /// off the keystrokes, or without them from the analysis (empty until it lands).
    var owners: [Int: String] {
        if let ownersCache { return ownersCache }
        guard let log else { return analysisOwners }
        var out: [Int: String] = [:]
        for e in log.events where e.first && out[e.cell] == nil { out[e.cell] = e.userId }
        ownersCache = out
        return out
    }
    private var ownersCache: [Int: String]?

    /// The same off the keystrokes as they were sent, for the room round the endgame. Nil without them.
    static func firstRight(_ data: EndgameData) -> [Int: String]? {
        guard case .play(let keystrokes, _) = data else { return nil }
        return keystrokes.events.reduce(into: [:]) { out, e in
            if e.first, out[e.cell] == nil { out[e.cell] = e.userId }
        }
    }

    /// The finished board as the room's own, each square in its solver's colour: the flat mosaic the
    /// kiln lets go to.
    var finishedPaints: [StagePaint?] {
        if let paintsCache { return paintsCache }
        let paints = log.map { painter.board(index: $0.count, puzzle: puzzle) } ?? restingBoard()
        paintsCache = paints
        return paints
    }
    private var paintsCache: [StagePaint?]?

    /// The finished board for a person without the keystrokes: the letters, each square in the
    /// colour of the person who put it right first, as the share card and the share page draw it.
    /// In ink until the analysis lands. Who typed what, and when, stays with the keystrokes.
    func restingBoard() -> [StagePaint?] {
        (0..<puzzle.cellCount).map { cell in
            letters[cell].map {
                StagePaint(value: $0, wash: analysisOwners[cell].map(people.color), ring: nil, isLast: true)
            }
        }
    }

    func picksOf(_ word: EndgameWord) -> [RenderedPick] {
        EndgameRows.picksOf(picks, clue: word.clue, cells: word.cells)
    }

    private let stories = EndgameStoryCache()

    /// A word's Story: its goes, rows and clock. Nil without the keystrokes.
    func story(_ word: EndgameWord) -> EndgameStoryParts? {
        log.map { stories.parts(word, log: $0, rows: rows) }
    }

    /// The word at a square by the board-tap rule (section 2.7).
    func word(at cell: Int, line: EndgameRow?, open: WordDetailState?) -> EndgameWord? {
        guard !puzzle.blocks.contains(cell) else { return nil }
        return EndgameWordPick.word(
            at: cell, words: words, rows: rows, line: line, open: open?.word.clue, tapped: open?.cell)
    }

    /// The last board painted, by keystrokes landed: most frames land nothing new.
    private var cached: (index: Int, paints: [StagePaint?])?

    func board(atIndex index: Int) -> [StagePaint?] {
        if let cached, cached.index == index { return cached.paints }
        let paints = log == nil ? restingBoard() : painter.board(index: index, puzzle: puzzle)
        cached = (index, paints)
        return paints
    }

    var placedTotal: Int { puzzle.playableCellCount }

    /// Take up where a model built before this one stood: the player's place and motion, and what
    /// the board last drew, so a keystroke already flashed does not flash again.
    func takeUp(from old: EndgameModel, at t: Double) {
        if let player, let before = old.player { player.resume(from: before, at: t) }
        memory.index = old.memory.index
        memory.detailStep = old.memory.detailStep
    }
}

extension EndgameMember {
    /// The room's roster as the endgame takes it: who, their name and their colour. Presence is
    /// left out, so a member coming or going never builds the endgame again.
    public static func roster(_ participants: [Participant]) -> [EndgameMember] {
        participants.map {
            EndgameMember(userId: $0.userId, name: $0.displayName, wireColor: $0.color)
        }
    }
}

/// What a model is built from that can change under it. The model holds the roster of its build
/// (names in its sentences, colours on its squares) and the ground's colours, so any change here
/// builds it again. On a cold open of a finished room the play data can land while the roster is
/// still the REST seed's, with no names and no colours; the welcome's roster is a new build. So is
/// the analysis's owners landing, which colour a later joiner's finished board.
struct EndgameBuild: Equatable {
    let data: EndgameData
    let members: [EndgameMember]
    let ground: GridGround
    /// The analysis's first-correct owners, for a person without the keystrokes; empty otherwise.
    var owners: [Int: String] = [:]
}

/// A moment a rig can stop the drawing on: a caption landed, a stamp pressed down, a hold on, a
/// repair told live with some of its squares traced back in.
public enum EndgameMoment: String, Equatable, Sendable {
    case caption, stamp, hold, repair
}

/// A scripted intent, for rigs only (simctl cannot tap; the DemoRoom precedent). Each new `id`
/// runs its action once, exactly as the matching touch would.
public struct EndgameCommand: Equatable, Sendable {
    public enum Action: Equatable, Sendable {
        case toggle
        case step(Int)
        case openWord(cell: Int)
        case closeWord
        case land(row: Int)
        /// Hold the open word's replay at a step, as a thumb on the tape would.
        case holdWord(step: Int)
        /// A tap on one of the open word's rows in Story: its go plays, as the finger's tap would.
        case tapRow(row: Int)
        /// Story's own play button: pause the open word's replay, or play on from the playhead.
        case toggleWord
        /// A finger holding the board during play, and lifting.
        case hold(Bool)
        /// Stop drawing on the first frame that shows `moment`, so a capture lands on it whatever
        /// the machine's load: the play's clock runs on wall time, a rig's script does not.
        case freeze(EndgameMoment)
        /// Open the word a clue names: the room's clue list, not only rigs (18.5.4).
        case openClue(EndgameClue)
        /// A finger pressing the page at a point of it, and drawing it `y` points before it lifts still.
        case touchPage(x: Int, y: Int)
        case dragPage(Int)
        /// Story's page held part way through a swipe, `x` points from its place (left is the
        /// next word), as a finger would hold it.
        case swipeWord(Int)
        /// Story pulled down `y` points, as a finger would hold it.
        case pullWord(Int)
        /// A held pull let go at `velocity` points a second down, as a finger would let it go.
        case letGoWord(Int)
        /// Story's close, as the close button asks it.
        case closeStory
        /// The reaction fan held open as a finger would hold it: over the square `cell` names at
        /// rest (D), else on the react key in the glass (B, B'), the finger over `slot`.
        case react(cell: Int?, slot: Int?)
        /// The TV menu's Watching together switch, as the person would flip it (the remote).
        case watching(Bool)
        /// The open word's Show on TV, and Close for the word up on the TV (the remote).
        case showOnTV
        case closeOnTV
        /// Play the titles reveal again from the top: the room's clue list (ENDGAME.md 5.9).
        case playTitles
        /// Play one title's moment alone, by its place in the order they played: the Marquee.
        case playMoment(Int)
    }

    public let id: Int
    public let action: Action

    /// One step of a rig's script (`-endgameScript`, `-demoEndgameScript`): play, pause, next,
    /// previous, back, hold, release, word:<cell>, row:<n>, hold:<n>, go:<row>, replay (Story's
    /// play button), freeze:<moment>, swipe:<points> and pull:<points> (Story's page held part
    /// way), tap:<x>:<y> and drag:<points> (a finger on the page), and for
    /// the reaction key react (held in the glass), react:<slot> (the finger over a key),
    /// press:<cell> (held over a square at rest) and press:<cell>:<slot>; and for the remote
    /// watching:on, watching:off, tv:show (the open word's Show on TV) and tv:close; titles, the
    /// clue list's Play again; and moment:<n>, one title's moment from the Marquee.
    public static func scripted(_ name: String) -> Action? {
        func number(_ prefix: String) -> Int? {
            name.hasPrefix(prefix) ? Int(name.dropFirst(prefix.count)) : nil
        }
        switch name {
        case "play", "pause": return .toggle
        case "next": return .step(1)
        case "previous": return .step(-1)
        case "back": return .closeWord
        case "hold": return .hold(true)
        case "release": return .hold(false)
        case "react": return .react(cell: nil, slot: nil)
        case "replay": return .toggleWord
        case "watching:on": return .watching(true)
        case "watching:off": return .watching(false)
        case "tv:show": return .showOnTV
        case "tv:close": return .closeOnTV
        case "titles": return .playTitles
        default: break
        }
        if let cell = number("word:") { return .openWord(cell: cell) }
        if let row = number("row:") { return .land(row: row) }
        if let step = number("hold:") { return .holdWord(step: step) }
        if let row = number("go:") { return .tapRow(row: row) }
        if let slot = number("react:") { return .react(cell: nil, slot: slot) }
        if let x = number("swipe:") { return .swipeWord(x) }
        if let y = number("pull:") { return .pullWord(y) }
        if let v = number("letgo:") { return .letGoWord(v) }
        if let i = number("moment:") { return .playMoment(i) }
        if let y = number("drag:") { return .dragPage(y) }
        if name.hasPrefix("tap:") {
            let at = name.dropFirst(4).split(separator: ":").compactMap { Int($0) }
            return at.count == 2 ? .touchPage(x: at[0], y: at[1]) : nil
        }
        if name == "close" { return .closeStory }
        if name.hasPrefix("freeze:") {
            return EndgameMoment(rawValue: String(name.dropFirst(7))).map { .freeze($0) }
        }
        if name.hasPrefix("press:") {
            let parts = name.dropFirst(6).split(separator: ":").compactMap { Int($0) }
            guard let cell = parts.first else { return nil }
            return .react(cell: cell, slot: parts.count > 1 ? parts[1] : nil)
        }
        return nil
    }

    public init(id: Int, action: Action) {
        self.id = id
        self.action = action
    }
}

/// The endgame, for every completed room on a device that has not opted out.
public struct EndgameSurface: View {
    let data: EndgameData
    let puzzle: GridPuzzle
    let words: [EndgameWord]
    let members: [EndgameMember]
    let letters: [Int: String]
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion
    let bay: CGRect
    /// The page under the board, to the bottom edge, where the play is printed.
    let page: EndgamePageFrame
    /// The surface holds back until the room's own completion has settled (a live finish's bloom
    /// plays on the uncovered board first, ENDGAME.md section 3).
    let takesBoard: Bool
    /// Rigs only: the form the lab asks for, over the system's Reduce Motion.
    let reduceMotionOverride: Bool?
    /// Rigs only: a scripted intent.
    let command: EndgameCommand?
    /// The room's reaction key (EndgameReactions.swift); nil where no room is wired.
    let reactions: EndgameReactionKey?
    /// How the room was opened (RoomOpening), read once as the play or the list first stands:
    /// Watch replay plays the replay from the top. Nil where no room is wired.
    let takeOpening: (() -> RoomOpening)?
    /// The room's titles (ENDGAME.md section 5.9), as the picks route sent them; none for a room
    /// stored before titles, which is then exactly as it was.
    let titles: [EndgameTitle]
    /// When the last square landed, on the reference clock, for a finish this phone saw live (or
    /// caught up with by a reconnect: then the server's finish time); nil for a room opened after
    /// its finish, which plays no reveal by itself. The reveal of a live finish meets the TV's on it.
    let liveFinishAt: TimeInterval?
    /// Who put each square right first (`GET /games/{id}/analysis`), nil until it lands: a person
    /// without the keystrokes sees the finished board in its solvers' colours from it.
    let owners: [Int: String]?
    /// What everyone was like (design/post-game/PERSONALITIES.md), as the picks route sent it; none
    /// from an older server. `me` is this phone's person in the room and `finishedAt` the room's
    /// finish, for their own sentence.
    let personalities: [EndgamePersonality]
    let me: String?
    let finishedAt: Date?
    /// This puzzle and the next, after what everyone was like; none while there is nothing to offer.
    let next: [any FinishRow]
    /// Everyone round the finished board (Around/): the room's own, so its faces and a pinch are one
    /// thing. Nil where the board cannot be stepped back from now.
    let around: AroundBoard?
    /// Crosstopher, at a finish this phone saw land. Nil in the labs.
    let wake: FinishWakeModel?

    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    /// The room's party, where the room is wired (Room/RoomRemote.swift).
    @Environment(\.roomParty) private var party
    @State private var model: EndgameModel?
    @State private var builtFor: EndgameBuild?
    /// The remote, while the room is wired and this person has the keystrokes. It lives as long
    /// as the player's handle: a model built again on the same answer keeps it.
    @State private var follower: RoomFollower?
    /// The titles reveal while it plays.
    @State private var titlesRun: EndgameTitlesRun?
    /// The forms say when their board stands at rest on the finished room.
    @State private var boardAtRest = false
    /// The reveal has reached its rest: the earned squares take over as it steps away.
    @State private var titlesAtRest = false
    /// The endgame has stood and decided whether the finish's reveal plays here.
    @State private var titlesDecided = false
    /// Fired late: when the bisque board this phone does not stage fires, seconds after the last
    /// letter (a quiet phone's reveal at rest, or nothing to say), and whether it is gone.
    @State private var kilnFireAt: Double?
    @State private var kilnGone = false
    /// The kiln fires for a quiet phone's reveal: the titles' squares glaze with the rest.
    @State private var kilnQuiet = false
    /// Whoever's part of the sentence or place round the board was pressed, and whether everyone's
    /// sentence stands.
    @State private var press = PersonalityPress()

    /// `viewport` is the board's viewport and `bay` the record's space (the page's floor where no
    /// page is given), both in this view's own coordinates (the room's screen space); `occlusion`
    /// the board's standing insets, so the stage fits the grid exactly where the solve board did.
    /// The room's bar and Story are measured from the page (EndgameDock).
    public init(
        data: EndgameData, puzzle: GridPuzzle, words: [EndgameWord], members: [EndgameMember],
        letters: [Int: String], ground: GridGround, viewport: CGRect, occlusion: GridOcclusion,
        bay: CGRect, page: EndgamePageFrame? = nil, takesBoard: Bool = true,
        reduceMotionOverride: Bool? = nil, command: EndgameCommand? = nil,
        reactions: EndgameReactionKey? = nil, takeOpening: (() -> RoomOpening)? = nil,
        titles: [EndgameTitle] = [], liveFinishAt: TimeInterval? = nil,
        owners: [Int: String]? = nil, personalities: [EndgamePersonality] = [], me: String? = nil,
        finishedAt: Date? = nil
    ) {
        self.init(
            data: data, puzzle: puzzle, words: words, members: members, letters: letters, ground: ground,
            viewport: viewport, occlusion: occlusion, bay: bay, page: page, takesBoard: takesBoard,
            reduceMotionOverride: reduceMotionOverride, command: command, reactions: reactions,
            takeOpening: takeOpening, titles: titles, liveFinishAt: liveFinishAt, owners: owners,
            personalities: personalities, me: me, finishedAt: finishedAt, next: [], around: nil)
    }

    /// The same in a room, which has a next puzzle to offer and people to stand round its board.
    init(
        data: EndgameData, puzzle: GridPuzzle, words: [EndgameWord], members: [EndgameMember],
        letters: [Int: String], ground: GridGround, viewport: CGRect, occlusion: GridOcclusion,
        bay: CGRect, page: EndgamePageFrame? = nil, takesBoard: Bool = true,
        reduceMotionOverride: Bool? = nil, command: EndgameCommand? = nil,
        reactions: EndgameReactionKey? = nil, takeOpening: (() -> RoomOpening)? = nil,
        titles: [EndgameTitle] = [], liveFinishAt: TimeInterval? = nil,
        owners: [Int: String]? = nil, personalities: [EndgamePersonality] = [], me: String? = nil,
        finishedAt: Date? = nil, next: [any FinishRow], around: AroundBoard?, wake: FinishWakeModel? = nil
    ) {
        self.next = next
        self.around = around
        self.wake = wake
        self.personalities = personalities
        self.me = me
        self.finishedAt = finishedAt
        self.owners = owners
        self.titles = titles
        self.liveFinishAt = liveFinishAt
        self.page =
            page
            ?? EndgamePageFrame(
                frame: CGRect(
                    x: 0, y: viewport.maxY, width: viewport.width,
                    height: max(0, bay.maxY - viewport.maxY)),
                safeBottom: 0)
        self.command = command
        self.reactions = reactions
        self.takeOpening = takeOpening
        self.data = data
        self.puzzle = puzzle
        self.words = words
        self.members = members
        self.letters = letters
        self.ground = ground
        self.viewport = viewport
        self.occlusion = occlusion
        self.bay = bay
        self.takesBoard = takesBoard
        self.reduceMotionOverride = reduceMotionOverride
    }

    private var reduceMotion: Bool { reduceMotionOverride ?? systemReduceMotion }

    private var people: EndgamePeople { EndgamePeople(members: members, ground: ground) }

    /// The finish's ceremony holds the room while it plays (EndgameTitlesReveal.holdsRoom).
    private var held: Bool { EndgameTitlesReveal.holdsRoom(scene: titlesRun?.scene) }

    public var body: some View {
        let said = personalitiesRoom
        let light = litNow(said)
        ZStack(alignment: .topLeading) {
            if takesBoard, let model {
                Group {
                    if let player = model.player, !reduceMotion {
                        EndgamePaperForm(
                            model: model, player: player, ground: ground, viewport: viewport,
                            occlusion: occlusion, place: page, command: command,
                            reactions: reactions, remote: follower,
                            marquee: EndgameMarquee.make(titlesCredits),
                            playMoment: { playMoment($0) }, personalities: said, next: next,
                            light: light, release: { press.release() }, around: around)
                            .transition(.opacity)
                    } else if model.log != nil || !model.picks.isEmpty, isListData {
                        EndgameListForm(
                            model: model, ground: ground, viewport: viewport, occlusion: occlusion,
                            place: page, still: reduceMotion, command: command,
                            reactions: reactions, remote: follower, personalities: said, next: next,
                            light: light, release: { press.release() }, around: around)
                            .transition(.opacity)
                    }
                }
                // Behind the ceremony: no touch reaches it (the overlay takes them all), and a
                // screen reader hears the titles, not the room.
                .accessibilityHidden(held)
                restLayer(model, light: light)
            }
            // Fired late: from the finish, the board in bisque over whatever stands under it.
            kilnLayer
            if let wake {
                PageWakeLayer(wake: wake, frame: boardFrame, ground: ground, around: around)
            }
            if takesBoard, let model {
                titlesLayer(model)
            }
        }
        // The room's own board blooms in no one's colour while the kiln covers it (SolveScreen).
        .preference(key: EndgameKilnReleasedKey.self, value: kilnGone)
        // The room's own chrome and the swipe back hold too (SolveScreen, the app's room push).
        .preference(key: RoomCeremonyHoldKey.self, value: held)
        // The quiet phone hides the colours until its reveal is over (ENDGAME.md ruling 50).
        .environment(
            \.endgamePlainBoard,
            EndgameTitlesReveal.plainBoard(scene: titlesRun?.scene, atRest: titlesAtRest))
        .onPreferenceChange(EndgameBoardAtRestKey.self) { rest in
            Task { @MainActor in boardAtRest = rest }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .animation(.easeOut(duration: 0.32), value: takesBoard && model != nil)
        .modifier(OneLight(
            lit: light?.userId, around: around?.model, press: $press,
            pressed: { lit(personalitiesRoom) }))
        .onAppear {
            // Beside the board there is room for what everyone was like from the start.
            if page.isBeside(viewport) { press.isOpen = true }
            rebuild()
        }
        .onChange(of: build) { _, _ in rebuild() }
        .onChange(of: standing, initial: true) { _, standing in arrive(standing) }
        .onChange(of: party?.me) { _, _ in refollow() }
        .onChange(of: command) { _, next in
            if case .watching(let on)? = next?.action { follower?.setWatching(on) }
            if case .playTitles? = next?.action { playTitlesAgain() }
            if case .playMoment(let i)? = next?.action { playMoment(i) }
        }
        // The titles at rest, for the room's clue list to read and play again (ENDGAME.md 5.9).
        .preference(key: EndgameTitlesCreditsKey.self, value: titlesCredits)
        .onChange(of: reduceMotion) { _, still in follower?.setReduceMotion(still) }
        .onDisappear {
            follower?.stop()
            follower = nil
        }
    }

    /// The remote for the model on screen: kept while it drives the same handle for the same
    /// member, made again otherwise, and gone where the room is not wired or the person has no
    /// keystrokes (a later joiner can neither follow nor drive).
    private func refollow() {
        guard let model, let player = model.player, let rows = model.roomRows, let party,
            let me = party.me
        else {
            follower?.stop()
            follower = nil
            return
        }
        if let follower, follower.drives(player.handle), follower.rows == rows,
            follower.config.me == .member(userId: me)
        {
            return
        }
        follower?.stop()
        follower = RoomFollower(
            link: party.link, me: me, rows: rows, handle: player.handle, reduceMotion: reduceMotion,
            nameOf: model.people.name)
    }

    /// The owners count only where there are no keystrokes, so their landing never builds a play
    /// again.
    private var build: EndgameBuild {
        var build = EndgameBuild(data: data, members: members, ground: ground)
        if case .list = data { build.owners = owners ?? [:] }
        return build
    }

    /// What the board shows once the answer is in and the surface has taken it: true for the
    /// play, false for the list a person without the keystrokes reads; nil before.
    private var standing: Bool? {
        guard takesBoard, let model else { return nil }
        if model.player != nil { return true }
        if case .list? = builtFor?.data { return false }
        return nil
    }

    /// The room's opening, taken once as the answer first stands. Watch replay presses play on
    /// the play; the list, and the play under Reduce Motion (drawn as the list), have none. The
    /// titles reveal begins here too, unless the room was opened for its replay.
    private func arrive(_ standing: Bool?) {
        guard let standing else { return }
        let opening = takeOpening?()
        beginTitles(opening: opening)
        guard let opening, standing, !reduceMotion, let player = model?.player else { return }
        player.arrive(opening, at: Date().timeIntervalSinceReferenceDate)
    }

    // MARK: - Titles

    /// The titles this build can say, in the order sent.
    private var said: [EndgameTitleSaid] { EndgameTitleWords.said(titles) }

    private var boardFrame: EndgameTitlesFrame {
        EndgameTitlesFrame(puzzle: puzzle, viewport: viewport, occlusion: occlusion)
    }

    /// Whether the kiln covers the board: from a finish this phone saw land until it has fired.
    private var kilnCovers: Bool { liveFinishAt != nil && !kilnGone }

    /// The earned squares glazed at rest, and the animals standing. Nothing at all for a room
    /// without titles. It stands while the board is at rest, the reveal is not playing and the kiln
    /// has let go (the kiln's own rest is this, so the handover is seamless).
    @ViewBuilder private func restLayer(_ model: EndgameModel, light: PersonalityLight?) -> some View {
        let said = self.said
        if !said.isEmpty {
            let resting = (titlesRun == nil || titlesAtRest) && !kilnCovers
            EndgameTitlesRest(
                said: said, model: model, ground: ground, frame: boardFrame,
                light: light, around: around
            )
            .opacity(resting && boardAtRest && reactions?.fan.wrappedValue.isOpen != true ? 1 : 0)
            .animation(.easeOut(duration: reduceMotion ? 0.2 : 0.6), value: boardAtRest)
        }
    }

    /// Fired late (EndgameFiring): the bisque board from a finish this phone saw land, until the
    /// reveal stages its own board over it (then it goes at the reveal's rest), or, where this phone
    /// does not stage (a quiet phone, nothing to say), until it has fired and let go.
    @ViewBuilder private var kilnLayer: some View {
        if let finish = liveFinishAt, !kilnGone {
            let staged = titlesRun.map { !$0.scene.quiet } ?? false
            EndgameKilnFinish(
                frame: boardFrame, letters: letters, ground: ground, finishAt: finish,
                fireAt: staged ? nil : kilnFireAt, decided: titlesDecided,
                glazes: kilnQuiet ? EndgameFiring.glazes(said) : [:],
                resting: kilnQuiet
                    ? EndgameAnimals.resting(said, board: EndgameFiring.Board(puzzle)) : [],
                owners: model?.owners ?? [:],
                colorOf: { KilnColor.guarded(people.color($0)) }, reduced: reduceMotion,
                frozenAt: EndgameTitlesRig.kilnAt, wake: wake,
                fallback: { at in if kilnFireAt == nil, !titlesDecided { kilnFireAt = at } },
                over: { kilnGone = true })
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .transition(.identity)
        }
    }

    /// The reveal over the endgame while it plays. Nothing at all for a room without titles.
    @ViewBuilder private func titlesLayer(_ model: EndgameModel) -> some View {
        let said = self.said
        if !said.isEmpty {
            if let run = titlesRun {
                EndgameTitlesOverlay(
                    run: run, model: model, ground: ground, frame: boardFrame, page: page,
                    reduced: reduceMotion, frozenAt: EndgameTitlesRig.frozenAt,
                    // A tap steps Play again on; the finish's ceremony takes none.
                    next: run.scene.ceremony
                        ? nil
                        : {
                            guard var r = titlesRun else { return }
                            let now = Date().timeIntervalSinceReferenceDate
                            let t = now - r.origin
                            r.origin -= EndgameTitlesReveal.next(r.seq, after: t) - t
                            titlesRun = r
                        },
                    rested: {
                        titlesAtRest = true
                        // The quiet phone's board fires as its reveal comes to rest; a stage's
                        // board fired under its closing line, so the kiln under it goes.
                        guard let finish = liveFinishAt, run.finishAt != nil else { return }
                        if run.scene.quiet {
                            kilnQuiet = true
                            kilnFireAt = Date().timeIntervalSinceReferenceDate - finish
                        } else {
                            kilnGone = true
                        }
                    },
                    gone: { titlesRun = nil })
                .transition(.identity)
            }
        }
    }

    /// The titles at rest (EndgameTitlesReveal.credits): nil while the reveal plays or is still to
    /// come at a live finish, and for a room without titles. Nor before the endgame has the board: until a finish has
    /// begun, which an ending can hold off for a while, it cannot be told here from a room that was opened afterwards.
    private var titlesCredits: EndgameTitlesReveal.Credits? {
        guard takesBoard, let model else { return nil }
        let waiting = EndgameTitlesReveal.waiting(live: liveFinishAt != nil, decided: titlesDecided)
        return EndgameTitlesReveal.credits(
            said, running: titlesRun != nil || waiting, name: { model.people.name($0) ?? "" },
            color: model.people.color)
    }

    /// What everyone was like, once the ceremony is over on this phone, or on the TV and this quiet
    /// phone's own board has fired: nothing says who while either runs.
    private var personalitiesRoom: PersonalitiesRoom? {
        let live = liveFinishAt != nil
        guard titlesRun == nil, !live || (titlesDecided && kilnGone),
            let told = PersonalitiesTold(
                PersonalityWords.said(personalities), me: me,
                tonight: PersonalityTonight.isTonight(finishedAt: finishedAt, now: Date()))
        else { return nil }
        return PersonalitiesRoom(told: told, press: $press, live: live)
    }

    /// Whose squares the finished board lights. In a room that says nothing about anybody they are lit
    /// from round the board alone.
    private func litNow(_ said: PersonalitiesRoom?) -> PersonalityLight? {
        guard let model, said != nil || around?.model.isOpen == true else { return nil }
        let who = lit(said)
        return PersonalityLight(userId: who, owners: model.owners, color: model.people.color(who ?? ""))
    }

    private func lit(_ said: PersonalitiesRoom?) -> String? {
        press.lit(live: liveFinishAt != nil, mine: said?.told.mine?.userId)
    }

    /// Start the reveal once the endgame stands, on a finish this phone saw land, when the room has
    /// titles and was not opened for its replay. A room opened afterwards plays nothing by itself.
    private func beginTitles(opening: RoomOpening?) {
        guard titlesRun == nil, let model else { return }
        titlesDecided = true
        let said = self.said
        let live = liveFinishAt != nil
        let tv = follower.map { $0.face != .hidden } ?? false
        let started =
            EndgameTitlesReveal.plays(titles: said, live: live, opening: opening)
            && startTitles(said, model: model, liveFinish: liveFinishAt) {
                EndgameTitlesReveal.scene(live: live, tv: tv, solo: $0)
            }
        // Nothing to say here: the bisque board fires now.
        if !started, let finish = liveFinishAt, kilnFireAt == nil {
            kilnFireAt = Date().timeIntervalSinceReferenceDate - finish
        }
    }

    /// The clue list's Play again: the same reveal from the top, staged on this phone.
    private func playTitlesAgain() {
        guard titlesRun == nil, let model, !said.isEmpty else { return }
        model.player?.pause(at: Date().timeIntervalSinceReferenceDate)
        startTitles(said, model: model, liveFinish: nil) { _ in EndgameTitlesReveal.againScene }
    }

    /// The Marquee: one title's moment alone, staged on this phone; a tap steps it on.
    private func playMoment(_ index: Int) {
        let all = said
        guard titlesRun == nil, let model, all.indices.contains(index) else { return }
        model.player?.pause(at: Date().timeIntervalSinceReferenceDate)
        startTitles(all, model: model, liveFinish: nil, alone: index) { _ in
            EndgameTitlesReveal.againScene
        }
    }

    /// Who solved: everyone with a square, in the roster's order; the roster without the log.
    private func cast(_ model: EndgameModel) -> (cast: [String], solo: Bool) {
        var placers: [String] = []
        if case .play(let keystrokes, _) = data {
            for e in keystrokes.events where e.first && !placers.contains(e.userId) {
                placers.append(e.userId)
            }
        }
        let roster = members.map(\.userId)
        let cast =
            placers.isEmpty
            ? roster : roster.filter(placers.contains) + placers.filter { !roster.contains($0) }
        return (cast, (placers.isEmpty ? roster.count : placers.count) <= 1)
    }

    @discardableResult
    private func startTitles(
        _ said: [EndgameTitleSaid], model: EndgameModel, liveFinish: TimeInterval?, alone: Int? = nil,
        scene sceneFor: (Bool) -> EndgameTitlesReveal.Scene?
    ) -> Bool {
        let (cast, solo) = cast(model)
        guard let scene = sceneFor(solo) else { return false }
        let shown = alone.map { [said[$0]] } ?? said
        let seq = EndgameTitlesReveal.sequence(
            shown, cast: cast, solo: solo, beat: scene.beat,
            nameOf: { model.people.name($0) ?? "" }, alone: alone != nil)
        // A phone that caught up once the ceremony was over never starts it.
        guard
            let origin = EndgameTitlesReveal.origin(
                liveFinish: liveFinish, readyAt: Date().timeIntervalSinceReferenceDate, seq: seq)
        else { return false }
        titlesAtRest = false
        titlesRun = EndgameTitlesRun(
            said: shown, seq: seq, scene: scene, owner: party?.me, cast: cast, origin: origin,
            finishAt: liveFinish.map { $0 - origin }, all: said, alone: alone)
        return true
    }

    /// The record's space in a room laid out by SolveLayout: the clue slot and the deck, the
    /// space the keyboard left, from the slot's top to the verb row's floor.
    public static func bay(in layout: SolveLayout) -> CGRect {
        layout.bay
    }

    /// The page in a room laid out by SolveLayout: under the board band, the full width, to the
    /// screen's bottom edge, with the home indicator's band at its foot.
    public static func page(in layout: SolveLayout) -> EndgamePageFrame {
        EndgamePageFrame(frame: layout.story, safeBottom: max(0, layout.safeArea.bottom))
    }

    private var isListData: Bool {
        switch data {
        case .play, .list: return true
        case .loading, .rest: return false
        }
    }

    /// Build the model again when what it is built from changed. Built again on the same answer
    /// (a roster or a ground), the new model takes up the old one's place and motion; the play
    /// form's own state (an open word, a press) stays with the form, which keeps its identity
    /// across the swap.
    private func rebuild() {
        let next = build
        guard builtFor != next else { return }
        let sameAnswer = builtFor?.data == next.data
        builtFor = next
        switch data {
        case .loading, .rest:
            model = nil
        case .play, .list:
            let built = EndgameModel(
                data: data, puzzle: puzzle, words: words, people: people, letters: letters,
                owners: next.owners)
            if sameAnswer, let model {
                built.takeUp(from: model, at: Date().timeIntervalSinceReferenceDate)
            }
            model = built
        }
        refollow()
    }
}

/// Where the endgame's page is with what was asked of it, reported up for whoever scripts one
/// (RoomChromeModel.scriptEndgame): a script goes on once its last action has been taken and what that set
/// going is over, however long the machine is about it.
public struct EndgamePageState: Equatable, Sendable {
    /// The last command taken, by its id. One the form on the screen has no use for is never taken.
    public var ran: Int? = nil
    /// Everything on the page has been measured, and nothing the page moves is moving.
    public var isAtRest = false
    /// The next puzzle's row stands on it.
    public var hasNext = false
}

struct EndgamePageStateKey: PreferenceKey {
    static let defaultValue = EndgamePageState()
    static func reduce(value: inout EndgamePageState, nextValue: () -> EndgamePageState) {
        let next = nextValue()
        if next != defaultValue { value = next }
    }
}

/// A form taking its commands, and saying what came of them.
struct EndgameScripted: ViewModifier {
    let command: EndgameCommand?
    let isAtRest: Bool
    /// The page, where it moves by itself.
    var scroll: EndgamePageScroll? = nil
    let hasNext: Bool
    /// False for a command this form has no use for.
    let run: (EndgameCommand.Action) -> Bool

    @State private var ran: Int?

    func body(content: Content) -> some View {
        content
            .onChange(of: command) { _, next in
                if let next, run(next.action) { ran = next.id }
            }
            .preference(
                key: EndgamePageStateKey.self,
                value: EndgamePageState(ran: ran, isAtRest: isAtRest && scroll?.spring == nil, hasNext: hasNext))
    }
}

/// A place round the board and a part of the sentence are two ways to one light. On its own, since an
/// older compiler gives up on the surface's body with these in it.
private struct OneLight: ViewModifier {
    let lit: String?
    let around: AroundModel?
    @Binding var press: PersonalityPress
    let pressed: () -> String?

    func body(content: Content) -> some View {
        content
            .onChange(of: lit) { _, now in around?.show(now) }
            .onChange(of: around?.isOpen) { _, open in
                if open == true { around?.show(lit) }
            }
            .onChange(of: around?.picked) { was, picked in
                if let picked {
                    press.light(picked)
                } else if let was, was == pressed() {
                    press.release()
                }
            }
    }
}

// MARK: - The board, shared by both forms

/// What a screen reader does with the board beyond its label: one word at a time as its value,
/// a swipe up or down to the next or previous word, and a double tap that opens it.
struct StageBoardReading {
    let value: String?
    let hint: String
    let adjust: (Int) -> Void
    /// Nil where no word view opens (a person without the keystrokes).
    let open: (() -> Void)?
}

/// The stage in the solve board's frame, read off one frame.
struct StageBoard: View {
    let puzzle: GridPuzzle
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion
    let snapshot: StageSnapshot
    let label: String
    var reading: StageBoardReading? = nil
    /// Everyone round the board while it is stepped back (Around/).
    var around: AroundBoard? = nil

    var camera: GridCamera {
        GridCamera.initial(
            viewport: viewport.size, rows: puzzle.rows, cols: puzzle.cols, occlusion: occlusion
        ).clamped(viewport: viewport.size, rows: puzzle.rows, cols: puzzle.cols, occlusion: occlusion)
    }

    /// The quiet phone's board while the TV says the names: no one's colour (ruling 50).
    @Environment(\.endgamePlainBoard) private var plain

    var body: some View {
        let camera = camera
        let picture = around?.model.picture(camera, puzzle)
        EndgameStageCanvas(
            puzzle: puzzle, ground: ground,
            camera: picture.map { camera.steppedBack($0.back, depth: $0.motion.depth, cols: puzzle.cols) } ?? camera,
            snapshot: plain ? snapshot.plain : snapshot)
            .equatable()
            .frame(width: viewport.width, height: viewport.height)
            .accessibilityElement()
            .accessibilityAddTraits(.isImage)
            .accessibilityLabel(Text(verbatim: label))
            .modifier(StageBoardSpeech(reading: reading))
            .opacity(picture?.motion.opacity ?? 1)
            .background {
                if let around, let picture {
                    AroundPeople(around: around, picture: picture, width: viewport.width, ground: ground)
                }
            }
            .background(Color(rgb: ground.tokens.canvas))
    }
}

/// The titles at rest, reported up from the surface for the room's clue list (SolveScreen): nil
/// while the reveal plays and for a room without titles.
struct EndgameTitlesCreditsKey: PreferenceKey {
    static let defaultValue: EndgameTitlesReveal.Credits? = nil
    static func reduce(value: inout EndgameTitlesReveal.Credits?, nextValue: () -> EndgameTitlesReveal.Credits?) {
        value = value ?? nextValue()
    }
}

/// Whether the kiln has fired and let go of the room's board, reported up from the surface: until
/// it has, after a finish this phone saw land, the room's own board blooms in no one's colour, since
/// the bisque covers it (EndgameFiring.plainBloom).
public struct EndgameKilnReleasedKey: PreferenceKey {
    public static let defaultValue = false
    public static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// Whether the finish's titles ceremony holds the room now (EndgameTitlesReveal.holdsRoom), reported
/// up from the surface: the room's chrome stands still under it (SolveScreen), and the app's room
/// push takes no swipe back while it holds.
public struct RoomCeremonyHoldKey: PreferenceKey {
    public static let defaultValue = false
    public static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// Whether the endgame's boards show no one's colour (EndgameTitlesReveal.plainBoard): set by the
/// surface over its forms while a quiet phone's reveal runs.
private struct EndgamePlainBoardKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var endgamePlainBoard: Bool {
        get { self[EndgamePlainBoardKey.self] }
        set { self[EndgamePlainBoardKey.self] = newValue }
    }
}

private struct StageBoardSpeech: ViewModifier {
    let reading: StageBoardReading?

    func body(content: Content) -> some View {
        if let reading {
            content
                .accessibilityValue(Text(verbatim: reading.value ?? ""))
                .accessibilityHint(Text(verbatim: reading.hint))
                .accessibilityAdjustableAction { direction in
                    reading.adjust(direction == .increment ? 1 : -1)
                }
                // The board's own tap would land on whatever square sits under its middle; a
                // double tap opens the word being read instead.
                .accessibilityAction { reading.open?() }
        } else {
            content
        }
    }
}

extension EndgameModel {
    /// The board's reading for either form: the word at `index`, as `snapshot` shows it.
    func boardReading(
        _ index: Int, snapshot: StageSnapshot, adjust: @escaping (Int) -> Void,
        open: @escaping (EndgameWord) -> Void
    ) -> StageBoardReading {
        let word = reading.words.indices.contains(index) ? reading.words[index] : nil
        let canOpen = log != nil
        return StageBoardReading(
            value: reading.value(at: index) { cell in
                snapshot.shown.indices.contains(cell) ? snapshot.shown[cell]?.value : nil
            },
            hint: EndgameBoardReading.hint(canOpen: canOpen),
            adjust: adjust,
            open: canOpen ? word.map { w in { open(w) } } : nil)
    }
}

/// The board's spoken label: the moment, and how many squares of the total are in place.
@MainActor
func boardLabel(_ model: EndgameModel, pos: Double) -> String {
    guard let log = model.log else {
        return EndgameBoardReading.finishedLabel(cols: model.puzzle.cols, rows: model.puzzle.rows)
    }
    let index = log.indexAt(pos)
    return Copy.endgame.board.moment(
        time: EndgameSentences.clockDigits(log.toSeconds(pos)), placed: log.placed[index],
        total: model.placedTotal)
}

/// Post an announcement a screen reader speaks when it can, without interrupting.
@MainActor
func announce(_ text: String) {
    #if canImport(UIKit)
        var attributed = AttributedString(text)
        attributed.accessibilitySpeechAnnouncementPriority = .low
        AccessibilityNotification.Announcement(attributed).post()
    #endif
}

/// The finished board at rest, plain: the letters in ink and nothing else. What a rig stands under
/// the surface in place of the room's own board.
public struct EndgameRestBoard: View {
    let puzzle: GridPuzzle
    let letters: [Int: String]
    let ground: GridGround
    let viewport: CGRect
    let occlusion: GridOcclusion

    public init(
        puzzle: GridPuzzle, letters: [Int: String], ground: GridGround, viewport: CGRect,
        occlusion: GridOcclusion
    ) {
        self.puzzle = puzzle
        self.letters = letters
        self.ground = ground
        self.viewport = viewport
        self.occlusion = occlusion
    }

    public var body: some View {
        let shown = (0..<puzzle.cellCount).map { cell in
            letters[cell].map { StagePaint(value: $0, wash: nil, ring: nil, isLast: true) }
        }
        StageBoard(
            puzzle: puzzle, ground: ground, viewport: viewport, occlusion: occlusion,
            snapshot: StageSnapshot(
                shown: shown, previous: shown,
                changedAt: Array(repeating: -.infinity, count: shown.count), flashes: [:], lit: [],
                litBefore: [], litChangedAt: -.infinity, strong: false, dots: [], now: 0),
            label: Copy.solve.grid.name(cols: puzzle.cols, rows: puzzle.rows)
        )
        .offset(x: viewport.minX, y: viewport.minY)
    }
}
