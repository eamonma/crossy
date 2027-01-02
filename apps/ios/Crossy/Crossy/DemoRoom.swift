//
//  DemoRoom.swift
//  Crossy
//
//  The fixture room the solve screen runs against with no network, wired exactly
//  as the real room will be (ARCHITECTURE.md §7: the store is pure over an
//  injected transport, so the room runs anywhere). The app target is the
//  composition root (AD-2), so the wiring lives here: a welcome fixture, a
//  loopback transport that echoes every mutation as its sequenced cellSet (echo
//  clears the overlay, INV-10), and a GameStore consuming it through the one
//  mailbox. I2c grew the chrome around this shape; I3 swaps only the transport.
//
//  Launch-argument scripts (the SP-i2 precedent; simctl cannot synthesize touch):
//    -i2bScript             type DAS into 1-Across (-i2bRebus composes HEART)
//    -i2cScript             Bee's cursor patrols the board (presence, glints)
//    -i2cBrowser            land the clue browser open
//    -i2cWord 2             advance the selection two words from 1-Across (the
//                           wrapped-clue-bar evidence; simctl cannot tap)
//    -i2cClueCycle          walk the across words on a loop so the bar cycles
//                           one, two, and three lines (the full-bleed proof:
//                           the bar breathes, the board never moves)
//    -i2cMelt 0.5           hold the melt at a progress (intermediate evidence)
//    -i2cFacts              land the room-facts card open (the time pill,
//                           inflated; simctl cannot tap, the presentBrowser
//                           pattern). Mid-solve the card carries the §12
//                           operations (redesign 2026-07-11, the popover
//                           retired); -i2cSpectator drops the host's end-game
//    (share ships as the native menu, owner ruling 2026-07-11: the share pill
//     presents a system Menu, so it cannot be scripted open; tap it on device)
//    -gooMetaball           the facts card's SHIPPING DEFAULT on iOS 26 (the
//                           system's materialize swap in a GlassEffectContainer,
//                           the MorphLab variant-A goo); reachable as an
//                           explicit no-op. Below 26 the clean melt renders
//    -gooClean              override the default: the facts card opens on the
//                           clean frame-interpolation walk (the below-26 law)
//    -gooOvershoot          override the default: the facts card opens on the
//                           underdamped inflation curve, a hair past the frame
//                           and back; all compose with any -i2*/-demoRoom launch
//    -i2eSealedPill         complete the room, then pour the stats card back
//                           so the sealed terminal pill stands alone (the
//                           redesign's terminal register; simctl cannot tap)
//    -i2cRoster             land the roster panel open
//    -i2cWeather resyncing  force the breathing-dot state (a gapped event)
//    -i2cWeather reconnecting  force the dimmed room with the quiet countdown
//    -i2cSpectator          seat the local player as a spectator (Watching)
//    -i2dComplete           the room finishes the puzzle; gameCompleted follows
//                           (the mosaic plays, then the stats card)
//    -i2dAbandoned          the host ends the game (frozen board, one-line notice)
//    -i2dKicked             the kicked notice, then the terminal exit screen
//    -stress                extremes for chrome mockups (owner ask 2026-07-10):
//                           eleven people with long names, a room name that must
//                           truncate, an hours-old clock; composes with any -i2*
//    (Bee's periodic reactions run in every demo room.)
//    Home Row fixtures (design/solve/UX.md, 17.1; synthetic fills and clues, offline):
//    -demoBoard 15          open a synthetic 15x15 instead of the 5x5 mini
//    -demoBoard 21          open a synthetic 21x21, or 25 for a 25x25
//    -demoWindow 605x834    the room in a window of that size, or of several in turn, apart by commas
//    -demoClue one          land on the one-word clue (1-Across on 15/21)
//    -demoClue two          land on the two-line clue
//    -demoClue long         land on the 150-character clue (the mini maps these
//                           onto its own short, wrapped and longest clues)
//    -demoClue lateDown     land on a Down clue near the end of the list
//    -demoBrowserCycle [ms] after a lead (default 2500 ms), open the clue list over
//                           the keys, close it, open it again, choose a late Down
//                           row (the row tap's landing) and close (17.4)
//    -demoFan               stand the verb row's reaction fan open, mid-slide over
//                           the second emoji (simctl cannot hold a finger)
//    -demoAround            open stepped back from the board, as a live room with company
//                           does (Around/); -demoColour taken or failed answers a change
//                           of colour that way
//    -demoFlare <mode>      someone calls the room (design/solve/FLARE.md): busy, join,
//                           go, replace, or call (your own key at rest, mid-hold and
//                           resting); -demoFlareLead <ms> sets the lead (default 1600),
//                           -demoFlareKeep has each caller call again every 4 s, and
//                           -demoDuckHold <s> holds the board's step back (slow stills)
//    -demoSalience <mode>   a busy room of four, your clue naming others
//                           (design/solve/SALIENCE.md; needs -demoBoard): plain (it names
//                           nothing), one, three, starred, or walk (one, then a plain
//                           clue, on a loop); -board.makeRoom NO turns the rule off,
//                           which is the board as it was
//    -demoPicture <name>    a made-up picture on the board (PictureLab, debug only): rings,
//                           leaves or night
//    -demoDressed <name>    a dressed puzzle with one letter to go (DressedSample, debug only):
//                           current, windowBox, lanterns, quilt, large or moonrise, or one that
//                           ends with a show (ShowSample): goose, pirates, clocks, bees... Type the
//                           letter, or add -i2dComplete, and it ends as its maker had it;
//                           -demoDressedSolved opens it solved, as for somebody who came later;
//                           -demoDressedReplay <s> plays the ending again after that long, and
//                           -demoDressedSay prints how fast the last one played
//    -demoPencil [on|off]   a board mixing pencil and ink (D33): you ink DA and
//                           pencil SH on 1-Across, Bee pencils N and D after her
//                           SOU; pencil mode is left on (default) or off.
//                           Composes with -i2dComplete (the solved board is ink)
//    -demoHands [some]      letters written by hand, by nobody, among typed ones, with
//                           guesses and wrong marks; full is a board of nothing else, and
//                           typed is that board in print (HandwrittenRoom.swift)
//    -demoPen GLASS         you write these letters along your word, where the Pencil's
//                           lines go in (a wide window on an iPad that reads); with
//                           -demoPenRubs the first is then scribbled out, and with
//                           -penIsFinger (debug only) a finger is the Pencil
//    -demoPenAsks <file>    (debug only, on a simulator) you write the letter and the square that
//                           <file>.ask holds, as "L 93", each time there is one, and <file>.done
//                           is there as the pen is lifted: for a walk that then presses with a
//                           plain finger (PenFingerWalk)
//    Check-vote scripts (Wave 15.10; every beat is a delivered wire event, so the
//    store's §7 seq gate, the beat callbacks, and the whole card ceremony run the
//    production path — the loopback swallows the local castCheckVote, so scripted
//    ballots are the only ones that land):
//    -voteOpen              Bee proposes; Ada approves after a beat; the vote stands
//                           open (the elector card, a ballot settling, verbs live)
//    -voteFail              Bee proposes; Ada rejects; the vote closes failed
//                           (the resolution card: "The room keeps solving")
//    -voteProposer          YOU propose ("Waiting for the room"); the room rejects;
//                           the proposer-only "1 of 2" tally lands with the line
//    -votePass              wrong letters land first, Bee proposes, Ada approves,
//                           the vote passes: the card condenses to "Checking…",
//                           breath, mark wash, "2 to fix" lands last
//    -voteSolo              the solo ceremony: auto-pass with ZERO vote chrome and
//                           the quiet checkLanded thud (marks apply instantly)
//    -demoRebus <state>     the rebus entry (design/solve/REBUS.md): two, five, ten,
//                           full, edit, pencil, rest or check (rebusScript); with
//                           -rebus.hintRetired YES the first-time line stays hidden
//

import CrossyProtocol
import CrossyStore
import CrossyUI
import Foundation

// MARK: - The room

@MainActor
final class DemoRoom {
    let store = GameStore()
    let puzzle: GridPuzzle
    let clues: ClueBook
    let roomName: String
    // The facts card's render params (SolveScreen): the wire carries no puzzle
    // metadata yet, so the fixture supplies plausible values; the wire hookup
    // is a follow-on.
    let puzzleTitle: String
    let puzzleAuthor: String
    let puzzleDate: String
    // The facts card's copy row needs an invite code in hand (PROTOCOL.md
    // §12: the room view carries it to any member). The fixture supplies a
    // read-aloud eight-character code so the row renders offline.
    let inviteCode = "TIDECOVE"
    // A fixture id so the share card (ShareInvite.url) also renders offline;
    // the demo transport never dials a real backend, so this id names nothing
    // real, exactly as the fixture's invite code does.
    let gameId = "demo-room"
    let selection: SelectionModel
    let chrome = RoomChromeModel()
    /// The fixture's answer key (demo data only, never a GridPuzzle field or a wire
    /// payload, so INV-6 holds): the completion script writes these letters.
    let solution: [Int: String]
    /// The endgame room `-demoEndgame` named, whose two reads the demo answers offline.
    let endgameFixture: EndgameFixture?
    /// -demoParty (RoomStandIn, debug only): a stand-in for the room's playback, with a TV. Nil
    /// without it, and always in release: the endgame stays alone.
    let party: RoomParty?
    /// -demoPicture (PictureLab, debug only): what a maker drew on the board. Nil without it, and always in release.
    let pictures: BoardPictures?
    /// -demoDressed (DressedSample, debug only): what the puzzle ends with. Nil without it, and always in release.
    let ending: PuzzleEnding?
    /// Everyone round the board, offline: the free colours are the ones nobody in the demo wears, and
    /// -demoColour taken or failed answers a change that way.
    var around: AroundRoom {
        let store = store
        let answer = arguments.firstIndex(of: "-demoColour").flatMap {
            arguments.indices.contains($0 + 1) ? arguments[$0 + 1] : nil
        }
        @Sendable func now() async -> RoomColour? {
            await MainActor.run {
                func slot(_ one: Participant) -> Int { Int(one.color.dropFirst(), radix: 16).map { $0 % 12 } ?? 0 }
                guard let me = store.participants.first(where: { $0.userId == store.selfUserId }) else {
                    return nil
                }
                let worn = Set(store.participants.map(slot))
                return RoomColour(slot: slot(me), free: RoomColour.slots.filter { !worn.contains($0) })
            }
        }
        return AroundRoom(
            opensAs: arguments.contains("-demoAround") ? gameId : nil,
            colours: RoomColours(
                crew: nil, ask: now,
                change: { slot in
                    try? await Task.sleep(for: .milliseconds(350))
                    guard answer != "failed", let known = await now() else { return .failed }
                    let free = known.free.filter { $0 != slot }
                    if answer == "taken" { return .taken(RoomColour(slot: known.slot, free: free)) }
                    return .changed(RoomColour(slot: slot, free: free))
                }))
    }
    private let transport: LoopbackTransport
    /// The launch line this room reads: the process's, or a debug lab's (PartyRemoteLab), so a
    /// phone with no launch arguments can open a scripted room.
    private let arguments: [String]

