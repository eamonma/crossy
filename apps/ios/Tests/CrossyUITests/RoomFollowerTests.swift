import CrossyCopy
import CrossyParty
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The endgame's remote (RoomFollower): the party's link, the follower's fold and a real player
// through its handle. A fake link stands in for the session; a manual clock runs the player, the
// follower's timers and the frames a view would draw. Rows cross only here: the wire speaks the
// shared index (PROTOCOL.md §9a), the player the rows iOS shows.

@MainActor
final class RoomFollowerTests: XCTestCase {
    // MARK: - The stand-ins

    /// The session's side of the party's port.
    final class FakeLink: PartyLink {
        private var listeners: [Int: @MainActor (PartyFrame) -> Void] = [:]
        private var next = 0
        private(set) var known: PartyKnown?
        private(set) var sent: [MovePlaybackMessage] = []

        func listen(_ listener: @escaping @MainActor (PartyFrame) -> Void) -> @MainActor () -> Void {
            let id = next
            next += 1
            listeners[id] = listener
            if let known { listener(known.snapshot) }
            return { [weak self] in _ = self?.listeners.removeValue(forKey: id) }
        }

        func send(_ message: MovePlaybackMessage) { sent.append(message) }

        func deliver(_ frame: PartyFrame) {
            var room = known ?? PartyKnown(playback: nil, screens: 0)
            room.take(frame)
            known = room
            for listener in listeners.sorted(by: { $0.key < $1.key }).map(\.value) { listener(frame) }
        }
    }

    /// One clock for the player, the follower and its timers.
    final class Time {
        var t = 0.0
        var due: [(at: Double, order: Int, run: @MainActor () -> Void)] = []
        var order = 0
    }

    private var time = Time()
    private var link = FakeLink()
    private var said: [String] = []
    private var nonces = 0

    override func setUp() {
        time = Time()
        link = FakeLink()
        said = []
        nonces = 0
    }

    private struct Room {
        let player: EndgamePlayer
        let follower: RoomFollower
        let rows: RoomRows
        let shared: [EndgameRow]
        let me: EndgameMember
        let other: EndgameMember
    }

    private func room(_ key: String = "seven", reduceMotion: Bool = false) -> Room {
        let fixture = EndgameFixtures.room(key)
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let log = EndgamePlayLog(fixture.keystrokes)
        let shown = EndgameRows.told(
            log: log, finished: fixture.keystrokes.rows, picks: fixture.picks, words: fixture.words
        ) { names[$0] }
        let shared = EndgameRows.logRows(
            log: log, finished: fixture.keystrokes.rows, picks: fixture.picks, words: fixture.words
        ) { names[$0] }
        let time = time
        let player = EndgamePlayer(log: log, rows: shown, clock: { time.t })
        player.layout(centres: shown.indices.map { 22.0 + 44.0 * Double($0) })
        let rows = RoomRows(shared: shared, shown: shown)
        let me = fixture.members[0]
        let follower = RoomFollower(
            link: link, me: me.userId, rows: rows, handle: player.handle, reduceMotion: reduceMotion,
            nameOf: { names[$0] },
            schedule: { [time] seconds, run in
                time.order += 1
                time.due.append((time.t + seconds, time.order, run))
            },
            now: { time.t },
            newNonce: { [unowned self] in
                nonces += 1
                return "x\(nonces)"
            },
            say: { [unowned self] in said.append($0) })
        return Room(
            player: player, follower: follower, rows: rows, shared: shared, me: me,
            other: fixture.members[1])
    }

    /// Run time forward to `to`, as a view draws frames: rows passed are reported, motions that
    /// run out settle, and timers fire when due.
    private func run(_ r: Room, to: Double) {
        while time.t < to - 1e-9 {
            let step = min(1.0 / 60, to - time.t)
            let next = time.t + step
            while let i = time.due.indices.filter({ time.due[$0].at <= next + 1e-9 })
                .min(by: { (time.due[$0].at, time.due[$0].order) < (time.due[$1].at, time.due[$1].order) })
            {
                let timer = time.due.remove(at: i)
                time.t = max(time.t, timer.at)
                timer.run()
            }
            time.t = next
            r.player.report(at: time.t)
            if r.player.frame(at: time.t).finished { r.player.settle(at: time.t) }
        }
    }

