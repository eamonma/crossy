// When a room's finish is heard on this device (design/post-game/ENDGAME.md section 5.11): once, by somebody who
// saw the last letter land with the app in front of them. Never with a TV in the room, which plays the piece for
// everybody, and never over an ending that had a sound of its own. The twin of apps/web/src/finishSound.
//
// A show has sounds of its own (Ending/Show), and they are heard by the same rules, through the same speaker and off the
// same switch. One that is heard takes the finish's place, and comes home on the chord that its piece lands on. It is
// heard again where somebody asks to see it again.

import CrossyFinishSound
import CrossyParty
import CrossyProtocol
import CrossyStage
import Foundation
import SwiftUI

/// Whether this device makes a sound when a puzzle is finished. Kept here and never in the account.
public enum FinishSoundPreference {
    public static let key = "finishSound.on"
    public static let defaultValue = true
}

/// What sounds. FinishSpeaker on a device.
protocol FinishPlaying: AnyObject {
    /// Somebody is solving: the files are read, the same ones for every puzzle.
    func ready()
    /// The board is nearly full: whatever takes time to start is started, and says nothing yet.
    func wake()
    /// It is not any more.
    func rest()
    /// Play what this puzzle sounds like, from now, or not at all if that cannot be done within `within` seconds.
    func play(_ puzzle: FinishGrid, loud: Float, within: Double)
    /// Gone in a breath, and everything let go.
    func stop()

    /// A show is about to begin: its sounds are made, and whatever takes time to start is started.
    func make(_ show: StageShow)
    /// Play them by the show's own clock. `startedAt` was its first moment, on the reference clock. `began` once they are
    /// on their way to be heard.
    func play(_ show: StageShow, from startedAt: TimeInterval, began: @escaping @MainActor @Sendable () -> Void)
    /// The show is over. One that came home rings out, and any other is gone in a breath.
    func end(rings: Bool)
}

@MainActor
final class FinishSound {
    private(set) var isOn = false
    private var isSolving = false
    private var isHere = false
    private var hasBeenAway = false
    private var cameBack: Date?
    private var screens = 0
    private var endingHeard = false
    private struct Showing {
        let startedAt: TimeInterval
        /// When the first of it is heard, and when it comes home, in seconds from then.
        let first: Double
        let home: Double
        let again: Bool
    }
    /// The show that is on.
    private var showing: Showing?
    private var isShowHeard = false
    /// The finish has been, heard or not.
    private var isSpent = false
    private var isReady = false
    private var isNear = false
    private var isAwake = false
    private let player: (any FinishPlaying)?

    init(player: (any FinishPlaying)?) { self.player = player }

    /// A room's own.
    convenience init() { self.init(player: Self.speaker()) }

    /// What a room is played by. The package's tests are silent, or put their own here.
    static var speaker: () -> (any FinishPlaying)? = {
        #if os(iOS)
            FinishSpeaker()
        #else
            nil
        #endif
    }

    /// The one place where an ending says that it has a sound of its own, as that sound begins, and only where it is
    /// really heard. The finish's piece then gives way to it. One that is only pictures never calls this.
    private func endingSounds() { endingHeard = true }

    /// A show is about to play here, the first time or again.
    func showComes(_ show: StageShow) {
        if isOn, isHere, screens == 0 { player?.make(show) }
    }
    /// It begins. The finish that it stands before was the server's at `finishedAt`.
    func showBegins(_ show: StageShow, at startedAt: TimeInterval, again: Bool, finishedAt: Date?) {
        guard isOn, screens == 0, isHere, again || wasSeen(finishedAt) else { return }
        let heard = show.sounds
        showing = Showing(
            startedAt: startedAt, first: (heard.first?.at ?? 0) / 1000, home: (heard.last?.at ?? 0) / 1000, again: again)
        isShowHeard = false
        player?.play(show, from: startedAt) { [weak self] in self?.isShowHeard = true }
    }
    /// It is over, or was skipped. One that ends before its first sound was not heard, and the finish has its piece.
    func showEnds(at now: Date = Date()) {
        guard let showing else { return }
        self.showing = nil
        let since = now.timeIntervalSinceReferenceDate - showing.startedAt
        if isShowHeard, !showing.again, since >= showing.first { endingSounds() }
        player?.end(rings: isShowHeard && since >= showing.home)
    }

    /// `isNear`: hardly a square is open. Everybody in the room sees as much (INV-6).
    func stands(isOn: Bool, isSolving: Bool, isNear: Bool = false) {
        if self.isOn, !isOn { quiet() }
        self.isOn = isOn
        self.isSolving = isSolving
        self.isNear = isNear
        makeReady()
    }