    init(arguments: [String] = ProcessInfo.processInfo.arguments) {
        self.arguments = arguments
        let spectating = arguments.contains("-i2cSpectator")
        let stress = arguments.contains("-stress")
        let selfRole: Role = spectating ? .spectator : .host
        let size = DemoFixture.requestedBoardSize(arguments)
        // -demoEndgame (EndgameDemo.swift): one of the endgame lab's synthetic rooms, finished.
        #if DEBUG
            let dressed = EndingSamples.requested(arguments)
            let endgameRoom = dressed?.room ?? DemoFixture.requestedEndgameRoom(arguments)
            let isLive = dressed != nil && !arguments.contains("-demoDressedSolved")
        #else
            let endgameRoom = DemoFixture.requestedEndgameRoom(arguments)
            let isLive = false
        #endif
        endgameFixture = endgameRoom
        #if DEBUG
            party = endgameRoom.flatMap { RoomStandIn.requested(arguments, room: $0) }
        #else
            party = nil
        #endif
        let fixture =
            endgameRoom.map {
                DemoFixture.endgame($0, live: isLive || arguments.contains("-i2dComplete"))
            }
            ?? size.map { DemoFixture.synthetic(size: $0, selfRole: selfRole, stress: stress) }
            ?? DemoFixture.mini9(selfRole: selfRole, stress: stress)
        solution =
            endgameRoom?.letters
            ?? size.map { DemoFixture.syntheticSolution(size: $0) } ?? DemoFixture.miniSolution
        // Long enough that the facts card's label must truncate honestly
        // (-stress).
        roomName =
            stress
            ? "The Sunday Extravaganza and Occasional Tuesday Society"
            : "Tuesday evening"
        puzzleTitle =
            stress
            ? "The Omnibus of Considerable Length and Unreasonable Ambition"
            : "Midsummer Crossings"
        puzzleAuthor = stress ? "Wilhelmina Geraldine Fitzwilliam" : "Wren Ellery"
        puzzleDate = "July 8, 2026"
        puzzle = fixture.puzzle
        #if DEBUG
            pictures =
                dressed?.pictures(on: fixture.puzzle)
                ?? PictureLab.requested(arguments)?.pictures(on: fixture.puzzle)
            ending = dressed?.puzzleEnding
        #else
            pictures = nil
            ending = nil
        #endif
        clues = DemoFixture.namingClues(
            fixture.clues, mode: DemoFixture.requestedSalience(arguments))
        let solved = solution
        let welcome = DemoFixture.requestedHandwriting(arguments).map {
            DemoFixture.handwritten(fixture.welcome, $0, letters: solved, isPlayed: endgameRoom != nil)
        }
        transport = LoopbackTransport(welcome: welcome ?? fixture.welcome)
        selection = SelectionModel(store: store, puzzle: puzzle)
        // Seed the players pill before the first frame, exactly as RealRoom seeds from
        // the REST view: the fixture welcome's board is the demo's roster, so map its
        // members to the not-yet-heard-from register (`connected: false`) and let the
        // welcome (the loopback yields it ~400 ms later) rebuild the live roster. The
        // rigs then render the pill at its true width from frame one, the same fix real
        // rooms get (GameStore.seedRoster; the RealRoom seed comment).
        store.seedRoster(
            fixture.welcome.board.participants.map {
                Participant(
                    userId: $0.userId, displayName: "", avatarUrl: $0.avatarUrl,
                    color: "", role: $0.role, connected: false)
            })
    }

    /// Connect (the welcome arrives through the stream like every other frame) and
    /// run the store's mailbox until the transport closes.
    func run() async {
        try? await transport.connect()
        async let mailbox: Void = store.run(transport)
        await script()
        await mailbox
    }