    private var rev = 0

    private func playback(
        _ r: Room, row: Int, _ state: PlaybackState, by: String? = nil, fp: String? = nil
    ) -> RoomPlayback {
        rev += 1
        return RoomPlayback(
            rev: rev, touchRev: rev, fp: fp ?? r.rows.fp, row: row, state: state, by: by ?? r.other.userId)
    }

    private func notice(
        _ r: Room, row: Int, _ state: PlaybackState, via: PlaybackVia = .press, by: String? = nil,
        fp: String? = nil, nonce: String = "n", word: PlaybackWord? = nil
    ) -> PartyFrame {
        let p = playback(r, row: row, state, by: by, fp: fp)
        return .playback(
            PlaybackNotice(
                rev: p.rev, touchRev: p.touchRev, fp: p.fp, row: p.row, state: p.state, by: p.by,
                via: via, nonce: nonce, word: word))
    }

    /// A shared pick row past the top, and the next one after it.
    private func picks(_ r: Room) -> [Int] { r.rows.kinds.indices.filter { r.rows.kinds[$0] == .pick } }

    private func touches(_ via: MovePlaybackTouch.Via) -> [MovePlaybackTouch] {
        link.sent.compactMap { if case .touch(let t) = $0, t.via == via { t } else { nil } }
    }

    /// A room with a TV, this phone following it at rest on a pick.
    private func following(_ key: String = "seven", reduceMotion: Bool = false) -> (Room, Int) {
        let r = room(key, reduceMotion: reduceMotion)
        let at = picks(r)[1]
        link.deliver(.snapshot(playback: playback(r, row: at, .paused), screens: 1))
        run(r, to: 1)
        return (r, at)
    }

    // MARK: - No TV: the endgame alone

    func test_noScreen_isTheEndgameAlone_sendingNothing_PROTOCOL12b() {
        let r = room()
        link.deliver(.snapshot(playback: playback(r, row: picks(r)[1], .paused), screens: 0))
        run(r, to: 1)
        XCTAssertEqual(r.follower.face, .hidden)
        XCTAssertEqual(r.player.handle.row, r.player.endRow, "the room does not move a phone with no TV")
        r.player.toggle(at: time.t)
        r.player.step(1, at: time.t)
        r.player.browse(to: 0, at: time.t, travel: false)
        XCTAssertEqual(link.sent, [], "with no TV, nothing is sent")
    }

    // MARK: - Following

    func test_aScreen_turnsWatchingOn_andThisPhoneGoesToTheRoom_PROTOCOL9a() {
        let (r, at) = following()
        XCTAssertEqual(r.follower.face, .following)
        XCTAssertTrue(r.follower.watching)
        XCTAssertEqual(r.player.handle.row, r.rows.shown(at))
        XCTAssertEqual(r.player.handle.state, .paused)
    }

    func test_aPress_drivesTheRoom_inTheSharedIndex_PROTOCOL9a() {
        let (r, _) = following()
        let landed = r.player.step(1, at: time.t)
        let press = touches(.press).last
        XCTAssertEqual(press?.fp, EndgameRows.fingerprint(EndgameRows.keys(r.shared)))
        XCTAssertEqual(
            press?.row, r.shared.firstIndex { EndgameRows.key($0) == EndgameRows.key(r.player.rows[landed]) },
            "the row's own key in the shared rows")
        XCTAssertEqual(press?.state, .paused)
    }

    func test_anotherMembersPress_movesThisPhone_andNamesThemForABeat() {
        let (r, at) = following()
        let to = picks(r).first { $0 > at }!
        link.deliver(notice(r, row: to, .playing))
        XCTAssertEqual(r.player.handle.row, r.rows.shown(to))
        XCTAssertEqual(r.player.handle.state, .playing)
        XCTAssertEqual(r.follower.mover?.userId, r.other.userId)
        XCTAssertEqual(r.follower.mover?.verb, .played)
        XCTAssertEqual(said, [Copy.endgame.remote.moved(verb: "played", name: r.other.name)])
        run(r, to: time.t + RoomFollowTiming.ios.moverBeat + 0.1)
        XCTAssertNil(r.follower.mover, "the name stands for a beat")
    }

