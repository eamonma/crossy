// The deck's claim on the system keyboard (apps/ios/DESIGN.md §4, the deck as the
// keyboard; owner ask 2026-12-13). iOS rests a Picture in Picture or FaceTime window above
// whatever it believes is the keyboard. It believed the deck was content, so the window sat
// on the keys. The fix gives the system a keyboard FRAME and keeps the deck's pixels where
// they are: the room's one first responder (HardwareKeyboardHost) vends an empty,
// touch-transparent input view, the system publishes its frame as the keyboard's, and the
// deck keeps drawing in the room exactly as before. The frame is not the deck's outline:
// it is cut so the floating window rests where the owner ruled, covering exactly the clue
// slot (SolveLayout.pictureInPictureRestLine), given how far above a keyboard iOS rests it
// (SystemPictureInPicture).
// Every motion the deck has (the rise on the settle beat, the pop and the edge swipe, the
// clue list rolling over it, the turn into a vote's two keys, the endgame handover) is still one SwiftUI
// hierarchy's, because nothing was moved into the keyboard's window.
//
// This file is the pure half: what the room wants of the system (`resolve`) and what the
// host does about it given what it holds (`step`). The UIKit half is HardwareKeyboardHost;
// the frame is SolveLayout.keyboardClaim.

import CoreGraphics

/// The room facts the claim reads.
public struct DeckClaimRoom: Equatable, Sendable {
    /// The withheld birth: the board and the deck are not drawn yet.
    public var opening: Bool
    public var status: RoomStatus
    public var spectating: Bool
    /// A wide window may have put its letters away (Keys/LetterKeys.swift).
    public var hasLetters: Bool
    /// A system sheet of the room's own stands (the facts sheet).
    public var sheetPresented: Bool
    /// VoiceOver is running. It finds what is under a finger by asking each window in
    /// turn, the keyboard's window first, and the keys must be what it finds.
    public var voiceOverRunning: Bool

    public init(
        opening: Bool, status: RoomStatus, spectating: Bool, hasLetters: Bool = true, sheetPresented: Bool,
        voiceOverRunning: Bool = false
    ) {
        self.opening = opening
        self.status = status
        self.spectating = spectating
        self.hasLetters = hasLetters
        self.sheetPresented = sheetPresented
        self.voiceOverRunning = voiceOverRunning
    }

    /// The letter rows are drawn: a settled, ongoing room with a seat. Covered by the
    /// clue list, or turned into a vote's two keys, is still standing.
    public var deckStands: Bool {
        !opening && status == .ongoing && !spectating && hasLetters
    }

    /// A hardware keyboard reaches the board: seated, the board up, nothing modal on top
    /// (design/solve/ACCESSIBILITY.md A8).
    public var takesKeys: Bool {
        !opening && !spectating && !sheetPresented
    }
}

/// What the room asks of the system's input machinery.
public enum DeckClaim: Equatable, Sendable {
    /// Nothing: the room holds no first responder.
    case none
    /// First responder for a hardware keyboard, with no keyboard frame.
    case keys
    /// First responder, with a frame of this height published as the keyboard's.
    case keyboard(height: CGFloat)

    /// The published keyboard height, when there is one.
    public var height: CGFloat? {
        if case .keyboard(let height) = self { return height }
        return nil
    }

    /// The same claim with no keyboard frame: the keys alone. What the host falls back to
    /// if the keyboard's window will not let touches through to the deck.
    public var withoutFrame: DeckClaim {
        if case .keyboard = self { return .keys }
        return self
    }

    /// What a room wants. A system sheet takes everything, since a keyboard left up under
    /// a sheet lifts it; otherwise the frame follows the deck and the keys follow their
    /// own gate. A check vote's two keys stand in the same frame, so a floating window does not
    /// jump, and a hardware keyboard goes on typing. Under VoiceOver the room
    /// publishes no frame at all: it is the room it was before the claim, so nothing
    /// stands between a finger exploring the screen and the keys.
    public static func resolve(_ room: DeckClaimRoom, height: CGFloat) -> DeckClaim {
        if room.sheetPresented { return .none }
        if room.deckStands, !room.voiceOverRunning { return .keyboard(height: height) }
        return room.takesKeys ? .keys : .none
    }
}