    #if DEBUG
        private func writeWhenAsked(at path: String) async {
            let files = FileManager.default
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(20))
                guard let words = try? String(contentsOfFile: path + ".ask", encoding: .utf8).split(separator: " "),
                    words.count == 2, let letter = words[0].first, let cell = Int(words[1])
                else { continue }
                try? files.removeItem(atPath: path + ".ask")
                let before = chrome.penDone
                chrome.scriptPen([(letter: letter, cell: cell)])
                while chrome.penDone == before, !Task.isCancelled { try? await Task.sleep(for: .milliseconds(5)) }
                files.createFile(atPath: path + ".done", contents: nil)
            }
        }
    #endif

    private func script() async {
        try? await Task.sleep(for: .milliseconds(400))  // let the welcome land

        // Bee cheers on a loose cadence (Wave 7.5), default-on so the fixture room
        // always demonstrates reactions: her own word first, then around the board,
        // with 🔥 in the cycle as the receive-any proof (PROTOCOL.md §9: outside the
        // v1 send set, rendered anyway) and one quick repeat as the coalesce proof.
        // A child task, so the one-shot scripts below still run.
        if DemoFixture.requestedSalience(arguments) == nil { Task { await reactionLoop() } }

        if let index = arguments.firstIndex(of: "-i2cWord"),
            arguments.indices.contains(index + 1),
            let steps = Int(arguments[index + 1])
        {
            // Land the bar on a chosen word with no gesture (the presentBrowser
            // precedent): the wrapped bar's evidence needs the long fixture
            // clues selected, and simctl cannot tap.
            for _ in 0..<max(steps, 0) {
                selection.swipe(.nextWord)
            }
        }

        if let index = arguments.firstIndex(of: "-demoClue"),
            arguments.indices.contains(index + 1),
            let entry = DemoFixture.scriptedClue(arguments[index + 1], in: clues)
        {
            // Land the slot on a chosen clue length (Home Row evidence): the
            // one-word, two-line and 150-character clues, no gesture needed.
            selection.jump(to: ClueBrowserList.jumpTarget(entry))
        }

        if let index = arguments.firstIndex(of: "-demoBrowserCycle") {
            // The clue list over the keys on a timer (17.4 evidence; simctl cannot
            // tap): open, rest, close; open, choose a row, close. A child task, so it
            // composes with the other scripts.
            let lead =
                arguments.indices.contains(index + 1) ? Int(arguments[index + 1]) ?? 2_500 : 2_500
            Task { await browserCycle(lead: lead) }
        }

        #if DEBUG
            if let dressed = EndingSamples.requested(arguments), store.status == .ongoing {
                selection.jump(to: GridSelection(cell: dressed.lastSquare, isAcross: true))
                if !arguments.contains("-i2dComplete") { Task { await finishWhenSolved() } }
            }
            if let index = arguments.firstIndex(of: "-demoDressedReplay"), arguments.indices.contains(index + 1),
                let seconds = Double(arguments[index + 1]), let ending
            {
                Task {
                    try? await Task.sleep(for: .seconds(seconds))
                    EndingSamples.replay(ending)
                }
            }
            if arguments.contains("-demoDressedSay") {
                Task {
                    while !Task.isCancelled {
                        try? await Task.sleep(for: .seconds(3))
                        print("SAY", EndingFrames.said, FinishSoundLab.said)
                        fflush(stdout)
                    }
                }
            }
        #endif

        if arguments.contains("-demoFan") {
            try? await Task.sleep(for: .milliseconds(300))
            chrome.presentReactionFan()
        }

        if let index = arguments.firstIndex(of: "-demoFanScript") {
            // The fan's motion on a timer (evidence only; simctl cannot hold a
            // finger): open, slide, fire, stand, idle out, cancel, or hold while a
            // vote waits for it. A child task, so it composes with -voteOpen.
            let mode = arguments.indices.contains(index + 1) ? arguments[index + 1] : "full"
            Task { await fanScript(mode: mode) }
        }

        if let index = arguments.firstIndex(of: "-demoFlare") {
            // The flare (design/solve/FLARE.md; evidence only, simctl cannot hold a finger):
            // a friend calls the room, joins, the room is gone to and come back from, and
            // this person's own call key at rest, mid-hold and resting. A child task, so it
            // composes with -demoBoard and -stress.
            let mode = arguments.indices.contains(index + 1) ? arguments[index + 1] : "call"
            Task { await flareScript(mode: mode) }
        }

        if let mode = DemoFixture.requestedSalience(arguments) {
            Task { await salienceScript(mode: mode) }
        }

        if let index = arguments.firstIndex(of: "-demoEndgameScript"),
            arguments.indices.contains(index + 1)
        {
            // The endgame's intents on a timer (evidence only; simctl cannot tap or hold), in the
            // endgame lab's grammar (EndgameCommand.scripted): word:40@8,react:2@9 opens a word's
            // Story and holds the reaction key in its glass over the third emoji; press:120:2@9
            // holds the fan over a square at rest. A child task, so it composes.
            let script = arguments[index + 1]
            Task { await endgameScript(script) }
        }

        #if DEBUG
            if let index = arguments.firstIndex(of: "-demoHoldBackspace") {
                // A held Backspace (17.6; evidence only, simctl cannot hold a finger):
                // after a lead, Backspace goes down at the cursor and stays down for
                // the given milliseconds (default 2000), through the deck's own press
                // and release path, so the repeat, its stop at the word's start and
                // the release are recordable offline.
                let hold =
                    arguments.indices.contains(index + 1) ? Int(arguments[index + 1]) ?? 2_000 : 2_000
                Task {
                    try? await Task.sleep(for: .milliseconds(1_500))
                    chrome.scriptDeckTouch(.backspace, down: true)
                    try? await Task.sleep(for: .milliseconds(hold))
                    chrome.scriptDeckTouch(.backspace, down: false)
                }
            }
        #endif

        if let index = arguments.firstIndex(of: "-demoPencil") {
            // A board mixing pencil and ink (D33; evidence only, simctl cannot tap): the
            // deck's own path for your letters, delivered sequenced cellSets for Bee's.
            let leaveOn = !(arguments.indices.contains(index + 1) && arguments[index + 1] == "off")
            for character in "DA" {
                selection.press(.letter(character))
                try? await Task.sleep(for: .milliseconds(120))
            }
            selection.togglePencil()
            for character in "SH" {
                selection.press(.letter(character))
                try? await Task.sleep(for: .milliseconds(120))
            }
            if !leaveOn { selection.togglePencil() }
            // Let the loopback's echoes land, so Bee's events follow them in seq order.
            try? await Task.sleep(for: .milliseconds(300))
            var seq = store.seq
            for (cell, value) in [(18, "N"), (19, "D")] {
                seq += 1
                await transport.deliver(
                    .cellSet(
                        CellSetMessage(
                            seq: seq, cell: cell, value: value, by: "bee",
                            commandId: "demo-pencil-\(cell)", at: DemoFixture.isoNow(),
                            pencil: true)))
            }
        }

        if let index = arguments.firstIndex(of: "-demoPen"), arguments.indices.contains(index + 1) {
            let here = selection.selection
            let word = clues.clue(at: here.cell, isAcross: here.isAcross)?.cells ?? []
            let letters = Array(arguments[index + 1])
            try? await Task.sleep(for: .seconds(2))
            var script: [(letter: Character?, cell: Int)] = zip(letters, word).map { ($0, $1) }
            if arguments.contains("-demoPenRubs"), let first = word.first { script.append((nil, first)) }
            chrome.scriptPen(script)
        }

        #if DEBUG
            if let index = arguments.firstIndex(of: "-demoPenAsks"), arguments.indices.contains(index + 1) {
                Task { await writeWhenAsked(at: arguments[index + 1]) }
            }
        #endif

        if let index = arguments.firstIndex(of: "-demoRebus") {
            let mode = arguments.indices.contains(index + 1) ? arguments[index + 1] : "five"
            await rebusScript(mode: mode)
        }

        if arguments.contains("-i2bScript") {
            // The cursor opens on 1-Across (first playable, across); type the real
            // opening letters of DASH so the scripted fill lands correct on the grid.
            for character in "DAS" {
                selection.press(.letter(character))
                try? await Task.sleep(for: .milliseconds(120))
            }
            if arguments.contains("-i2bRebus") {
                selection.press(.rebus)
                for character in "HEART" {
                    selection.press(.letter(character))
                    try? await Task.sleep(for: .milliseconds(80))
                }
            }
        }

        if let index = arguments.firstIndex(of: "-i2cWeather") {
            let state = arguments.indices.contains(index + 1) ? arguments[index + 1] : ""
            switch state {
            case "resyncing":
                // A gapped seq: the store sends requestSync and holds resyncing
                // (the loopback never answers one, exactly what we want here).
                await transport.deliver(
                    .cellSet(
                        CellSetMessage(
                            seq: store.seq + 5, cell: 18, value: "N",
                            by: "bee", commandId: "demo-gap", at: DemoFixture.isoNow())))
            case "reconnecting":
                // The transport drop path, minus the socket: the store dims the
                // room; the countdown deadline is the composition root's to set
                // (in production the session adapter schedules the dial).
                store.connectionLost()
                chrome.reconnectRetryAt = Date.now.addingTimeInterval(9)
            default:
                break
            }
        }

        if arguments.contains("-i2cBrowser") {
            chrome.presentBrowser()
        }
        // (-i2cFacts retired with the facts morph, 2026-07-12: the facts
        // surface is a system sheet now, and a system presentation cannot be
        // scripted open, the same reasoning that retired -i2cRoster and
        // -i2fShare.)
        // (-i2fShare retired with the share morph card: share is a system
        // Menu now, and a system presentation cannot be scripted open, the
        // same reasoning that retired -i2cRoster.)
        if let index = arguments.firstIndex(of: "-i2cMelt"),
            arguments.indices.contains(index + 1),
            let progress = Double(arguments[index + 1])
        {
            // A held mid-melt frame: the SP-i1 evidence pattern (live glass at
            // intermediate geometry), since simctl cannot scrub a finger.
            chrome.meltProgress = min(max(progress, 0), 1)
        }
        // (-i2cRoster retired with the custom roster panel: the roster is a
        // system Menu now, and a system presentation cannot be scripted.)

        if arguments.contains("-i2cScript") {
            // Bee patrols: up her column (2-Down, ARGUE), then back down and across
            // her own word (7-Across, SOUND: cells 15-19), so presence marks move on
            // the board and her glint crosses the clue bar when she enters the word
            // it shows.
            let patrol = [17, 12, 7, 2, 7, 12, 17, 18, 19, 18, 17]
            for cell in patrol {
                await transport.deliver(
                    .cursor(CursorMessage(userId: "bee", cell: cell, direction: .across)))
                try? await Task.sleep(for: .milliseconds(900))
            }
        }

        if arguments.contains("-i2dComplete") || arguments.contains("-i2eSealedPill") {
            // The room finishes the puzzle: every empty playable cell fills as a
            // sequenced cellSet attributed by region (you, Bee, Ada), then the
            // server notices completion (INV-3: the event drives the store's one
            // transition; the celebration derives from it, never from render).
            try? await Task.sleep(for: .milliseconds(400))
            var seq = store.seq
            for cell in 0..<puzzle.cellCount
            where !puzzle.blocks.contains(cell) && store.renderValue(cell) == nil {
                // Each empty cell fills with its real solution letter, attributed by
                // region (you up top, Bee the middle band, Ada the foot), so the room
                // finishes on the verified fill, not filler.
                guard let value = solution[cell] else { continue }
                let band = (cell / puzzle.cols) * 5 / puzzle.rows
                let by = band < 2 ? "you" : band < 3 ? "bee" : "ada"
                seq += 1
                await transport.deliver(
                    .cellSet(
                        CellSetMessage(
                            seq: seq, cell: cell, value: value,
                            by: by, commandId: "demo-i2d-\(cell)",
                            at: DemoFixture.isoNow())))
            }
            try? await Task.sleep(for: .milliseconds(1600))
            seq += 1
            // Stats as the actor would stamp them: solveTimeSeconds from the same
            // timestamps the ambient clock reads, so the frozen bar clock and the
            // card's headline agree (PROTOCOL.md §6).
            let origin =
                store.firstFillAt.flatMap { try? Date($0, strategy: .iso8601) } ?? Date()
            await transport.deliver(
                .gameCompleted(
                    GameCompletedMessage(
                        seq: seq, at: DemoFixture.isoNow(),
                        stats: Stats(
                            solveTimeSeconds: max(0, Int(Date().timeIntervalSince(origin))),
                            totalEvents: arguments.contains("-stress") ? 1284 : 143,
                            participantCount: store.participants.count))))
            // (-i2eSealedPill retired with the facts morph, 2026-07-12: the
            // facts sheet no longer auto-summons at completion, so the sealed
            // pill stands as the record the instant the game completes, with
            // nothing to pour back for the screenshot.)
        }

        if arguments.contains("-i2dAbandoned") {
            // The host ends the game: the board freezes with the one-line notice.
            try? await Task.sleep(for: .milliseconds(600))
            await transport.deliver(
                .gameAbandoned(
                    GameAbandonedMessage(
                        seq: store.seq + 1, at: DemoFixture.isoNow(), by: "you")))
        }

        if arguments.contains("-i2dKicked") {
            // The wire notice (the store deliberately ignores the frame; the 1008
            // close follows in production), then the rendering flag, exactly as
            // the I3 session driver will set it (RoomChromeModel.kicked).
            try? await Task.sleep(for: .milliseconds(800))
            await transport.deliver(.kicked(KickedMessage(reason: "kicked")))
            chrome.kicked = true
        }

        // The check-vote scripts (Wave 15.10): each is a sequence of delivered wire events —
        // the same checkVoteOpened / checkVoteCast / checkVoteClosed / puzzleChecked frames a
        // real room would emit — so the card, the haptics, and the reveal run the production
        // beats end to end.
        if arguments.contains("-voteOpen") { await voteScript(mode: .open) }
        if arguments.contains("-voteFail") { await voteScript(mode: .fail) }
        if arguments.contains("-voteProposer") { await voteScript(mode: .proposerFail) }
        if arguments.contains("-votePass") { await voteScript(mode: .pass) }
        if arguments.contains("-voteSolo") { await voteScript(mode: .solo) }

        if arguments.contains("-i2cClueCycle") {
            // The breathing proof (the full-bleed ruling, owner ask 2026-07-10):
            // the selection walks the across words on a loop, so the bar cycles
            // one, two, and three lines while the board holds still under it.
            // A hand on the device and a screenshot pair read the same fact:
            // clue length never moves the grid. Last, because it never returns;
            // it composes with the one-shot scripts above.
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(1400))
                selection.swipe(.nextWord)
            }
        }
    }
}