    func test_aMoveThatKeepsTheState_isSaidAsMoved() {
        let (r, at) = following()
        let to = picks(r).first { $0 > at }!
        link.deliver(notice(r, row: to, .paused))
        XCTAssertEqual(r.follower.mover?.verb, .moved)
    }

    func test_myOwnTouch_namesNobody() {
        let (r, at) = following()
        link.deliver(notice(r, row: at, .paused, by: r.me.userId))
        XCTAssertNil(r.follower.mover)
    }

    // MARK: - Out, and the two ways back

    func test_browsingARow_stepsOut_andBackReturnsToTheRoom() {
        let (r, at) = following()
        r.player.browse(to: 0, at: time.t, travel: false)
        XCTAssertEqual(r.follower.face, .out)
        XCTAssertEqual(link.sent, [], "browsing sends nothing")
        r.follower.back()
        XCTAssertEqual(r.follower.face, .following)
        XCTAssertEqual(r.player.handle.row, r.rows.shown(at))
    }

    func test_playFromHere_pressesForEveryone_fromThisPhonesRow() {
        let (r, _) = following()
        r.player.browse(to: 0, at: time.t, travel: false)
        r.follower.playFromHere()
        XCTAssertEqual(r.follower.face, .following)
        let press = touches(.press).last
        XCTAssertEqual(press?.row, r.rows.shared(0))
        XCTAssertEqual(press?.state, .playing)
    }

    func test_aRoomOnOtherRows_isOutOfDate_withPlayFromHereAlone_PROTOCOL9a() {
        let (r, _) = following()
        link.deliver(notice(r, row: 2, .playing, fp: "99-0a1b2c3d"))
        XCTAssertEqual(r.follower.face, .outOfDate)
        r.follower.back()
        XCTAssertEqual(r.follower.face, .outOfDate, "the room's rows are not this phone's")
        r.follower.playFromHere()
        XCTAssertEqual(touches(.press).last?.fp, r.rows.fp, "play from here re-anchors the room (§9a, 5)")
    }

    // MARK: - Watching together

    func test_watchingOff_isThePersonsOwn_sendingNothing() {
        let (r, _) = following()
        r.follower.setWatching(false)
        XCTAssertEqual(r.follower.face, .alone)
        let row = r.player.handle.row
        r.player.step(1, at: time.t)
        XCTAssertEqual(link.sent, [])
        link.deliver(notice(r, row: 0, .paused))
        XCTAssertNotEqual(r.player.handle.row, r.rows.shown(0))
        XCTAssertNotEqual(r.player.handle.row, row, "the step was the person's own")
    }

    func test_theLastScreenLeaving_turnsWatchingOff_PROTOCOL12b() {
        let (r, _) = following()
        link.deliver(.screens(0))
        XCTAssertEqual(r.follower.face, .hidden)
        XCTAssertFalse(r.follower.watching)
        r.player.step(1, at: time.t)
        XCTAssertEqual(link.sent, [])
    }

    // MARK: - The TV stages, the phones glance

    func test_quiet_whileTheRoomPlaysOnATV_andThePageIsThePhonesWhenItPauses() {
        let (r, at) = following()
        XCTAssertFalse(r.follower.quiet, "paused: the page is the phone's")
        link.deliver(notice(r, row: at, .playing))
        XCTAssertTrue(r.follower.quiet, "the room plays on the TV: board, strip and bar")
        link.deliver(notice(r, row: at, .paused))
        XCTAssertFalse(r.follower.quiet)
        link.deliver(notice(r, row: at, .playing))
        r.follower.setWatching(false)
        XCTAssertFalse(r.follower.quiet, "Watching together off: the page is the phone's")
    }

    func test_quiet_endsWhenThePlayRunsOutToTheEnd() {
        let (r, at) = following()
        link.deliver(notice(r, row: at, .playing))
        XCTAssertTrue(r.follower.quiet)
        link.deliver(notice(r, row: r.rows.kinds.count - 1, .playing, via: .cue))
        XCTAssertFalse(r.follower.quiet, "the room's play stays playing on the end row: the page is the phone's")
    }

    func test_quiet_neverWithNoTV() {
        let (r, at) = following()
        link.deliver(notice(r, row: at, .playing))
        link.deliver(.screens(0))
        XCTAssertFalse(r.follower.quiet)
    }

