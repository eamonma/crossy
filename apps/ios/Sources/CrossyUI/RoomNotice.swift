// What the room says of itself: one short line after an action whose own surface has already closed. Ending the
// game confirms in the facts sheet, which closes; removing someone confirms from the roster menu, which closes; the
// share card is a share menu row, and the menu closes on the tap; Copy link closes its menu too. So when the request
// fails, or the link lands on the pasteboard, nothing the person was touching is left to say so. Show on a TV closes
// itself once its code is accepted, a moment before the TV shows the room. The clue bar says it instead, which is
// the room's heading (InPlace/ClueBarSays.swift), for a few seconds, and VoiceOver reads it out in the same beat.
// A finished room and one that could not open have no clue bar, and say it on paper under the room's own bar.
//
// The composition root posts (it owns the REST calls and the pasteboard, AD-2); this file owns the words, how long
// each stands, and where. A newer line takes the place of the one standing and keeps its own time.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// What the room has to say. Each failure reads its catalog sentence (EXPERIENCE.md: errors say
/// what went wrong and what to do); the copy confirmation reads the catalog's Copied.
public enum RoomNotice: Equatable, Sendable {
    case endGameFailed
    case removeFailed
    case shareCardFailed
    /// Join in never reached the server, or was refused: the person still watches.
    case joinInFailed(ArrivalFailure)
    case linkCopied
    /// A TV took the room's code: Show on a TV has closed, and the TV is a moment from showing it.
    case tvConnected
    /// The room was called to a clue (design/solve/FLARE.md F5): the caller's own quiet line.
    /// `label` is the clue's spoken name, "12 Across".
    case flareSent(label: String)
    /// The same, where somebody of the room is away (design/solve/ASKING.md A8): their faces stand beside
    /// the words, and pressing one asks that person about the clue.
    case roomCalled(label: String, clue: ClueName, away: [RosterMember])
    /// Somebody was asked (A9). The same words whatever becomes of the question.
    case asked(name: String, label: String)
    /// Nobody was asked, and why (A10).
    case notAsked(String)
    /// A pressed notification's clue is filled in already (A19).
    case clueFilledIn(label: String)
    case roomMuted
    /// Which crew the puzzle before this one is in, or that it was not added.
    case lastPuzzle(String)
    /// The reader is done with a clue they were asked about (A26), with Undo beside the line.
    case askDismissed(label: String)
    /// What became of the room's puzzle and a crew.
    case crew(String, isFailure: Bool = false)
    /// A plain tap on the call key sends nothing; this teaches the hold (F3).
    case flareHoldHint

    public var text: String {
        switch self {
        case .endGameFailed: return Copy.room.endGame.failed
        case .removeFailed: return Copy.room.roster.remove.failed
        case .shareCardFailed: return Copy.share.card.failed
        case .joinInFailed(let failure):
            return failure.code == nil ? Copy.common.errors.network : Copy.common.errors.unknown
        case .linkCopied: return Copy.room.share.copied
        case .tvConnected: return Copy.remote.tv.connected
        case .flareSent(let label): return Copy.room.flare.sent(label: label)
        case .flareHoldHint: return Copy.room.flare.holdHint
        case .roomCalled(let label, _, _): return Copy.room.flare.sent(label: label)
        case .asked(let name, let label): return Copy.asking.sent(name: name, label: label)
        case .notAsked(let why): return why
        case .clueFilledIn(let label): return Copy.asking.arrived.filledIn(label: label)
        case .roomMuted: return Copy.asking.mute.muted
        case .lastPuzzle(let line): return line
        case .askDismissed(let label): return Copy.asking.dismiss.done(label: label)
        case .crew(let line, _): return line
        }
    }

    /// How long the line stands: a sentence long enough to be read, the copy confirmation a
    /// blink, the call's own lines a moment.
    public var seconds: Double {
        switch self {
        case .linkCopied: return 1.6
        case .flareSent, .asked, .roomMuted: return FlareCall.sentLineSeconds
        case .roomCalled: return 6
        case .askDismissed: return AskDismissal.undoSeconds
        case .flareHoldHint: return FlareCall.hintSeconds
        default: return 4
        }
    }

    var isFailure: Bool {
        switch self {
        case .endGameFailed, .removeFailed, .shareCardFailed, .joinInFailed: return true
        case .crew(_, let isFailure): return isFailure
        default: return false
        }
    }

    /// Whoever dismissed a clue pressed the × to read it (design/solve/ASKING.md A26).
    var standsAside: Bool {
        if case .askDismissed = self { return true }
        return false
    }

    /// Join in is still there to say why it did nothing. The rest have nothing left that was pressed.
    func place(in gameId: String) -> Place {
        if case .joinInFailed = self { return .joinIn(gameId) }
        return .room(gameId)
    }

    fileprivate var away: PlaceMessage.Away? {
        if case .roomCalled(_, let clue, let away) = self { return .init(clue: clue, people: away) }
        return nil
    }
}

/// One room's own place among what the app says. What it said is there when the person comes back within its time,
/// and Undo still works then.
@MainActor
@Observable
public final class RoomNoticeModel {
    public let places: Places
    let gameId: String
    /// The clue bar is on the screen, and says it.
    var hasBar = false

    public init(places: Places = Places(), gameId: String = "") {
        (self.places, self.gameId) = (places, gameId)
    }

    /// `gone` is called once, as the line goes by any way but Undo.
    public func post(_ notice: RoomNotice, undo: (() -> Void)? = nil, gone: (() -> Void)? = nil) {
        places.post(
            notice.text, at: notice.place(in: gameId), isFailure: notice.isFailure, standsAside: notice.standsAside,
            time: .seconds(notice.seconds), away: notice.away, undo: undo, gone: gone)
    }

    /// What stands is over.
    func dismiss() { places.finish(.room(gameId)) }

    func pressUndo() { places.pressUndo(.room(gameId)) }

    // MARK: A crew about to be invited

    /// Said until `unkeep`, for as long as inviting it can be undone and the server is hearing. It has a place of its
    /// own: another message has the bar before it, and it is there again after. Its time is the caller's, and
    /// `onHeld` says when to stop that: for a finger or the focus on it, and for a message over it.
    func keep(
        _ text: String, onUndo: @escaping () -> Void, onHeld: @escaping (Bool) -> Void, onAway: @escaping () -> Void
    ) {
        dismiss()
        places.post(text, at: .inviting(gameId), time: .owners(onHeld), undo: onUndo, gone: onAway)
    }

    /// The server is hearing, and it is too late for Undo.
    func keepTooLate() { places.isTooLate(.inviting(gameId)) }

    func unkeep() { places.withdraw(.inviting(gameId)) }
}

private struct RoomNoticeLayer: ViewModifier {
    let model: RoomNoticeModel

    func body(content: Content) -> some View {
        content.overlay {
            HeadingWords(
                said: model.hasBar ? nil : model.places.heading(inRoom: model.gameId), places: model.places, title: nil)
        }
    }
}

extension View {
    /// Where a room with no clue bar on the screen says what it has to: at the top of the room's safe area, just
    /// under its bar.
    public func roomNotice(_ model: RoomNoticeModel) -> some View { modifier(RoomNoticeLayer(model: model)) }
}