extension DemoRoom {
    /// The last letter typed by hand ends the puzzle, as the server would.
    private func finishWhenSolved() async {
        while !Task.isCancelled, !solution.allSatisfy({ store.renderValue($0.key) == $0.value }) {
            try? await Task.sleep(for: .milliseconds(60))
        }
        // The letter comes back from the room first.
        try? await Task.sleep(for: .milliseconds(150))
        guard !Task.isCancelled, store.status == .ongoing else { return }
        await transport.deliver(
            .gameCompleted(
                GameCompletedMessage(
                    seq: store.seq + 1, at: DemoFixture.isoNow(),
                    stats: Stats(
                        solveTimeSeconds: 372, totalEvents: solution.count,
                        participantCount: store.participants.count))))
    }

    /// The scripted vote ceremonies (Wave 15.10). Wire events only, so the whole card path —
    /// solo suppression included — is exercised exactly as production emits it.
    private enum VoteScriptMode {
        case open, fail, proposerFail, pass, solo
    }

    private func voteScript(mode: VoteScriptMode) async {
        try? await Task.sleep(for: .milliseconds(800))
        var seq = store.seq

        func expires(in seconds: TimeInterval) -> String {
            Date(timeIntervalSinceNow: seconds).ISO8601Format()
        }

        // The pass and solo ceremonies need wrong letters standing so the reveal has marks
        // to wash: Bee and Ada write two wrong letters into 6-Across (FORCE).
        if mode == .pass || mode == .solo {
            for (cell, value, by) in [(5, "X", "bee"), (6, "Q", "ada")] {
                seq += 1
                await transport.deliver(
                    .cellSet(
                        CellSetMessage(
                            seq: seq, cell: cell, value: value, by: by,
                            commandId: "demo-vote-wrong-\(cell)", at: DemoFixture.isoNow())))
            }
            try? await Task.sleep(for: .milliseconds(600))
        }

        if mode == .solo {
            // The solo auto-pass: open, close, and check land as one command's burst; the UI
            // must show ZERO vote chrome and play the quiet checkLanded thud (Wave 15.10 fix).
            seq += 1
            await transport.deliver(
                .checkVoteOpened(
                    CheckVoteOpenedMessage(
                        seq: seq, by: "you", electorate: ["you"], needed: 1,
                        expiresAt: expires(in: 30), commandId: "demo-vote-solo",
                        at: DemoFixture.isoNow())))
            let voteSeq = seq
            seq += 1
            await transport.deliver(
                .checkVoteClosed(
                    CheckVoteClosedMessage(
                        seq: seq, voteSeq: voteSeq, outcome: .passed, at: DemoFixture.isoNow())))
            seq += 1
            await transport.deliver(
                .puzzleChecked(
                    PuzzleCheckedMessage(
                        seq: seq, wrongCells: [5, 6], checkCount: 1, by: "you",
                        commandId: "demo-vote-solo", at: DemoFixture.isoNow())))
            return
        }

        // The proposer: Bee for the room's view; YOU for the proposer's own view
        // ("Waiting for the room", and the post-fail tally).
        let proposer = mode == .proposerFail ? "you" : "bee"
        seq += 1
        await transport.deliver(
            .checkVoteOpened(
                CheckVoteOpenedMessage(
                    seq: seq, by: proposer, electorate: ["ada", "bee", "you"], needed: 2,
                    expiresAt: expires(in: 30), commandId: "demo-vote",
                    at: DemoFixture.isoNow())))
        let voteSeq = seq

        switch mode {
        case .open:
            // Ada's approval lands after a beat (a puck settles, a ballot tick); the vote
            // then stands open, the verbs live for you.
            try? await Task.sleep(for: .milliseconds(4000))
            seq += 1
            await transport.deliver(
                .checkVoteCast(
                    CheckVoteCastMessage(
                        seq: seq, voteSeq: voteSeq, by: "ada", approve: true,
                        commandId: "demo-vote-ada", at: DemoFixture.isoNow())))
        case .fail:
            try? await Task.sleep(for: .milliseconds(3000))
            seq += 1
            await transport.deliver(
                .checkVoteCast(
                    CheckVoteCastMessage(
                        seq: seq, voteSeq: voteSeq, by: "ada", approve: false,
                        commandId: "demo-vote-ada", at: DemoFixture.isoNow())))
            try? await Task.sleep(for: .milliseconds(2500))
            seq += 1
            await transport.deliver(
                .checkVoteClosed(
                    CheckVoteClosedMessage(
                        seq: seq, voteSeq: voteSeq, outcome: .failed, reason: .rejected,
                        at: DemoFixture.isoNow())))
        case .proposerFail:
            // The room turns you down: two rejections close it, and the proposer alone
            // reads "1 of 2" beside the calm line.
            for (delay, by) in [(3000, "ada"), (2000, "bee")] {
                try? await Task.sleep(for: .milliseconds(delay))
                seq += 1
                await transport.deliver(
                    .checkVoteCast(
                        CheckVoteCastMessage(
                            seq: seq, voteSeq: voteSeq, by: by, approve: false,
                            commandId: "demo-vote-\(by)", at: DemoFixture.isoNow())))
            }
            try? await Task.sleep(for: .milliseconds(800))
            seq += 1
            await transport.deliver(
                .checkVoteClosed(
                    CheckVoteClosedMessage(
                        seq: seq, voteSeq: voteSeq, outcome: .failed, reason: .rejected,
                        at: DemoFixture.isoNow())))
        case .pass:
            // Ada's approval reaches the majority (Bee + Ada of 2): the close and the
            // attributed check follow, and the reveal choreography runs (U6): the card
            // condenses to "Checking…", one breath, the wash, then "2 to fix" lands last.
            try? await Task.sleep(for: .milliseconds(3500))
            seq += 1
            await transport.deliver(
                .checkVoteCast(
                    CheckVoteCastMessage(
                        seq: seq, voteSeq: voteSeq, by: "ada", approve: true,
                        commandId: "demo-vote-ada", at: DemoFixture.isoNow())))
            try? await Task.sleep(for: .milliseconds(400))
            seq += 1
            await transport.deliver(
                .checkVoteClosed(
                    CheckVoteClosedMessage(
                        seq: seq, voteSeq: voteSeq, outcome: .passed, at: DemoFixture.isoNow())))
            seq += 1
            await transport.deliver(
                .puzzleChecked(
                    PuzzleCheckedMessage(
                        seq: seq, wrongCells: [5, 6], checkCount: 1, by: proposer,
                        commandId: "demo-vote", at: DemoFixture.isoNow())))
        case .solo:
            break  // handled above
        }
    }

    /// The rebus entry's states (design/solve/REBUS.md; evidence only, simctl cannot
    /// tap): every step is the selection model's own path, the one the Rebus key and the letter
    /// keys take, and friends' squares arrive as delivered sequenced cellSets.
    ///   two, five, ten   open an entry on the cursor's square and type that many letters
    ///   full             type ten, then an eleventh, which is refused (R9)
    ///   edit             write HEART, come back and open it again: the value selected (R5)
    ///   pencil           pencil mode on, then compose STAR (R7, R11)
    ///   rest             a busy board of written rebus squares at rest, one under a
    ///                    friend's puck (R20 to R23); compose with -demoBoard 15
    ///   check            the rest board, then a check that marks two rebus squares (R23)
    /// `-rebus.hintRetired YES` hides the first-time line (R25) for a run.
    private func rebusScript(mode: String) async {
        func type(_ letters: String) async {
            for character in letters {
                selection.press(.letter(character))
                try? await Task.sleep(for: .milliseconds(90))
            }
        }
        func compose(_ letters: String) async {
            selection.openRebus()
            try? await Task.sleep(for: .milliseconds(250))
            await type(letters)
        }
        let playable = (0..<puzzle.cellCount).filter { !puzzle.blocks.contains($0) }
        let start = selection.selection.cell
        try? await Task.sleep(for: .milliseconds(300))
        switch mode {
        case "two": await compose("AB")
        case "ten": await compose("ABCDEFGHIJ")
        case "full":
            await compose("ABCDEFGHIJ")
            try? await Task.sleep(for: .milliseconds(400))
            await type("K")
        case "edit":
            await compose("HEART")
            selection.commitRebus()
            try? await Task.sleep(for: .milliseconds(400))
            selection.jump(to: GridSelection(cell: start, isAcross: true))
            try? await Task.sleep(for: .milliseconds(300))
            selection.openRebus()
        case "pencil":
            selection.togglePencil()
            await compose("STAR")
        case "rest", "check":
            // Spread the values over the board, clear of the cursor's word.
            let picks = stride(from: playable.count / 5, to: playable.count, by: 7)
                .map { playable[$0] }
            let values = [
                "HEART", "STAR", "ONE", "AB", "ABCDEFGHIJ", "TEN", "MOON", "Q", "SEVENTY",
                "IOU", "LOVE", "ROSE", "X", "EIGHTY", "CAT", "DO", "NINE", "SUN",
            ]
            try? await Task.sleep(for: .milliseconds(300))
            // Each event takes the store's next seq when it goes, since Bee's reactions take
            // seqs too; a stale counter would gap and send the room resyncing.
            for (index, cell) in picks.enumerated() {
                let seq = store.seq + 1
                await transport.deliver(
                    .cellSet(
                        CellSetMessage(
                            seq: seq, cell: cell, value: values[index % values.count],
                            by: index.isMultiple(of: 2) ? "bee" : "you",
                            commandId: "demo-rebus-\(cell)", at: DemoFixture.isoNow(),
                            pencil: index % 5 == 3)))
                // Let the store take it before the next one reads its seq.
                for _ in 0..<50 where store.seq < seq {
                    try? await Task.sleep(for: .milliseconds(10))
                }
            }
            // A friend's puck on a rebus square narrows it (R22).
            if let puck = picks.first {
                await transport.deliver(
                    .cursor(CursorMessage(userId: "bee", cell: puck, direction: .across)))
            }
            guard mode == "check" else { return }
            try? await Task.sleep(for: .milliseconds(400))
            await transport.deliver(
                .puzzleChecked(
                    PuzzleCheckedMessage(
                        seq: store.seq + 1,
                        wrongCells: Array(picks.prefix(2)) + picks.dropFirst(3).prefix(1),
                        checkCount: 1, by: "bee", commandId: "demo-rebus-check",
                        at: DemoFixture.isoNow())))
        default:
            await compose("HEART")
        }
    }

