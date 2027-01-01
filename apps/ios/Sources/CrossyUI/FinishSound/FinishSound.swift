// When a room's finish is heard on this device (design/post-game/ENDGAME.md section 5.11): once, by somebody who
// saw the last letter land with the app in front of them. Never with a TV in the room, which plays the piece for
// everybody, and never over an ending that had a sound of its own. The twin of apps/web/src/finishSound.

import CrossyFinishSound
import CrossyParty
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
    func endingSounds() { endingHeard = true }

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
        case .snapshot(_, let screens), .screens(let screens): self.screens = screens
        case .playback: break
        }
    }

    /// The finish starts to draw. `heardLive` is false for one that a reconnect found. `finishedAt` is the server's:
    /// a phone that slept is told of a finish as it wakes, and one from before then was not seen.
    func begin(_ puzzle: GridPuzzle, heardLive: Bool, finishedAt: Date?) {
        guard !isSpent else { return }
        isSpent = true
        let wasSeen = isHere && heardLive && (finishedAt ?? .distantFuture) >= (cameBack ?? .distantPast)
        guard isOn, wasSeen, screens == 0, !endingHeard else {
            let why =
                !isOn
                ? "the switch is off."
                : !wasSeen ? "nobody here saw it finish." : screens > 0 ? "a TV plays it." : "the ending was heard."
            FinishSpeaker.say("Silent: " + why)
            return quiet()
        }
        player?.play(
            FinishGrid(cols: puzzle.cols, rows: puzzle.rows, blocks: puzzle.blocks), loud: 1,
            within: FinishSpeaker.late)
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
            .onAppear { isShown = true }
            .onDisappear {
                isShown = false
                sound.goes()
            }
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension View {
    /// `openSquares` is how many have no letter yet.
    func finishSound(_ sound: FinishSound, isSolving: Bool, openSquares: Int) -> some View {
        modifier(FinishSoundInRoom(sound: sound, isSolving: isSolving, isNear: openSquares <= 2))
    }
}