    func test_liftAMoment_offersTheWordItNamesFirst_andNothingForOneThatNamesNone() {
        let r = room()
        let named = r.player.rows.indices.first { (r.player.rows[$0].rendered?.clues.isEmpty ?? true) == false }!
        XCTAssertEqual(EndgameLift.word(r.player.rows[named]), r.player.rows[named].rendered?.clues.first)
        if let none = r.player.rows.indices.first(where: {
            r.player.rows[$0].rendered.map { $0.clues.isEmpty } ?? false
        }) {
            XCTAssertNil(EndgameLift.word(r.player.rows[none]), "a moment that names no word offers nothing")
        }
        let word = r.player.rows.indices.first { r.player.rows[$0].rendered == nil }!
        XCTAssertNil(EndgameLift.word(r.player.rows[word]), "a word row is no moment")
    }

    func test_liftAMoment_sendsTodaysShowAWordPress_forItsWord_PROTOCOL9a() {
        let r = room()
        let at = picks(r).first { EndgameLift.word(r.player.rows[r.rows.shown($0)]) != nil }!
        link.deliver(.snapshot(playback: playback(r, row: at, .paused), screens: 1))
        run(r, to: 1)
        let word = EndgameLift.word(r.player.rows[r.rows.shown(at)])!
        XCTAssertEqual(r.follower.wordControl(for: word), .show)
        r.follower.show(word)
        XCTAssertEqual(
            link.sent,
            [.touch(MovePlaybackTouch(fp: r.rows.fp, row: at, state: .paused, via: .press, nonce: "x1", word: wire(word)))])
    }

    // MARK: - Scrubs, echoes

    func test_scrubs_goOutAtMostEvery250ms_andTheReleaseAtOnce_PROTOCOL9a() {
        let (r, _) = following()
        r.player.beginDrag(at: time.t)
        let from = r.player.y
        r.player.drag(to: from - 44)
        r.player.drag(to: from - 88)
        r.player.drag(to: from - 132)
        XCTAssertEqual(touches(.scrub).count, 1, "one scrub in the first 250 ms")
        let latest = r.rows.shared(r.player.handle.row)
        run(r, to: time.t + 0.26)
        XCTAssertEqual(touches(.scrub).count, 2)
        XCTAssertEqual(touches(.scrub).last?.row, latest, "the window sends the latest row")
        XCTAssertEqual(touches(.scrub).last?.state, .paused)
        r.player.letGo(onto: r.player.handle.row, at: time.t)
        XCTAssertEqual(touches(.release).count, 1)
    }

    func test_anEchoThatNeverComes_returnsToTheRoomAfter2s_PROTOCOL9a() {
        let (r, at) = following()
        let stepped = r.player.step(1, at: time.t)
        let to = picks(r).first { $0 > at + 2 } ?? 0
        // Ordered before this phone's touch, which replaces it: ignored while the touch is out.
        link.deliver(notice(r, row: to, .paused))
        XCTAssertEqual(r.player.handle.row, stepped)
        run(r, to: time.t + 2.05)
        XCTAssertEqual(r.player.handle.row, r.rows.shown(to), "the late echo gives the room back")
    }

    // MARK: - Pacing: the hold and the catch-up

    /// Play the room from the top with a TV pacing, until this phone holds at a pick.
    private func heldAtAPick() -> Room {
        let r = room()
        link.deliver(.snapshot(playback: playback(r, row: 0, .playing), screens: 1))
        var waited = 0.0
        while r.follower.state.holding == nil, waited < 120 {
            run(r, to: time.t + 0.5)
            waited += 0.5
        }
        return r
    }

    func test_aPickReached_holdsForTheTVsCue_thenPlaysOnWhenTheHoldLapses() {
        let r = heldAtAPick()
        guard let held = r.follower.state.holding else { return XCTFail("no hold") }
        XCTAssertEqual(r.rows.kinds[held], .pick)
        let standsAt = time.t + r.player.handle.holdLeft
        run(r, to: standsAt + 0.1)
        let stood = r.player.frame(at: time.t).playSecond
        run(r, to: time.t + 0.5)
        XCTAssertEqual(r.player.frame(at: time.t).playSecond, stood, accuracy: 1e-6, "held, waiting for the TV")
        XCTAssertEqual(r.player.handle.state, .playing)
        run(r, to: standsAt + RoomFollowTiming.ios.holdWait + 0.1)
        XCTAssertNil(r.follower.state.holding)
        XCTAssertTrue(r.follower.state.paceLost)
        let after = r.player.frame(at: time.t).playSecond
        run(r, to: time.t + 0.5)
        XCTAssertGreaterThan(r.player.frame(at: time.t).playSecond, after, "it plays on")
    }