    /// The scripted clue list (-demoBrowserCycle [lead ms]): the slot's tap, twice,
    /// through the model's own settle walk (the same call the tap makes). The second
    /// pass chooses a row the way a row tap does: the cursor lands on the chosen word's
    /// first empty cell (ClueBrowserList.rowTapTarget) and the list closes.
    private func browserCycle(lead: Int) async {
        func wait(_ milliseconds: Int) async {
            try? await Task.sleep(for: .milliseconds(milliseconds))
        }
        await wait(lead)
        chrome.settleMelt(open: true)
        await wait(2_200)
        chrome.settleMelt(open: false)
        await wait(1_800)
        chrome.settleMelt(open: true)
        await wait(1_600)
        let filled = Set((0..<puzzle.cellCount).filter { store.renderValue($0) != nil })
        if let chosen = clues.down.dropLast(1).last {
            selection.jump(to: ClueBrowserList.rowTapTarget(chosen, filled: filled))
        }
        chrome.settleMelt(open: false)
    }

    /// The scripted endgame (-demoEndgameScript): comma-separated `step@seconds`, each run at
    /// its second after the room starts, as the matching touch would.
    private func endgameScript(_ script: String) async {
        var elapsed = 0.0
        for item in script.split(separator: ",") {
            let parts = item.split(separator: "@")
            guard parts.count == 2, let at = Double(parts[1]) else { continue }
            // The room's own intents around the endgame: the bar's clue list, the Share… row.
            let room: RoomChromeModel.RoomScriptAction? =
                parts[0] == "clues" ? .clueList : parts[0] == "share" ? .share : nil
            let action = EndgameCommand.scripted(String(parts[0]))
            guard room != nil || action != nil else { continue }
            if at > elapsed { try? await Task.sleep(for: .seconds(at - elapsed)) }
            elapsed = max(elapsed, at)
            if let room { chrome.scriptRoom(room) } else if let action { chrome.scriptEndgame(action) }
        }
    }

    /// The scripted fan (-demoFanScript): `full` walks every way in and out with
    /// rests between so a recording can split them; `yield` holds mid-slide just
    /// before -voteOpen's card lands (~1.2 s after the welcome), so the card closes
    /// a held fan. Each step is the gesture's own model call (ReactionFanScriptStep).
    private func fanScript(mode: String) async {
        func wait(_ milliseconds: Int) async {
            try? await Task.sleep(for: .milliseconds(milliseconds))
        }
        if mode == "yield" {
            await wait(300)
            chrome.scriptReactionFan(.hold)
            await wait(250)
            chrome.scriptReactionFan(.slide(2))
            return
        }
        // A lead so the recorder is rolling before the first open (-demoFanLead <ms>
        // stretches it, to open the fan after a scripted completion, say).
        let lead =
            arguments.firstIndex(of: "-demoFanLead").flatMap {
                arguments.indices.contains($0 + 1) ? Int(arguments[$0 + 1]) : nil
            } ?? 2_500
        await wait(lead)
        // Hold, slide across all five and back, release over the third: fire.
        chrome.scriptReactionFan(.hold)
        await wait(450)
        for slot in [0, 1, 2, 3, 4, 3, 2] {
            chrome.scriptReactionFan(.slide(slot))
            await wait(160)
        }
        await wait(300)
        chrome.scriptReactionFan(.release(over: 2, onKey: false))
        await wait(1_600)
        // Tap the key: the fan stands, then idles out on its own after ~3 s.
        chrome.scriptReactionFan(.hold)
        await wait(90)
        chrome.scriptReactionFan(.release(over: nil, onKey: true))
        await wait(4_200)
        // Hold, slide, release off the row: cancel.
        chrome.scriptReactionFan(.hold)
        await wait(400)
        chrome.scriptReactionFan(.slide(1))
        await wait(400)
        chrome.scriptReactionFan(.slide(nil))
        await wait(200)
        chrome.scriptReactionFan(.release(over: nil, onKey: false))
        await wait(1_600)
        // Stand the fan, then tap an emoji: fire from the standing fan.
        chrome.scriptReactionFan(.hold)
        await wait(90)
        chrome.scriptReactionFan(.release(over: nil, onKey: true))
        await wait(1_000)
        chrome.scriptReactionFan(.tapEmoji(3))
    }

    /// The flare script (-demoFlare <mode>), each beat a delivered wire frame or the touch's
    /// own call, so the room's production path runs end to end:
    ///   busy   a late-game board (most squares filled, friends' cursors and stickers about),
    ///          then Bee calls the room to a word away from yours
    ///   join   Bee calls, then Ada calls the same word: one line, both names
    ///   go     Bee calls, then the line's tap goes there: the line offers the way back
    ///   replace  Bee calls, then Ada calls another word: the new one replaces it
    ///   call   your own call key: the fan stands with the key at rest, the key held half
    ///          way, then a real hold calls the room, and the fan stands again with the key
    ///          resting
    private func flareScript(mode: String) async {
        func wait(_ milliseconds: Int) async {
            try? await Task.sleep(for: .milliseconds(milliseconds))
        }
        var calls: [(String, Int, Bool)] = []
        func flare(_ userId: String, _ cell: Int, across: Bool = true) async {
            calls.removeAll { $0.0 == userId }
            calls.append((userId, cell, across))
            await transport.deliver(
                .flare(
                    FlareNotice(userId: userId, cell: cell, direction: across ? .across : .down)))
        }
        // A word to call away from the viewer's own (the cursor opens on the first across).
        let away = clues.across.dropFirst(clues.across.count / 2).first ?? clues.across.last
        let other = clues.down.dropFirst(clues.down.count / 3).first ?? clues.down.first
        let lead =
            arguments.firstIndex(of: "-demoFlareLead").flatMap {
                arguments.indices.contains($0 + 1) ? Int(arguments[$0 + 1]) : nil
            } ?? 1_600
        // -demoDuckHold <s>: hold the board's step back that long (a slow machine's stills).
        if let index = arguments.firstIndex(of: "-demoDuckHold"),
            arguments.indices.contains(index + 1), let hold = Double(arguments[index + 1])
        {
            chrome.duckHoldOverride = hold
        }
        // -demoFlareKeep: each caller calls again every 4 s, which joins their own flare and
        // restarts its time (F14), so the marks and the line stand for a slow still.
        let keep = arguments.contains("-demoFlareKeep")
        switch mode {
        case "busy":
            await busyBoard()
            await wait(lead)
            if let away { await flare("bee", away.cells[min(1, away.cells.count - 1)]) }
        case "join":
            await wait(lead)
            guard let away else { return }
            await flare("bee", away.cells[0])
            await wait(1_200)
            await flare("ada", away.cells[away.cells.count - 1])
        case "go":
            await wait(lead)
            guard let away else { return }
            await flare("bee", away.cells[min(1, away.cells.count - 1)])
            await wait(1_400)
            chrome.scriptRoom(.flareGo)
        case "replace":
            await wait(lead)
            guard let away, let other else { return }
            await flare("bee", away.cells[0])
            await wait(1_500)
            await flare("ada", other.cells[0], across: false)
        default:
            // Your own key: at rest, then held half way (a still cannot time a real hold),
            // then a real hold calls the room, and the fan stands again, resting.
            await wait(lead)
            chrome.presentReactionFan()
            await wait(2_000)
            chrome.callFillOverride = 0.5
            await wait(2_000)
            chrome.callFillOverride = nil
            chrome.scriptReactionFan(.callDown)
            await wait(900)
            chrome.scriptReactionFan(.callUp)
            chrome.scriptReactionFan(.release(over: nil, onKey: false))
            await wait(1_200)
            chrome.presentReactionFan()
        }
        while keep && !Task.isCancelled {
            await wait(4_000)
            for (userId, cell, across) in calls { await flare(userId, cell, across: across) }
        }
    }

    /// A late-game board for the flare's busy still: most open squares filled by the room,
    /// friends' cursors scattered, a few stickers landing.
    /// `joined` adds people to the room; `cursors` places them, scattered when nil.
    private func busyBoard(joined: [Participant] = [], cursors placed: [Cursor]? = nil) async {
        try? await Task.sleep(for: .milliseconds(200))
        let participants = store.participants + joined
        let people = participants.map(\.userId).filter { $0 != "you" }
        guard !people.isEmpty else { return }
        let playable = (0..<puzzle.cellCount).filter { !puzzle.blocks.contains($0) }
        // One snapshot at the room's own seq, so the loopback's echoes stay in order: the
        // room as it stands late in the game, most squares written by the room.
        let cells: [CrossyProtocol.Cell] = (0..<puzzle.cellCount).map { cell in
            if let held = store.cells[cell] { return held }
            guard !puzzle.blocks.contains(cell), (cell * 7 + cell / puzzle.cols) % 5 != 0,
                let value = solution[cell]
            else { return Cell(v: nil, by: nil) }
            return Cell(v: value, by: people[(cell / 3) % people.count])
        }
        let cursors = placed ?? people.prefix(6).enumerated().map { index, userId in
            Cursor(
                userId: userId, cell: playable[(index * 37 + 11) % playable.count],
                direction: index % 2 == 0 ? .across : .down)
        }
        await transport.deliver(
            .sync(
                SyncMessage(
                    board: Board(
                        seq: store.seq, status: .ongoing, firstFillAt: store.firstFillAt,
                        completedAt: nil, abandonedAt: nil, cells: cells,
                        participants: participants, cursors: cursors,
                        recentCommandIds: [], stats: nil))))
        await busyStickers()
    }

    private func busyStickers() async {
        let people = store.participants.map(\.userId).filter { $0 != "you" }
        let playable = (0..<puzzle.cellCount).filter { !puzzle.blocks.contains($0) }
        guard !people.isEmpty else { return }
        for (index, emoji) in ["🔥", "🤔", "🐐"].enumerated() {
            await transport.deliver(
                .reaction(
                    ReactionMessage(
                        userId: people[index % people.count], emoji: emoji,
                        cell: playable[(index * 53 + 29) % playable.count])))
        }
    }

