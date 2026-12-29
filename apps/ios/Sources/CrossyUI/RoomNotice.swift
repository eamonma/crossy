// The room's notice: one short line the room says after an action whose own surface has
// already closed. Ending the game confirms in the facts sheet, which closes; removing someone
// confirms from the roster menu, which closes; the share card is a share menu row, and the
// menu closes on the tap; Copy link closes its menu too. So when the request fails, or the
// link lands on the pasteboard, nothing the person was touching is left to say so. Show on a TV
// closes itself once its code is accepted, a moment before the TV shows the room. The room
// says it instead: the room's one transient caption (NoticeCapsule), just under the bar the action came from, for a few seconds, and
// VoiceOver reads it out in the same beat.
//
// The composition root posts (it owns the REST calls and the pasteboard, AD-2); this file
// owns the words, how long each stands, and the capsule. One line at a time: a newer notice
// replaces the standing one and keeps its own clock.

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
    /// the line, and pressing one asks that person about the clue.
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
    /// A crew is about to be invited, with Undo beside the line. `isSent`: the server is hearing, and it is too late.
    case crewInviting(String, isSent: Bool)
    /// What became of the room's puzzle and a crew.
    case crew(String)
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
        case .crewInviting(let line, _), .crew(let line): return line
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
}

@available(iOS 17.0, macOS 14.0, *)
@MainActor
@Observable
public final class RoomNoticeModel {
    /// The line standing now, or nil.
    public private(set) var current: RoomNotice?

    @ObservationIgnored private let wait: @MainActor (Double) async -> Void
    @ObservationIgnored private let announce: @MainActor (String) -> Void
    @ObservationIgnored private var clearTask: Task<Void, Never>?
    /// What Undo on the standing line does, and what is done once the line has gone without it.
    @ObservationIgnored private var undo: (() -> Void)?
    @ObservationIgnored private var gone: (() -> Void)?

    /// A line that stands for as long as whoever set it says, under any that pass. What covers it is there and
    /// gone, and it is there again after.
    public private(set) var kept: RoomNotice?
    @ObservationIgnored private var keeper: (undo: () -> Void, hold: (Bool) -> Void, away: () -> Void)?
    /// What the room is saying.
    var shown: RoomNotice? { current ?? kept }

    /// `wait` and `announce` are injected so tests pin the timing and the speech; the
    /// defaults sleep and post a VoiceOver announcement.
    public init(
        wait: (@MainActor (Double) async -> Void)? = nil,
        announce: @escaping @MainActor (String) -> Void = { text in
            AccessibilityNotification.Announcement(text).post()
        }
    ) {
        self.wait = wait ?? { try? await Task.sleep(for: .seconds($0)) }
        self.announce = announce
    }

    /// Say `notice` now, replacing any standing line, and take it down when its time is up. `gone` is called
    /// once, as the line goes by any way but Undo.
    public func post(_ notice: RoomNotice, undo: (() -> Void)? = nil, gone: (() -> Void)? = nil) {
        let before = self.gone
        (self.undo, self.gone) = (undo, gone)
        current = notice
        before?()
        keeper?.hold(true)
        announce(notice.text)
        time(notice)
    }

    /// A finger or the focus is on the line, or has gone from it. Its time starts again then.
    func hold(_ isHeld: Bool) {
        guard let current else { return }
        if isHeld { clearTask?.cancel() } else { time(current) }
    }

    /// Pressed: the line has done what it was for.
    func dismiss() {
        clearTask?.cancel()
        takeDown()
    }

    /// Undo was pressed on the line.
    func pressUndo() {
        let bringBack = undo
        gone = nil
        dismiss()
        bringBack?()
    }

    private func takeDown() {
        let before = gone
        (undo, gone) = (nil, nil)
        current = nil
        before?()
        if current == nil { keeper?.hold(false) }
    }

    // MARK: A line that is kept

    /// Stand `notice` until `unkeep`, in the place of a line that is passing. Its time is the caller's: `onHeld`
    /// says when to stop it, for a finger or the focus on the line and for another line over it.
    func keep(
        _ notice: RoomNotice, onUndo: @escaping () -> Void, onHeld: @escaping (Bool) -> Void,
        onAway: @escaping () -> Void
    ) {
        dismiss()
        kept = notice
        keeper = (onUndo, onHeld, onAway)
        announce(notice.text)
    }

    /// The same line, as it stands now.
    func keepSaying(_ notice: RoomNotice) { if kept != nil { kept = notice } }

    func unkeep() {
        keeper = nil
        if kept != nil { kept = nil }
    }

    func holdKept(_ isHeld: Bool) { if current == nil { keeper?.hold(isHeld) } }
    func undoKept() { keeper?.undo() }
    func putKeptAway() { keeper?.away() }

    private func time(_ notice: RoomNotice) {
        clearTask?.cancel()
        let wait = wait
        clearTask = Task { @MainActor [weak self] in
            await wait(notice.seconds)
            guard !Task.isCancelled else { return }
            self?.takeDown()
        }
    }

    /// Wait out the standing line's clock (tests).
    func settle() async {
        await clearTask?.value
    }
}

/// The capsule under the room's bar. Inert to touch (the capsule passes every tap through), and
/// it fades in and out on the chrome spring; Reduce Motion keeps only the fade.
@available(iOS 17.0, macOS 14.0, *)
struct RoomNoticeLayer: ViewModifier {
    let model: RoomNoticeModel
    let ground: GridGround
    var onAsk: (RosterMember, ClueName) -> Void = { _, _ in }

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .overlay(alignment: .top) {
                if let notice = model.shown {
                    line(notice)
                        .padding(.horizontal, 24)
                        .padding(.top, 8)
                        .transition(
                            reduceMotion
                                ? .opacity : .opacity.combined(with: .offset(y: -6)))
                }
            }
            .animation(reduceMotion ? nil : .crossyChrome, value: model.shown)
    }

    @ViewBuilder private func line(_ notice: RoomNotice) -> some View {
        if case .roomCalled(_, let clue, let away) = notice {
            CalledLine(text: notice.text, clue: clue, away: away, ground: ground, onHeld: model.hold) {
                model.dismiss()
                onAsk($0, clue)
            }
        } else if case .askDismissed = notice {
            UndoLine(
                text: notice.text, ground: ground, onHeld: model.hold, onUndo: model.pressUndo,
                onAway: model.dismiss)
        } else if case .crewInviting(_, let isSent) = notice {
            UndoLine(
                text: notice.text, ground: ground, isLate: isSent, onHeld: model.holdKept, onUndo: model.undoKept,
                onAway: model.putKeptAway)
        } else {
            NoticeCapsule(text: notice.text, ground: ground)
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension View {
    /// Stand the room's notice under the bar (RoomNoticeLayer). The view it modifies is the
    /// room's safe-area frame, so the capsule's top edge sits just below the bar. `onAsk` is a press on a
    /// face beside the line that says the room was called.
    public func roomNotice(
        _ model: RoomNoticeModel, ground: GridGround,
        onAsk: @escaping (RosterMember, ClueName) -> Void = { _, _ in }
    ) -> some View {
        modifier(RoomNoticeLayer(model: model, ground: ground, onAsk: onAsk))
    }
}