    /// The room is in front of somebody.
    func comes(at now: Date = Date()) {
        guard !isHere else { return }
        isHere = true
        if hasBeenAway { cameBack = now }
        makeReady()
    }
    /// The app has gone from the screen, or the room has.
    func goes() {
        guard isHere else { return }
        isHere = false
        hasBeenAway = true
        quiet()
    }

    func hear(_ frame: PartyFrame) {
        switch frame {
        case .snapshot(_, let screens), .screens(let screens):
            self.screens = screens
            if screens > 0 { showEnds() }
        case .playback: break
        }
    }

    /// The finish starts to draw. `heardLive` is false for one that a reconnect found. `finishedAt` is the server's:
    /// a phone that slept is told of a finish as it wakes, and one from before then was not seen.
    func begin(_ puzzle: GridPuzzle, heardLive: Bool, finishedAt: Date?) {
        guard !isSpent else { return }
        isSpent = true
        showEnds()
        let wasSeen = isHere && heardLive && wasSeen(finishedAt)
        if isOn, wasSeen, screens == 0, endingHeard {
            FinishSpeaker.say("The ending was heard in its place. \(FinishSpeaker.said.withLock { $0 })")
            // Its chord may still ring.
            if isAwake { player?.rest() }
            (isReady, isAwake) = (false, false)
            return
        }
        guard isOn, wasSeen, screens == 0 else {
            let why =
                !isOn
                ? "the switch is off."
                : !wasSeen ? "nobody here saw it finish." : "a TV plays it."
            FinishSpeaker.say("Silent: " + why)
            return quiet()
        }
        player?.play(
            FinishGrid(cols: puzzle.cols, rows: puzzle.rows, blocks: puzzle.blocks), loud: 1,
            within: FinishSpeaker.late)
    }

    /// The finish happened with the room in front of somebody, or after it was again.
    private func wasSeen(_ finishedAt: Date?) -> Bool {
        (finishedAt ?? .distantFuture) >= (cameBack ?? .distantPast)
    }
    private func makeReady() {
        if isOn, isSolving, isHere, !isSpent, !isReady {
            isReady = true
            player?.ready()
        }
        guard isReady, !isSpent, isNear != isAwake else { return }
        isAwake = isNear
        if isNear { player?.wake() } else { player?.rest() }
    }
    private func quiet() {
        showEnds()
        (isReady, isAwake) = (false, false)
        player?.stop()
    }
}

/// What a room's finish sound has to know of the room, beside the finish itself.
@available(iOS 17.0, macOS 14.0, *)
private struct FinishSoundInRoom: ViewModifier {
    let sound: FinishSound
    let isSolving: Bool
    let isNear: Bool
    let finishedAt: Date?
    @Environment(\.roomEnding) private var ending
    @Environment(\.accessibilityReduceMotion) private var lessMotion
    @AppStorage(FinishSoundPreference.key) private var isOn = FinishSoundPreference.defaultValue
    @Environment(\.scenePhase) private var phase
    @Environment(\.roomParty) private var party
    @State private var isShown = false

    private struct Standing: Equatable {
        let isOn: Bool
        let isSolving: Bool
        let isNear: Bool
    }

    func body(content: Content) -> some View {
        content
            .onChange(of: Standing(isOn: isOn, isSolving: isSolving, isNear: isNear), initial: true) { _, now in
                sound.stands(isOn: now.isOn, isSolving: now.isSolving, isNear: now.isNear)
            }
            .onChange(of: isShown && phase != .background, initial: true) { _, isHere in
                if isHere { sound.comes() } else { sound.goes() }
            }
            .onChange(of: party.map { ObjectIdentifier($0.link) }, initial: true) { _, _ in
                // The link is the room's, and goes with it.
                _ = party?.link.listen { [weak sound] in sound?.hear($0) }
            }
            .onChange(of: ending?.turn) { _, _ in
                // With less motion nothing of a show is heard.
                if let show = ending?.show, !lessMotion { sound.showComes(show) }
            }
            .onChange(of: ending?.play) { _, play in
                sound.showEnds()
                guard let play, !play.isStill, let show = ending?.show else { return }
                sound.showBegins(show, at: play.startedAt, again: play.again, finishedAt: finishedAt)
            }
            .onAppear { isShown = true }
            .onDisappear {
                isShown = false
                sound.goes()
            }
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension View {
    /// `openSquares` is how many have no letter yet, and `finishedAt` the server's.
    func finishSound(_ sound: FinishSound, isSolving: Bool, openSquares: Int, finishedAt: Date?) -> some View {
        modifier(
            FinishSoundInRoom(sound: sound, isSolving: isSolving, isNear: openSquares <= 2, finishedAt: finishedAt))
    }
}