    /// The board making room (-demoSalience): four people late in a solve, one friend in the
    /// entry your clue names, two elsewhere, and stickers kept standing. Your clue names one
    /// entry, three, the starred ones or none; `walk` leaves for a plain clue and comes back.
    private func salienceScript(mode: String) async {
        let named = clues.referencedIds(for: DemoFixture.namingClue(in: clues))
        let entries = clues.across + clues.down
        let seat = (entries.first { named.contains($0.id) } ?? clues.across[1]).cells
        let kit = Participant(
            userId: "kit", displayName: "Kit", avatarUrl: nil, color: "#C2498D", role: .solver,
            connected: true)
        let ada = clues.down[clues.down.count / 2].cells
        let bee = clues.across[clues.across.count * 3 / 5].cells
        await busyBoard(
            joined: [kit],
            cursors: [
                Cursor(userId: "bee", cell: bee[bee.count - 1], direction: .across),
                Cursor(userId: "ada", cell: ada[1], direction: .down),
                Cursor(userId: "kit", cell: seat[2], direction: .down),
            ])
        selection.jump(to: ClueBrowserList.jumpTarget(DemoFixture.namingClue(in: clues)))
        if mode == "walk" {
            Task {
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(2))
                    selection.jump(to: ClueBrowserList.jumpTarget(clues.across[0]))
                    try? await Task.sleep(for: .seconds(2))
                    selection.jump(
                        to: ClueBrowserList.jumpTarget(DemoFixture.namingClue(in: clues)))
                }
            }
        }
        // The same stickers again before they leave, so a still finds them at rest.
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(4))
            await busyStickers()
        }
    }

    /// The reaction script: every ~7 s Bee (or Ada, alternating) reacts at a cell in
    /// or near her word, cycling a set that includes 🔥 (receive-any, PROTOCOL.md
    /// §9); every third beat repeats the same reaction after a breath so the
    /// coalesce pulse shows in place of a second sprite.
    private func reactionLoop() async {
        let beats: [(user: String, emoji: String, cell: Int)] = [
            ("bee", "🎉", 17),
            ("bee", "🔥", 18),
            ("ada", "🤔", 12),
            ("bee", "👀", 15),
            ("ada", "💀", 7),
            ("bee", "🫡", 19),
        ]
        var index = 0
        while !Task.isCancelled {
            try? await Task.sleep(for: .milliseconds(index == 0 ? 2_600 : 7_000))
            let beat = beats[index % beats.count]
            await transport.deliver(
                .reaction(
                    ReactionMessage(userId: beat.user, emoji: beat.emoji, cell: beat.cell)))
            if index % 3 == 2 {
                try? await Task.sleep(for: .milliseconds(900))
                await transport.deliver(
                    .reaction(
                        ReactionMessage(userId: beat.user, emoji: beat.emoji, cell: beat.cell)))
            }
            index += 1
        }
    }
}

// MARK: - The fixture

enum DemoFixture {
    /// An original, fully-solvable 5x5 mini (two symmetric corner blocks), one
    /// teammate mid-solve (Bee wrote the start of 7-Across and parks her cursor in
    /// it), one away member so the roster shows presence, and everything else open
    /// for typing. The grid is fully checked: every white cell sits in both an across
    /// and a down word, and it solves to a real, verified fill (`miniSolution`). Wire
    /// colors are roster values (apps/ios/DESIGN.md §3); the wire is authoritative
    /// for slotting.
    ///
    /// Solution (# is a block):
    ///     # D A S H
    ///     F O R C E
    ///     A N G E L
    ///     S O U N D
    ///     T R E E #
    static func mini9(selfRole: Role = .host, stress: Bool = false) -> (puzzle: GridPuzzle, clues: ClueBook, welcome: WelcomeMessage) {
        let rows = 5
        let cols = 5
        let blocks: Set<Int> = [0, 24]  // 180-degree symmetric corners

        // Standard numbering scan: a playable cell numbers when it starts an
        // across or a down run (the ingested-clue mapping arrives with I3).
        var starts: [(number: Int, cell: Int)] = []
        var acrossRuns: [(number: Int, cells: [Int])] = []
        var downRuns: [(number: Int, cells: [Int])] = []
        var next = 1
        for cell in 0..<(rows * cols) where !blocks.contains(cell) {
            let row = cell / cols
            let col = cell % cols
            let startsAcross = col == 0 || blocks.contains(cell - 1)
            let startsDown = row == 0 || blocks.contains(cell - cols)
            guard startsAcross || startsDown else { continue }
            starts.append((next, cell))
            if startsAcross {
                var run: [Int] = []
                var cursor = cell
                while cursor / cols == row, !blocks.contains(cursor) {
                    run.append(cursor)
                    cursor += 1
                    if cursor % cols == 0 { break }
                }
                acrossRuns.append((next, run))
            }
            if startsDown {
                var run: [Int] = []
                var cursor = cell
                while cursor < rows * cols, !blocks.contains(cursor) {
                    run.append(cursor)
                    cursor += cols
                }
                downRuns.append((next, run))
            }
            next += 1
        }

        let puzzle = GridPuzzle(
            rows: rows, cols: cols,
            blocks: blocks,
            circles: [12],  // the center cell (the G at the heart of the grid)
            numbers: GridPuzzle.numbering(from: starts))

        let clues = ClueBook(
            across: zip(acrossRuns, acrossTexts).map { run, text in
                ClueEntry(number: run.number, text: text, cells: run.cells, isAcross: true)
            },
            down: zip(downRuns, downTexts).map { run, text in
                ClueEntry(number: run.number, text: text, cells: run.cells, isAcross: false)
            })

        // Bee's opening: the first three letters of 7-Across (SOUND -> S, O, U), the
        // correct letters of the real solution. Her cursor parks on the next cell.
        let fills: [Int: String] = [15: "S", 16: "O", 17: "U"]
        let cells: [CrossyProtocol.Cell] = (0..<(rows * cols)).map { cell in
            guard let value = fills[cell] else { return Cell(v: nil, by: nil) }
            return Cell(v: value, by: "bee")
        }

        let welcome = WelcomeMessage(
            protocolVersion: 1,
            selfIdentity: WelcomeMessage.SelfIdentity(userId: "you", role: selfRole),
            board: Board(
                seq: fills.count,
                status: .ongoing,
                // A believable ambient clock (ID-2): the room's first fill landed
                // a little over twelve minutes ago; under -stress, hours ago, so
                // the clock and the stats headline carry an hours-wide time.
                firstFillAt: iso(secondsAgo: stress ? 11_954 : 754),
                completedAt: nil,
                abandonedAt: nil,
                cells: cells,
                participants: participants(selfRole: selfRole, stress: stress),
                cursors: [Cursor(userId: "bee", cell: 18, direction: .across)],
                recentCommandIds: [],
                stats: nil))
        return (puzzle, clues, welcome)
    }

    /// The room's people. The plain trio matches I2's screenshots; -stress is
    /// the extremes pass (owner ask 2026-07-10): eleven people, long Discord
    /// names that must truncate in roster rows, a mix of connection states, so
    /// the pills' overflow count, the panel's height clamp, and every name slot
    /// get exercised before real rooms do it in production.
    private static func participants(selfRole: Role, stress: Bool) -> [Participant] {
        // Two members carry a fixture avatar (a bundled data URL, no network), so the
        // loopback room proves the layering offline: Bee is connected, so her image
        // draws over the initial at full strength, and Ada is away, so hers draws
        // under the same 0.35 dim the puck applies (PROTOCOL.md §4: the image inherits
        // the ring and the away dim). You keeps a null avatar, so its puck stays the
        // initial, the null-first-class case beside the two images.
        let core = [
            Participant(
                userId: "you", displayName: "You", avatarUrl: nil, color: "#6F66D4",
                role: selfRole, connected: true),
            Participant(
                userId: "bee", displayName: "Bee", avatarUrl: fixtureAvatarBee,
                color: "#17917F",
                role: selfRole == .host ? .solver : .host, connected: true),
            Participant(
                userId: "ada", displayName: "Ada", avatarUrl: fixtureAvatarAda,
                color: "#DE5722",
                role: .solver, connected: false),
        ]
        guard stress else { return core }
        let extras: [(String, String, String, Bool)] = [
            ("bartholomew", "bartholomew-the-unhurried", "#4C8DE8", true),
            ("anastasia", "Anastasia Wintergreen-Bellweather III", "#C2498D", true),
            ("gus", "gus", "#7A9B3E", false),
            ("percy", "PercyPuzzlesProfessionally", "#D9A036", true),
            ("mo", "mo & the marginalia", "#5B5F97", true),
            ("henrietta", "henrietta.of.the.long.crossings", "#3FA7A3", false),
            ("kit", "Kit", "#B0563A", true),
            ("wilhelmina", "wilhelmina_geraldine_fitzwilliam", "#8A6FC8", true),
        ]
        return core
            + extras.map {
                Participant(
                    userId: $0.0, displayName: $0.1, color: $0.2,
                    role: .solver, connected: $0.3)
            }
    }

    // MARK: Fixture avatars (bundled data URLs, not network fetches)