    func test_theTVsCueAtTheHeldPick_playsOn() {
        let r = heldAtAPick()
        guard let held = r.follower.state.holding else { return XCTFail("no hold") }
        run(r, to: time.t + r.player.handle.holdLeft + 0.1)
        let stood = r.player.frame(at: time.t).playSecond
        link.deliver(notice(r, row: held, .playing, via: .cue))
        XCTAssertNil(r.follower.state.holding)
        run(r, to: time.t + 0.5)
        XCTAssertGreaterThan(r.player.frame(at: time.t).playSecond, stood)
    }

    func test_aCueAhead_catchesUpAfterTheFloor() {
        let r = heldAtAPick()
        guard let held = r.follower.state.holding else { return XCTFail("no hold") }
        let ahead = picks(r).first { $0 > held + 1 }!
        link.deliver(notice(r, row: ahead, .playing, via: .cue))
        run(r, to: time.t + 2)
        XCTAssertGreaterThanOrEqual(r.player.handle.row, r.rows.shown(ahead))
        XCTAssertEqual(r.player.handle.state, .playing)
    }

    // MARK: - Reduce Motion

    func test_reduceMotion_followsByPick_andNeverPlays() {
        let r = room(reduceMotion: true)
        let word = r.rows.kinds.indices.first { $0 > picks(r)[1] && r.rows.kinds[$0] == .word }!
        link.deliver(.snapshot(playback: playback(r, row: word, .playing), screens: 1))
        let landing = (0...word).reversed().first { r.rows.kinds[$0] != .word }!
        XCTAssertEqual(r.player.handle.row, r.rows.shown(landing), "the pick at or before the room's row")
        XCTAssertEqual(r.player.handle.state, .paused, "nothing advances by itself")
        r.player.step(to: r.rows.shown(picks(r)[2]), at: time.t, travel: false)
        XCTAssertEqual(touches(.press).last?.row, picks(r)[2], "and drives by stepping")
    }

    // MARK: - The rows

    func test_aWordTheFinishTookIn_isTheFinishsRowHere() {
        var exercised = false
        for key in ["four", "seven", "big", "sittings"] {
            setUp()
            let r = room(key)
            // A shared word row with no row shown: the finish took it in.
            let shownKeys = Set(EndgameRows.keys(r.player.rows))
            guard
                let folded = r.shared.indices.first(where: {
                    r.shared[$0].isWord && !shownKeys.contains(EndgameRows.key(r.shared[$0]))
                }),
                let finish = r.player.rows.lastIndex(where: \.isPick)
            else { continue }
            exercised = true
            link.deliver(.snapshot(playback: playback(r, row: folded, .paused), screens: 1))
            XCTAssertEqual(r.player.handle.row, finish, "\(key): the finish's row shows the word")
        }
        XCTAssertTrue(exercised, "no fixture folds a word into its finish")
    }

    func test_theEndRow_isTheSharedEndRow_bothWays_PROTOCOL9a() {
        var exercised = false
        for key in ["four", "seven", "big", "sittings"] {
            setUp()
            let r = room(key)
            guard r.shared.count != r.player.rows.count else { continue }
            exercised = true
            link.deliver(.snapshot(playback: playback(r, row: picks(r)[1], .paused), screens: 1))
            let lastPick = r.player.rows.lastIndex(where: \.isPick)!
            r.player.step(to: lastPick, at: time.t, travel: false)
            r.player.step(1, at: time.t, travel: false)
            XCTAssertEqual(r.player.handle.row, r.player.endRow, key)
            XCTAssertEqual(touches(.press).last?.row, r.shared.count - 1, "\(key): sent as the shared end")
            link.deliver(notice(r, row: r.shared.count - 1, .paused))
            link.deliver(notice(r, row: picks(r)[1], .paused))
            link.deliver(notice(r, row: r.shared.count - 1, .paused))
            XCTAssertEqual(r.player.handle.row, r.player.endRow, "\(key): the room's end is this end")
        }
        XCTAssertTrue(exercised, "no fixture folds a word into its finish")
    }

