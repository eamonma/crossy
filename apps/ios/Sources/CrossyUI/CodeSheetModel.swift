// The camera sheet's model: the one sheet Join a room and Show on a TV share (CodeSheet). A code
// goes in one of two ways, read by the camera or written into the squares, and both take one
// path: the squares fill, the last square sends. There is no button.
//
//   entering   the squares take keys; the camera looks
//   sending    the code is on its way; nothing edits it and nothing sends a second
//   refused    the code stands with one sentence under it. The next key starts over, delete
//              edits what stands, return sends it again. A final refusal (DENIED) is never
//              asked again, typed or scanned.
//   done       the code was accepted. The sheet shows it for a beat and closes itself.
//
// One try per scanned code: a QR held in front of the lens never becomes a retry loop. A code
// that arrives already refused (a tapped invite link that failed) opens standing with its
// sentence and never asks for the camera.
//
// AD-2: the camera is the app target's, handed in as CodeCamera; what is sent and where the
// sheet goes after are the composition's closures. This file holds the decisions.

import CrossyProtocol
import Observation
import SwiftUI

// MARK: - What a code is

/// The shape of a code and how it is read: an invite code or a TV's.
public struct CodeRule: Sendable {
    /// How many squares.
    public let length: Int
    /// The squares in groups, as the code is shown and said aloud.
    public let groups: [Int]
    /// What the squares keep of typing or a paste: only what a code can hold, at most `length`.
    let keep: @Sendable (String) -> String
    /// The code a scanned payload carries, or nil when it names none.
    let read: @Sendable (String) -> String?

    /// A room's invite code: eight characters, two fours (InviteCodeEntry, InviteScan).
    public static let invite = CodeRule(
        length: InviteCodeEntry.length, groups: [4, 4],
        keep: { raw in
            // A pasted invite link is its code; anything else is filtered square by square.
            isLink(raw) ? InviteScan.code(fromPayload: raw) ?? "" : InviteCodeEntry.sanitize(raw)
        },
        read: { InviteScan.code(fromPayload: $0) })

    /// A TV's code: six characters, two threes (PROTOCOL.md §12b "Reading a code", ScreenCode).
    public static let screen = CodeRule(
        length: ScreenCodeRule.length, groups: [3, 3],
        keep: { raw in
            if let whole = ScreenCode.read(raw) { return whole }
            if isLink(raw) { return "" }
            var kept = String.UnicodeScalarView()
            let alphabet = Set(ScreenCodeRule.alphabet.unicodeScalars)
            for scalar in raw.unicodeScalars {
                // ASCII a-z to A-Z by arithmetic, never a locale's casing (INV-1).
                let upper =
                    (0x61...0x7A).contains(scalar.value)
                    ? Unicode.Scalar(scalar.value - 0x20)! : scalar
                guard alphabet.contains(upper) else { continue }
                kept.append(upper)
                if kept.count == ScreenCodeRule.length { break }
            }
            return String(kept)
        },
        read: { ScreenCode.read($0) })

    /// `http://` or `https://`, ASCII, either case: a link's letters are not a code's.
    private static func isLink(_ raw: String) -> Bool {
        let head = raw.unicodeScalars.prefix(8).map { scalar -> Unicode.Scalar in
            (0x41...0x5A).contains(scalar.value) ? Unicode.Scalar(scalar.value + 0x20)! : scalar
        }
        let text = String(String.UnicodeScalarView(head))
        return text.hasPrefix("http://") || text.hasPrefix("https://")
    }
}

/// How a sent code was answered.
public enum CodeAnswer: Equatable, Sendable {
    case accepted
    /// Refused, in the sheet's own sentence. `final` when asking again cannot change it.
    case refused(sentence: String, final: Bool)
}

// MARK: - The camera

/// The camera, from the app target (AD-2: AVFoundation stays there). `authority` asks for the
/// camera and says whether scanning can happen; `view` builds the live scanner around the
/// sheet's intake; `openSettings` opens the phone's Settings at this app, where the camera can be
/// turned back on.
public struct CodeCamera {
    public let authority: @MainActor () async -> Bool
    public let view: @MainActor (@escaping (String) -> Void) -> AnyView
    public let openSettings: (@MainActor () -> Void)?

    public init(
        authority: @escaping @MainActor () async -> Bool,
        view: @escaping @MainActor (@escaping (String) -> Void) -> AnyView,
        openSettings: (@MainActor () -> Void)? = nil
    ) {
        self.authority = authority
        self.view = view
        self.openSettings = openSettings
    }
}

/// How the camera stands for this sheet.
public enum CodeCameraStanding: Equatable, Sendable {
    /// No camera here (the macOS host, previews, a code that arrived already refused): the
    /// squares alone.
    case none
    /// iOS is being asked: the window holds its place.
    case probing
    /// The scanner is live in the window.
    case live
    /// Refused or absent: the squares alone, with one sentence and the way to Settings.
    case denied
}

// MARK: - The model