    /// Two small PNGs inlined as `data:` URLs, so the loopback room renders real
    /// avatar images with no server and no network (the same opaque-url path a
    /// production https url takes through URLSession, PROTOCOL.md §4). Distinct from
    /// the plain-color initial pucks on purpose, so a device screenshot proves the
    /// image layered over the initial rather than the initial alone. Bee is a cool
    /// geometric mark; Ada a warm two-tone disc.
    private static let fixtureAvatarBee =
        "data:image/png;base64,"
        + "iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAADhlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAqACAAQAAAABAAAAMKADAAQAAAABAAAAMAAAAAD4/042AAACg0lEQVRoBe1ZOUsDURCemKDEQoMHhoBBbTQaQRQRSy9QtLKwsLCw1MbO32Angq2FhYWCnSgI/gAlIigGGxUFiXgQLZRIPPIFEjYaZea93Y2BHViSze77jnnH7ry4WgZnPqmIo6SItaelOwYK3YNODxS6BzxWCTjeXsiBbh+Zzzk368QZQmZlUhWn6HvA1DlQ2RSg6lADVTT4fyS0Y3acni9j9BC9pKfzmx/XVX/QN+Ai8neHKNjfReU1vl91+BoDhCPY10kv93G62otQ7CBKpPkio2XAW+uj0OQQVdTX/So83wUYbZkYoEBvmKJru/R6F893G+s35TlQ1RykrrkJsXijKhgHBrBUQ8kACMPTo+QpK1XlzbYDBrBUTYgNYNi0Tg1TidudFaH7BVjABLY0ZAZSExZj3ozMfxcKTGBTikMSIgNYbaQTViIG2OCQhMgAlkqrQ8rBNoCH1F/rvFnGwAEubrAN4AlrV0i42AbyvR5YZUjCxTZgx/DJJETCxTbg8ZZl8C3/lHCxDViuWpGAbSD5mlCkkDeTcLEN4BXYrpBwsQ2gGLErJFxsAyim7AoJF9sAykBJ16qaBYek5GQbgCCUgVaHlENkADXs8/WtZR6Ana6TBQwiAyjAUcMmE28CCt6twAS2tMiXGUhpQQF+urpDH+/vPGWMu4AFTJXiXmwAeh7PruhkZcuUnkDmgQVMlVAykDERWVzXmhMY88BQFQ8dWvtC6PLDpQ3WxpYxu1gq/8XGVlpUamLH9qPpI2drsa3eqJniFzf/dGvRIBMPoOxDaKzHcIXoaHkz59ysE+U5YJYAXRzHgG4Gddu7nH/qdVOo2d6ZA5oJ1G7u9IB2CjUBvgCsasbF2M4EWAAAAABJRU5ErkJggg=="
    private static let fixtureAvatarAda =
        "data:image/png;base64,"
        + "iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAADhlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAqACAAQAAAABAAAAMKADAAQAAAABAAAAMAAAAAD4/042AAADVUlEQVRoBe1YbUsUURg9M7vjrrujub6QYGBaKlHmlygoev8QFES/NCIo8EPvFBR9MYtQSxMSDF9203HddXZmmzNZLKHeO/deXYTOp2Xuc895zt17n3nuWP78/ToOMexDnHucetqkgSAI8PHDDD5NTGNu9jvW17yYvq3dxcDgMZweG8aZs0NIpVLGZC1TW2hyYgqPHjzDynJpz+S6ujtw5951jI6N7BknO6htIAzrePzwOV48eSurGcddvXkBt+9eg21bieb9G6x9BlSSZxI0zLm60DLAbZN05RsT5lxy6EDZAA8s97wuyEEuVSgbYLURHViZpMhBLlUoG2CpNAUdLmUDrPOmoMOlbODPS8qECR0uZQMmEjfBoWyA7YEp6HApG2BvYwo6XMoG2JiZgg6XsgF2lWzMdEEOcqlC2QBbYnaVuiCHTnutdR9gS8yukj1NTy6D4x0uet0sCq0tcFscOPbv9fHDEN6Wj+LmFha9Cr6VPCyVq/Fc3bZaq50Oo6Q2pmexMjmFTD3ZzbRqWegaHUF+eBB2ZFYVSgbq0YoycS9KvO7XVLXjeZaThrttxNr+x5IQJjYQbJRRfP0e/nIxiY4w1ukuoHDpHFL5nDC2MSDRIfaLP7E8/tJ48kyICxJzRxpJIG2gtr6B1advEFaqSfgTxZKbGtSShZSBenThKL56h7C6JcurHEcNalFTBlIGvM9fUCutyfAZiaEWNWUgNBD6UamUJJMRlI2hJrVFEBqozC9ol0pREjuNszxTWwSxgYUfIo59G69IaAsNsHQ2CzUJbaGB/SybooUJJEq20IBIpNnjQgN2NtO0HFMS2kIDTuFI0wykJbSFBrJ9R5tmQEZbbKC/D2x5DxrUzEbaIggN2I6D/KmTIh7j49SktghCAyRwI7J0R7uIy9g4tagpAykDVnSBL1w+DzvTIsOpFUMNalFTBlIGSJRuy6PzxkXsZ1klNzWoJQtpAyRkSe2+dQW8/pkGOWNuidLZqJ34TszJh/pS3+ien1XKM3Mof51H4JUbh4S/U24OuRP9yA0NHPxnlZ2y81dLqC4uxZfz2rqHYLPy9x7Bmp5qzUZ72423X6a3B06n/mdJ5mHsDcWETCW10wLt9izRId6NpJnP/xto5upT+xcTfkuxPz1lPgAAAABJRU5ErkJggg=="

    static func isoNow() -> String {
        Date().ISO8601Format()
    }

    private static func iso(secondsAgo: TimeInterval) -> String {
        Date(timeIntervalSinceNow: -secondsAgo).ISO8601Format()
    }

    /// The verified solution by cell (the demo's local answer key, fixture data only,
    /// never a field on GridPuzzle or the wire ClientPuzzle, so INV-6 holds). The
    /// completion script writes these exact letters, so the room finishes on the real
    /// fill rather than filler.
    ///     # D A S H
    ///     F O R C E
    ///     A N G E L
    ///     S O U N D
    ///     T R E E #
    static let miniSolution: [Int: String] = [
        1: "D", 2: "A", 3: "S", 4: "H", 5: "F",
        6: "O", 7: "R", 8: "C", 9: "E", 10: "A",
        11: "N", 12: "G", 13: "E", 14: "L", 15: "S",
        16: "O", 17: "U", 18: "N", 19: "D", 20: "T",
        21: "R", 22: "E", 23: "E",
    ]

    /// Fixture clue prose, warm and plain (ID-5), one per run in scan order. The
    /// answers, across then down: DASH, FORCE, ANGEL, SOUND, TREE / DONOR, ARGUE,
    /// SCENE, HELD, FAST. One across clue runs long on purpose (the ClueFitLab
    /// corpus's honest lengths): the bar must still wrap it and a fixture screenshot
    /// must land on it (-i2cWord, -i2cClueCycle).
    private static let acrossTexts = [
        "Quick run for the door",  // DASH
        "Push with everything you have",  // FORCE
        "The one who leaves the porch light on and waits up",  // ANGEL
        "What a full room makes",  // SOUND
        "It holds the swing and the shade all summer",  // TREE
    ]

    private static let downTexts = [
        "Giver, no strings",  // DONOR
        "Talk in circles at the dinner table",  // ARGUE
        "The part of the play you remember after",  // SCENE
        "Kept close a good while",  // HELD
        "Quick, or going without breakfast",  // FAST
    ]
}

// MARK: - The synthetic boards (Home Row fixtures)

extension DemoFixture {
    /// The `-demoBoard N` size, when it names one of the synthetic boards.
    static func requestedBoardSize(_ arguments: [String]) -> Int? {
        guard let index = arguments.firstIndex(of: "-demoBoard"),
            arguments.indices.contains(index + 1),
            let size = Int(arguments[index + 1]), [15, 21, 25].contains(size)
        else { return nil }
        return size
    }

    /// The clue the `-demoClue` script lands on: on a synthetic board the bank's
    /// one-word, two-line and 150-character clues lead the across list; on the mini,
    /// its shortest, a wrapped and its longest clue.
    static func scriptedClue(_ name: String, in clues: ClueBook) -> ClueEntry? {
        let all = clues.across + clues.down
        switch name {
        case "one":
            return all.min { $0.text.count < $1.text.count }
        case "two":
            return clues.across.first { $0.text == twoLineClue }
                ?? all.first { $0.text.count > 40 && $0.text.count < 80 }
        case "long":
            return all.max { $0.text.count < $1.text.count }
        case "lateDown":
            // Deep in the Down section, so the list must open there (17.4).
            return clues.down.dropLast(2).last ?? clues.down.last
        default:
            return nil
        }
    }

    /// The `-demoSalience` mode, on a synthetic board only.
    static func requestedSalience(_ arguments: [String]) -> String? {
        guard requestedBoardSize(arguments) != nil,
            let index = arguments.firstIndex(of: "-demoSalience"),
            arguments.indices.contains(index + 1)
        else { return nil }
        return arguments[index + 1]
    }

    /// The clue `-demoSalience` stands you on.
    static func namingClue(in clues: ClueBook) -> ClueEntry { clues.across[clues.across.count / 2] }

    /// The same clues with that one naming others: one entry, three, or the starred ones.
    static func namingClues(_ clues: ClueBook, mode: String?) -> ClueBook {
        guard let mode else { return clues }
        let long = clues.across.filter { $0.cells.count > 4 && $0 != namingClue(in: clues) }
        let picked = [long.count / 4, long.count / 2 + 1, long.count - 2].map { long[$0] }
        let across = picked.map { "\($0.number)" }
        let text: String
        switch mode {
        case "one", "walk": text = "See \(across[0])-Across"
        case "three":
            text = "With \(across[0])-, \(across[1])- and \(across[2])-Across, a day at the lake"
        case "starred": text = "What the answers to the starred clues have in common"
        default: text = "Harbor sight at dawn"
        }
        let starred = Set(mode == "starred" ? picked.map(\.id) + [clues.down[2].id] : [])
        func told(_ clue: ClueEntry) -> ClueEntry {
            ClueEntry(
                number: clue.number,
                text: clue == namingClue(in: clues)
                    ? text : (starred.contains(clue.id) ? "*" : "") + clue.text,
                cells: clue.cells, isAcross: clue.isAcross)
        }
        return ClueBook(across: clues.across.map(told), down: clues.down.map(told))
    }