/// What the host holds when it decides.
public struct DeckClaimHost: Equatable, Sendable {
    /// Between appearing and starting to disappear. False from the first frame of a pop,
    /// programmatic or the edge swipe; true again if the swipe is cancelled.
    public var onScreen: Bool
    /// The room's window is key and nothing is presented over the room.
    public var canClaim: Bool
    public var isFirstResponder: Bool
    /// The height of the input view the system was last handed; nil for none.
    public var publishedHeight: CGFloat?

    public init(
        onScreen: Bool, canClaim: Bool, isFirstResponder: Bool, publishedHeight: CGFloat?
    ) {
        self.onScreen = onScreen
        self.canClaim = canClaim
        self.isFirstResponder = isFirstResponder
        self.publishedHeight = publishedHeight
    }
}

/// The host's one move.
public enum DeckClaimStep: Equatable, Sendable {
    case hold
    /// Become first responder, vending the wanted input view.
    case claim
    /// Resign first responder.
    case release
    /// Stay first responder and reload the input views (the frame arrived, left or
    /// changed height).
    case reload
}

extension DeckClaim {
    /// Idempotent, so the host may run it on every signal it gets (a room update, an
    /// appearance callback, the window turning key, a slow heartbeat) and the result is
    /// the same: one claim, never a fight. A standing claim is only ever released by the
    /// room wanting nothing or leaving the screen; when the system itself resigns it (a
    /// presentation), the next step after the way is clear claims again.
    public static func step(wanted: DeckClaim, host: DeckClaimHost) -> DeckClaimStep {
        let effective: DeckClaim = host.onScreen ? wanted : .none
        if effective == .none { return host.isFirstResponder ? .release : .hold }
        if !host.isFirstResponder { return host.canClaim ? .claim : .hold }
        return host.publishedHeight == effective.height ? .hold : .reload
    }
}

/// The fail-safe: a deck that ignores taps is far worse than a floating window on the
/// keys. The claim only works if the keyboard's window draws nothing over the deck
/// and passes every touch through to it, which the host arranges on the system's own views
/// and then checks with the window's own hit-test. This is what it does with the answers:
/// two closed readings in a row and the frame is refused for the rest of the room's life.
/// From then on the room wants the keys alone, which is exactly the room before the claim
/// existed: no input view, the deck taking its own touches, a floating window free to sit
/// on it. One closed reading alone is forgiven, since a view can cross the keyboard's
/// window mid-transition.
public struct DeckClaimGuard: Equatable, Sendable {
    /// Closed readings in a row that refuse the frame.
    public static let closedReadingsToRefuse = 2

    public private(set) var refused = false
    private var closedRun = 0

    public init() {}

    /// One reading of the standing claim. Returns true on the reading that refuses.
    public mutating func observe(standsClear: Bool) -> Bool {
        guard !refused else { return false }
        guard !standsClear else {
            closedRun = 0
            return false
        }
        closedRun += 1
        guard closedRun >= Self.closedReadingsToRefuse else { return false }
        refused = true
        return true
    }

    /// What the host may ask for: the room's claim, or the same without its frame once
    /// the frame is refused.
    public func grant(_ wanted: DeckClaim) -> DeckClaim {
        refused ? wanted.withoutFrame : wanted
    }
}

/// Evidence only, never set in production: makes every reading of the standing claim come
/// back closed, as a keyboard window that will not stand clear would, so the fail-safe's
/// whole path (the refusal, the input view leaving, the deck typing as it does without a
/// claim) can be walked on a simulator. The app target sets it from `-deckClaimRefused`.
@MainActor
public enum DeckClaimEvidence {
    public static var readsClosed = false
}