    func test_aReconnectSnapshot_resetsTheOrdering_PROTOCOL9a() {
        let (r, _) = following()
        rev = 20
        link.deliver(notice(r, row: picks(r)[2], .paused))
        rev = 1
        link.deliver(.snapshot(playback: playback(r, row: picks(r)[1], .paused), screens: 1))
        XCTAssertEqual(r.player.handle.row, r.rows.shown(picks(r)[1]), "a lower rev after a restart")
        link.deliver(notice(r, row: picks(r)[3], .paused))
        XCTAssertEqual(r.player.handle.row, r.rows.shown(picks(r)[3]), "and the next notice applies")
    }

    // MARK: - Show on TV (PROTOCOL.md §9a, "Showing a word")

    private func clue(_ index: Int = 0) -> EndgameClue { EndgameFixtures.room("seven").words[index].clue }

    private func wire(_ clue: EndgameClue) -> PlaybackWord {
        PlaybackWord(dir: clue.direction, num: clue.number)
    }

    private func label(_ clue: EndgameClue) -> String { EndgameSentences.clueName(clue) }

    func test_aWordsView_offersShowOnTV_whileATVIsInTheRoom_PROTOCOL9a() {
        let (r, _) = following()
        XCTAssertEqual(r.follower.wordControl(for: clue()), .show)
    }

    func test_showOnTV_isNotOffered_withNoTV_orOutOfDate_whereTheFoldWouldNotSend_PROTOCOL9a() {
        let r = room()
        link.deliver(.snapshot(playback: playback(r, row: picks(r)[1], .paused), screens: 0))
        XCTAssertNil(r.follower.wordControl(for: clue()), "no TV, nothing to show it on")
        link.deliver(.screens(1))
        XCTAssertEqual(r.follower.wordControl(for: clue()), .show)
        link.deliver(notice(r, row: 2, .paused, fp: "99-0a1b2c3d"))
        XCTAssertNil(r.follower.wordControl(for: clue()), "out of date: a send would re-anchor the room")
        r.follower.show(clue())
        XCTAssertEqual(link.sent, [], "and none is sent")
    }

    func test_showOnTV_sendsAPausedPressWithTheWord_restsHere_andSaysYoureShowingIt_PROTOCOL9a() {
        let (r, at) = following()
        r.follower.show(clue())
        XCTAssertEqual(
            link.sent,
            [.touch(MovePlaybackTouch(fp: r.rows.fp, row: at, state: .paused, via: .press, nonce: "x1", word: wire(clue())))])
        XCTAssertEqual(r.player.handle.state, .paused)
        XCTAssertEqual(r.follower.shown?.clue, clue())
        XCTAssertEqual(r.follower.shown?.mine, true)
        XCTAssertEqual(r.follower.shown?.line, Copy.endgame.remote.youreShowing(label: label(clue())))
        XCTAssertNil(r.follower.mover, "the sender's own line is the word, never a pause")
        XCTAssertEqual(r.follower.wordControl(for: clue()), .close, "while it is up, Close")
        XCTAssertEqual(r.follower.wordControl(for: clue(1)), .show, "another word can take its place")
    }

    func test_theSendersEcho_keepsTheWordUp_andStillNamesNobody_PROTOCOL9a() {
        let (r, at) = following()
        r.follower.show(clue())
        link.deliver(notice(r, row: at, .paused, by: r.me.userId, nonce: "x1", word: wire(clue())))
        XCTAssertEqual(r.follower.shown?.mine, true)
        XCTAssertNil(r.follower.mover)
        XCTAssertFalse(said.contains { $0.contains(Copy.endgame.remote.moved(verb: "paused", name: r.me.name)) })
    }

    func test_close_sendsAPausedPressWithoutTheWord_andTheLineGoes_PROTOCOL9a() {
        let (r, at) = following()
        r.follower.show(clue())
        link.deliver(notice(r, row: at, .paused, by: r.me.userId, nonce: "x1", word: wire(clue())))
        r.follower.closeShown()
        XCTAssertEqual(
            link.sent.last,
            .touch(MovePlaybackTouch(fp: r.rows.fp, row: at, state: .paused, via: .press, nonce: "x2")))
        XCTAssertNil(r.follower.shown)
        XCTAssertEqual(r.follower.wordControl(for: clue()), .show)
    }