    /// The one-word, two-line and 150-character clues every synthetic board leads
    /// with (design/solve/UX.md: the slot's three regimes).
    static let oneWordClue = "Sprint"
    static let twoLineClue =
        "The one who leaves the porch light on and waits up until everyone is home"
    static let longClue =
        "Classic 1967 film whose title character, a recent college graduate, drifts through a "
        + "summer of pool floats and an awkward affair before a wedding run."

    /// A synthetic N x N board (N = 15 or 21): a 180-degree symmetric block pattern
    /// with no one-letter runs, standard numbering, a clue bank cycled over the runs
    /// (the three regimes first), a teammate mid-solve and a scattering of fills so
    /// the board reads in progress. Synthetic fills and clues: nothing here is a real
    /// puzzle, and nothing touches the network.
    static func synthetic(size: Int, selfRole: Role = .host, stress: Bool = false)
        -> (puzzle: GridPuzzle, clues: ClueBook, welcome: WelcomeMessage)
    {
        let blocks = syntheticBlocks(size: size)
        let (starts, acrossRuns, downRuns) = numberRuns(rows: size, cols: size, blocks: blocks)
        let puzzle = GridPuzzle(
            rows: size, cols: size, blocks: blocks, circles: [],
            numbers: GridPuzzle.numbering(from: starts))

        let leading = [oneWordClue, twoLineClue, longClue]
        let across = acrossRuns.enumerated().map { index, run in
            ClueEntry(
                number: run.number,
                text: index < leading.count
                    ? leading[index] : syntheticClueBank[index % syntheticClueBank.count],
                cells: run.cells, isAcross: true)
        }
        let down = downRuns.enumerated().map { index, run in
            ClueEntry(
                number: run.number,
                text: syntheticClueBank[(index * 7 + 3) % syntheticClueBank.count],
                cells: run.cells, isAcross: false)
        }

        // A board in progress: about one square in six carries a letter, Bee's and
        // Ada's alternating; the first across word stays open for typing.
        let solution = syntheticSolution(size: size)
        let firstWord = Set(acrossRuns.first?.cells ?? [])
        let cells: [CrossyProtocol.Cell] = (0..<(size * size)).map { cell in
            guard let letter = solution[cell], !firstWord.contains(cell),
                (cell * 37 + (cell / size) * 11) % 6 == 0
            else { return Cell(v: nil, by: nil) }
            return Cell(v: letter, by: cell % 4 == 0 ? "ada" : "bee")
        }
        let filled = cells.filter { $0.v != nil }.count
        let beeCell = acrossRuns.dropFirst(4).first?.cells.first ?? 18

        let welcome = WelcomeMessage(
            protocolVersion: 1,
            selfIdentity: WelcomeMessage.SelfIdentity(userId: "you", role: selfRole),
            board: Board(
                seq: filled,
                status: .ongoing,
                firstFillAt: iso(secondsAgo: stress ? 11_954 : 754),
                completedAt: nil,
                abandonedAt: nil,
                cells: cells,
                participants: participants(selfRole: selfRole, stress: stress),
                cursors: [Cursor(userId: "bee", cell: beeCell, direction: .across)],
                recentCommandIds: [],
                stats: nil))
        return (puzzle, ClueBook(across: across, down: down), welcome)
    }

    /// The synthetic answer key: a deterministic letter per open square (demo data
    /// only, never on GridPuzzle or the wire, so INV-6 holds).
    static func syntheticSolution(size: Int) -> [Int: String] {
        let blocks = syntheticBlocks(size: size)
        let letters = Array("ESTARNOLIDECHAPMUTRYWBSGEN")
        var solution: [Int: String] = [:]
        for cell in 0..<(size * size) where !blocks.contains(cell) {
            solution[cell] = String(letters[(cell * 11 + cell / size * 5) % letters.count])
        }
        return solution
    }

    /// The block pattern: a lattice on the symmetric rows and columns (every fourth
    /// line on 15, the 4/8/12/16 lines on 21), plus short notches off two edges and,
    /// on 21, the centre. Every notch has its 180-degree twin.
    private static func syntheticBlocks(size: Int) -> Set<Int> {
        let lattice: [Int] = size == 25 ? [4, 9, 15, 20] : size == 21 ? [4, 8, 12, 16] : [3, 7, 11]
        var points: [(Int, Int)] = []
        for row in lattice {
            for col in lattice { points.append((row, col)) }
        }
        let notch = size == 21 ? 6 : 5
        points += [(0, notch), (1, notch), (notch, 0), (notch, 1)]
        if size == 21 { points.append((10, 10)) }
        var blocks: Set<Int> = []
        for (row, col) in points {
            blocks.insert(row * size + col)
            blocks.insert((size - 1 - row) * size + (size - 1 - col))
        }
        return blocks
    }

    /// The standard numbering scan (the mini's, shared): a playable square numbers
    /// when it starts an across or a down run.
    private static func numberRuns(rows: Int, cols: Int, blocks: Set<Int>) -> (
        starts: [(number: Int, cell: Int)],
        across: [(number: Int, cells: [Int])],
        down: [(number: Int, cells: [Int])]
    ) {
        var starts: [(number: Int, cell: Int)] = []
        var across: [(number: Int, cells: [Int])] = []
        var down: [(number: Int, cells: [Int])] = []
        var next = 1
        for cell in 0..<(rows * cols) where !blocks.contains(cell) {
            let row = cell / cols
            let col = cell % cols
            let startsAcross =
                (col == 0 || blocks.contains(cell - 1))
                && col + 1 < cols && !blocks.contains(cell + 1)
            let startsDown =
                (row == 0 || blocks.contains(cell - cols))
                && row + 1 < rows && !blocks.contains(cell + cols)
            guard startsAcross || startsDown else { continue }
            starts.append((next, cell))
            if startsAcross {
                var run: [Int] = []
                var cursor = cell
                while cursor / cols == row, !blocks.contains(cursor) {
                    run.append(cursor)
                    cursor += 1
                    if cursor % cols == 0 { break }
                }
                across.append((next, run))
            }
            if startsDown {
                var run: [Int] = []
                var cursor = cell
                while cursor < rows * cols, !blocks.contains(cursor) {
                    run.append(cursor)
                    cursor += cols
                }
                down.append((next, run))
            }
            next += 1
        }
        return (starts, across, down)
    }

    /// Plain synthetic clue prose (ID-5), a range of honest lengths.
    private static let syntheticClueBank = [
        "Quick run for the door",
        "Push with everything you have",
        "What a full room makes",
        "It holds the swing and the shade all summer",
        "Giver, no strings",
        "Talk in circles at the dinner table",
        "The part of the play you remember after",
        "Kept close a good while",
        "Quick, or going without breakfast",
        "Harbor sight at dawn",
        "Word before a long story, often",
        "Something left on the windowsill to cool",
        "Not quite a whisper",
        "Where the trail turns back toward the lake and the last light",
        "Map feature",
        "Ending for a good evening",
    ]
}

// MARK: - The loopback transport

/// The scripted transport (ARCHITECTURE.md §7): yields the welcome on connect and
/// echoes every mutation as the next sequenced cellSet, so the optimistic overlay
/// clears through the same path production will use. Ephemeral frames (moveCursor,
/// heartbeat) vanish exactly as a serverless room would swallow them; requestSync
/// never fires because the loopback cannot gap, except when a demo script gaps it
/// on purpose. `deliver` lets scripts speak as the room (teammate cursors, forced
/// gaps).
actor LoopbackTransport: Transport {
    nonisolated let inbound: AsyncStream<ServerMessage>
    private let deliveries: AsyncStream<ServerMessage>.Continuation

    private let welcome: WelcomeMessage
    private let selfUserId: String
    private var seq: Int
    private var firstFillAt: String?

    init(welcome: WelcomeMessage) {
        self.welcome = welcome
        self.selfUserId = welcome.selfIdentity.userId
        self.seq = welcome.board.seq
        self.firstFillAt = welcome.board.firstFillAt
        (inbound, deliveries) = AsyncStream.makeStream()
    }

    /// The room's TV switches as this stand-in room holds them (PROTOCOL.md §9b).
    private var screenOptions = BoardScreenOptions.off

    func connect() async throws {
        deliveries.yield(.welcome(welcome))
    }

    /// A scripted frame from "the room": teammate cursors, forced gaps.
    func deliver(_ message: ServerMessage) {
        deliveries.yield(message)
    }

    func send(_ message: ClientMessage) async {
        switch message {
        case .placeLetter(let place):
            seq += 1
            var establishing: String?
            if firstFillAt == nil {
                firstFillAt = Self.now()
                establishing = firstFillAt
            }
            deliveries.yield(
                .cellSet(
                    CellSetMessage(
                        seq: seq, cell: place.cell, value: place.value,
                        by: selfUserId, commandId: place.commandId, at: Self.now(),
                        firstFillAt: establishing, pencil: place.pencil, hand: place.hand)))
        case .clearCell(let clear):
            seq += 1
            deliveries.yield(
                .cellSet(
                    CellSetMessage(
                        seq: seq, cell: clear.cell, value: nil,
                        by: selfUserId, commandId: clear.commandId, at: Self.now())))
        case .setScreenOptions(let flip):
            // The room's answer, as the session's step gives it (PROTOCOL.md §9b): each flag
            // carried is set, the other kept, and the new state goes back as the notice.
            if let openClues = flip.openClues { screenOptions.openClues = openClues }
            if let joinCode = flip.joinCode { screenOptions.joinCode = joinCode }
            deliveries.yield(.screenOptions(ScreenOptionsNotice(options: screenOptions)))
        case .hello, .moveCursor, .react, .flare, .checkPuzzle, .castCheckVote, .heartbeat,
            .requestSync, .movePlayback:
            // Ephemerals vanish exactly as a serverless room would swallow them;
            // a react in particular is never echoed even by real servers
            // (PROTOCOL.md §9), so the local echo is the only sticker you see.
            break
        }
    }

    func close() async {
        deliveries.finish()
    }

    private static func now() -> String {
        Date().ISO8601Format()
    }
}