@MainActor
@Observable
public final class CodeSheetModel {
    public enum Phase: Equatable, Sendable {
        case entering
        case sending
        case refused(String)
        case done
    }

    /// A code the sheet opens with, already refused.
    public struct Standing: Equatable, Sendable {
        public let code: String
        public let sentence: String
        public let final: Bool

        public init(code: String, sentence: String, final: Bool) {
            self.code = code
            self.sentence = sentence
            self.final = final
        }
    }

    /// What the squares hold.
    public private(set) var code = ""
    public private(set) var phase: Phase = .entering
    /// The code in the squares was refused and stands to be read: the next key starts over.
    public private(set) var stale = false
    public private(set) var camera: CodeCameraStanding
    /// Codes the camera read and sent: each is felt.
    public private(set) var locks = 0
    /// Refusals so far: each is felt, and shakes the squares once.
    public private(set) var refusals = 0

    public let rule: CodeRule
    /// The scanner's view, while the camera is live.
    public var scanner: CodeCamera? { source }

    @ObservationIgnored private let incomplete: String?
    @ObservationIgnored private let source: CodeCamera?
    @ObservationIgnored private let doneHold: Duration
    @ObservationIgnored private let send: @MainActor (String) async -> CodeAnswer
    @ObservationIgnored private let onDone: @MainActor () -> Void
    @ObservationIgnored private let wait: @MainActor (Duration) async -> Void
    @ObservationIgnored private var work: Task<Void, Never>?
    @ObservationIgnored private var lastScanned: String?
    /// Codes a final refusal judged, each with its sentence.
    @ObservationIgnored private var dead: [String: String] = [:]
    @ObservationIgnored private var gone = false

    /// - Parameters:
    ///   - incomplete: what return says on a short code; nil where the sheet has no words for it.
    ///   - standing: a code that arrives already refused.
    ///   - doneHold: how long an accepted code is shown before the sheet closes itself.
    ///   - send: send the code; the answer is the sheet's to show.
    ///   - onDone: close the sheet.
    public init(
        rule: CodeRule,
        incomplete: String?,
        standing: Standing? = nil,
        camera: CodeCamera? = nil,
        doneHold: Duration,
        send: @escaping @MainActor (String) async -> CodeAnswer,
        onDone: @escaping @MainActor () -> Void,
        wait: @escaping @MainActor (Duration) async -> Void = { try? await Task.sleep(for: $0) }
    ) {
        self.rule = rule
        self.incomplete = incomplete
        self.doneHold = doneHold
        self.send = send
        self.onDone = onDone
        self.wait = wait
        if let standing {
            // A link that failed opened this sheet: no camera, so no camera prompt for a link.
            self.source = nil
            self.camera = .none
            self.code = rule.keep(standing.code)
            self.phase = .refused(standing.sentence)
            self.stale = true
            if standing.final { dead[self.code] = standing.sentence }
        } else {
            self.source = camera
            self.camera = camera == nil ? .none : .probing
        }
    }

    /// Whether every square is filled.
    public var complete: Bool { code.unicodeScalars.count == rule.length }

    /// Ask for the camera, once the sheet is up.
    public func lookForCamera() async {
        guard let source, camera == .probing else { return }
        camera = await source.authority() ? .live : .denied
    }

    /// The field's text changed: a key, a delete or a paste.
    public func typed(_ raw: String) {
        guard phase != .sending, phase != .done else { return }
        let next: String
        if stale, raw.unicodeScalars.count > code.unicodeScalars.count, raw.hasPrefix(code) {
            // A key after a refused code starts over with that key.
            next = rule.keep(String(raw.dropFirst(code.count)))
        } else {
            next = rule.keep(raw)
        }
        guard next != code else { return }
        code = next
        stale = false
        phase = .entering
        if complete { dispatch() }
    }

    /// Return on the keyboard.
    public func submitted() {
        guard phase != .sending, phase != .done else { return }
        if complete {
            dispatch()
        } else if let incomplete {
            phase = .refused(incomplete)
        }
    }

    /// The camera read a payload. Anything that carries no code is passed over without a word.
    public func scanned(_ payload: String) {
        guard phase != .sending, phase != .done else { return }
        guard let read = rule.read(payload), read != lastScanned, dead[read] == nil else { return }
        lastScanned = read
        locks += 1
        code = read
        stale = false
        dispatch()
    }

    /// The sheet has left the screen: a beat still running closes nothing.
    public func closed() {
        gone = true
    }

    /// Wait out what is in flight (tests).
    func settle() async {
        await work?.value
    }

    private func dispatch() {
        let code = code
        if let sentence = dead[code] {
            phase = .refused(sentence)
            stale = true
            return
        }
        phase = .sending
        work = Task { [weak self] in
            guard let self else { return }
            switch await send(code) {
            case .accepted:
                phase = .done
                await wait(doneHold)
                if !gone { onDone() }
            case .refused(let sentence, let final):
                if final { dead[code] = sentence }
                phase = .refused(sentence)
                stale = true
                refusals += 1
            }
        }
    }
}