    func test_whileTheWordIsUp_itsViewHoldsShowAgainAndClose_PROTOCOL9a() {
        let (r, _) = following()
        XCTAssertEqual(r.follower.wordControl(for: clue())?.keys, [.show])
        r.follower.show(clue())
        XCTAssertEqual(r.follower.wordControl(for: clue())?.keys, [.again, .close])
        XCTAssertEqual(r.follower.wordControl(for: clue(1))?.keys, [.show], "another word is only shown")
    }

    func test_showAgain_sendsTheWordAgain_andTheTVPlaysItsTriesAgain_PROTOCOL9a() {
        let (r, at) = following()
        r.follower.show(clue())
        link.deliver(notice(r, row: at, .paused, by: r.me.userId, nonce: "x1", word: wire(clue())))
        let take = r.follower.shown?.take
        r.follower.show(clue())
        XCTAssertEqual(
            link.sent.last,
            .touch(MovePlaybackTouch(fp: r.rows.fp, row: at, state: .paused, via: .press, nonce: "x2", word: wire(clue()))))
        XCTAssertEqual(r.follower.shown?.clue, clue())
        XCTAssertNotEqual(r.follower.shown?.take, take, "shown again is a new show")
    }

    // While a word is up on the TV its view keeps only the word's controls: its name, the pager,
    // Show again, Close and the transport; Story's rows, tape and replay fold away until it closes.

    func test_theWordUp_foldsItsView_forTheSender_untilItCloses_PROTOCOL9a() {
        let (r, at) = following()
        XCTAssertFalse(r.follower.folds(clue()), "nothing is up: the whole of Story")
        r.follower.show(clue())
        XCTAssertTrue(r.follower.folds(clue()), "shown from here: the word's controls alone")
        XCTAssertFalse(r.follower.folds(clue(1)), "another word's view stays whole")
        link.deliver(notice(r, row: at, .paused, by: r.me.userId, nonce: "x1", word: wire(clue())))
        XCTAssertTrue(r.follower.folds(clue()))
        r.follower.closeShown()
        XCTAssertFalse(r.follower.folds(clue()), "closed: Story comes back")
    }

    func test_anotherMembersWordUp_foldsTheViewTheirLineOpens_PROTOCOL9a() {
        let (r, at) = following()
        link.deliver(notice(r, row: at, .paused, word: wire(clue())))
        XCTAssertTrue(r.follower.folds(clue()), "the line opens the same controls")
        link.deliver(notice(r, row: at, .playing))
        XCTAssertFalse(r.follower.folds(clue()), "play takes the word down")
    }

    func test_noFold_withNoTV_orOutOfDate_PROTOCOL9a() {
        let r = room()
        link.deliver(.snapshot(playback: playback(r, row: picks(r)[1], .paused), screens: 0))
        XCTAssertFalse(r.follower.folds(clue()))
        link.deliver(.screens(1))
        link.deliver(notice(r, row: 2, .paused, fp: "99-0a1b2c3d", word: wire(clue())))
        XCTAssertFalse(r.follower.folds(clue()), "a phone that cannot send keeps its own Story")
    }

    // Folded, the pager sends the word it turns to up on the TV in the last one's place
    // (WORD-ON-TV.md); unfolded it only turns the page.

    func test_turningThePage_whileTheWordIsUp_sendsTheNewWordUp_PROTOCOL9a() {
        let (r, at) = following()
        r.follower.show(clue())
        link.deliver(notice(r, row: at, .paused, by: r.me.userId, nonce: "x1", word: wire(clue())))
        r.follower.turned(from: clue(), to: clue(1))
        XCTAssertEqual(
            link.sent.last,
            .touch(MovePlaybackTouch(fp: r.rows.fp, row: at, state: .paused, via: .press, nonce: "x2", word: wire(clue(1)))))
        XCTAssertEqual(r.follower.shown?.clue, clue(1))
        XCTAssertTrue(r.follower.folds(clue(1)), "the view folds onto the new word")
    }

    func test_turningThePage_ofAnotherMembersWord_sendsItUpAsThisMember_PROTOCOL9a() {
        let (r, at) = following()
        link.deliver(notice(r, row: at, .paused, word: wire(clue())))
        r.follower.turned(from: clue(), to: clue(1))
        XCTAssertEqual(r.follower.shown?.clue, clue(1))
        XCTAssertEqual(r.follower.shown?.by, r.me.userId)
    }

    func test_turningThePage_unfolded_sendsNothing_PROTOCOL9a() {
        let (r, at) = following()
        let before = link.sent.count
        r.follower.turned(from: clue(), to: clue(1))
        XCTAssertEqual(link.sent.count, before, "nothing is up: the pager only turns the page")
        link.deliver(notice(r, row: at, .paused, word: wire(clue(2))))
        r.follower.turned(from: clue(), to: clue(1))
        XCTAssertEqual(link.sent.count, before, "another word is up: this view was never folded")
        XCTAssertEqual(r.follower.shown?.clue, clue(2))
    }

    func test_anotherMembersWord_isSaidAsTheirs_notAsAPause_PROTOCOL9a() {
        let (r, at) = following()
        link.deliver(notice(r, row: at, .paused, word: wire(clue())))
        XCTAssertEqual(r.follower.shown?.clue, clue())
        XCTAssertEqual(r.follower.shown?.by, r.other.userId)
        XCTAssertEqual(r.follower.shown?.mine, false)
        XCTAssertEqual(
            r.follower.shown?.line, Copy.endgame.remote.showing(name: r.other.name, label: label(clue())))
        XCTAssertNil(r.follower.mover, "the word's line says it; no beat says they paused")
        XCTAssertEqual(said, [Copy.endgame.remote.showing(name: r.other.name, label: label(clue()))])
        XCTAssertEqual(r.follower.wordControl(for: clue()), .close, "anyone may close the word up")
    }

    func test_theTVMenusLine_namesTheWordUp_notThePause_PROTOCOL9a() {
        let (r, at) = following()
        let paused = r.follower.stateLine
        XCTAssertEqual(paused, Copy.endgame.remote.tvState(state: "paused", time: r.follower.roomTime ?? ""))
        link.deliver(notice(r, row: at, .paused, word: wire(clue())))
        XCTAssertEqual(
            r.follower.stateLine, Copy.endgame.remote.showing(name: r.other.name, label: label(clue())),
            "another member's word, by name")
        r.follower.show(clue(1))
        XCTAssertEqual(
            r.follower.stateLine, Copy.endgame.remote.youreShowing(label: label(clue(1))), "this person's own word")
        r.follower.closeShown()
        XCTAssertEqual(r.follower.stateLine, paused, "closed, the pause again")
        link.deliver(notice(r, row: at, .paused, word: wire(clue())))
        r.follower.setWatching(false)
        XCTAssertEqual(r.follower.stateLine, Copy.endgame.remote.alone, "off, the line says this phone is its own")
    }

    func test_pressingPlay_clearsTheWord_PROTOCOL9a() {
        let (r, at) = following()
        link.deliver(notice(r, row: at, .paused, word: wire(clue())))
        link.deliver(notice(r, row: at, .playing))
        XCTAssertNil(r.follower.shown)
    }

    func test_aMemberSteppedOut_isStillTold_andMayShowAWord_PROTOCOL9a() {
        let (r, at) = following()
        r.player.browse(to: 0, at: time.t, travel: false)
        link.deliver(notice(r, row: at, .paused, word: wire(clue())))
        XCTAssertEqual(r.follower.shown?.clue, clue())
        r.follower.show(clue(1))
        XCTAssertEqual(touches(.press).last?.word, wire(clue(1)))
        XCTAssertEqual(r.player.handle.row, 0, "out, its own player moves nowhere")
    }

    func test_aSnapshotWithAWordUp_tellsAMemberJoining_PROTOCOL9a() {
        let r = room()
        var p = playback(r, row: picks(r)[1], .paused)
        p = RoomPlayback(rev: p.rev, touchRev: p.touchRev, fp: p.fp, row: p.row, state: p.state, by: p.by, word: wire(clue()))
        link.deliver(.snapshot(playback: p, screens: 1))
        XCTAssertEqual(r.follower.shown?.clue, clue())
    }
}
