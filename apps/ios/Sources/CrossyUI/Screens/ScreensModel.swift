// Show on a TV's model (PROTOCOL.md §12b): the room's TVs and the one act of putting the room on
// another. Pairing always starts from inside the room. A TV shows a code and a QR of
// `{invite-host}/tv/{code}`; a member chooses Show on a TV in the room's share menu, scans or types
// the code, and this sends it. The field is never filled from anything but the member's own scan or
// typing: nothing here takes a code from a link the app was opened with.
//
// A TV belongs to the room, not to whoever put the room on it, so every member sees every TV with
// Disconnect. A TV joins the list once it has collected its credential, a poll or two after its
// code is accepted, so the list is read again shortly after.
//
// While the room is being solved and a TV is listed, two switches sit under the list: Show open
// clues and Show the join code (PROTOCOL.md §9b). They are the room's, not this phone's: any member
// may flip them, every TV follows, and every member's menu shows where the room stands.
//
// AD-2: the calls are a port (ScreensPort) the composition root answers over the REST client;
// the camera is the app target's, handed in as CodeCamera (the camera sheet's, CodeSheetModel).
// This file holds the decisions: what is sent, which words each refusal gets, how each TV is
// named.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import Observation
import SwiftUI

// MARK: - The port

/// How one call went: done, or refused with the API's stable code (nil when nothing answered, or
/// the answer was not the contract's envelope).
public enum ScreensCall: Equatable, Sendable {
    case done
    case refused(code: String?)
}

/// The room's three calls for TVs, with the member's bearer (`/games/{id}/screens`).
public protocol ScreensPort: Sendable {
    /// `POST /games/{id}/screens {code}`, the code already read (ScreenCode).
    func redeem(code: String) async -> ScreensCall
    /// `GET /games/{id}/screens`: the room's live seats, oldest first, or nil when unreadable.
    func list() async -> [ScreenSeatView]?
    /// `DELETE /games/{id}/screens/{seatId}`: true once the room is off that TV.
    func disconnect(seatId: String) async -> Bool
}

// MARK: - The words

/// Why a code did not put the room on a TV, as the sheet says it.
public enum ScreenPairProblem: Equatable, Sendable {
    /// What was typed cannot be a code; caught here, never sent.
    case malformed
    case invalid
    case limit
    case rateLimited
    case failed

    /// The refusal a code was answered with. Anything else, no answer and a code this phone has no
    /// words for included, is `failed`.
    public init(refusal code: String?) {
        switch code {
        case APIErrorCode.screenCodeInvalid.rawValue: self = .invalid
        case APIErrorCode.screenLimit.rawValue: self = .limit
        case APIErrorCode.rateLimited.rawValue: self = .rateLimited
        default: self = .failed
        }
    }

    public var sentence: String {
        switch self {
        case .malformed: Copy.remote.tv.malformed
        case .invalid: Copy.remote.tv.invalid
        case .limit: Copy.remote.tv.limit(max: seatsPerGameMax)
        case .rateLimited: Copy.remote.tv.rateLimited
        case .failed: Copy.remote.tv.failed
        }
    }
}

/// One TV as the menu and the sheet list it: "TV", who put the room on it, and Disconnect's
/// spoken label.
public struct ScreenRow: Equatable, Identifiable, Sendable {
    public let seatId: String
    public let title: String
    public let byline: String
    public let disconnectLabel: String

    public var id: String { seatId }
}

/// One of the room's TV switches (PROTOCOL.md §9b): which, its words, and where the room stands.
public struct ScreenSwitch: Equatable, Identifiable, Sendable {
    public enum Option: Equatable, Sendable {
        case openClues
        case joinCode
    }

    public let option: Option
    public let title: String
    public let isOn: Bool

    public var id: String { title }
}

// MARK: - The model

@MainActor
@Observable
public final class ScreensModel {
    /// The room's live TVs, oldest first, as last read.
    public private(set) var seats: [ScreenSeatView] = []
    /// Why the last code did not go in; nil while one is on its way and once one is accepted.
    public private(set) var problem: ScreenPairProblem?
    /// A code is on its way.
    public private(set) var busy = false
    /// The last code was accepted and the room has not said so yet (sheetClosed).
    public private(set) var sent = false

    /// The camera, or nil where there is none (the macOS host, previews): the squares alone.
    public let camera: CodeCamera?

    @ObservationIgnored private let port: any ScreensPort
    @ObservationIgnored private let me: @MainActor () -> String?
    @ObservationIgnored private let nameOf: @MainActor (String) -> String?
    @ObservationIgnored private let myColor: @MainActor () -> IdentityColor?
    @ObservationIgnored private let onConnected: @MainActor () -> Void
    @ObservationIgnored private let options: @MainActor () -> BoardScreenOptions?
    @ObservationIgnored private let setOptions: @MainActor (_ openClues: Bool?, _ joinCode: Bool?) -> Void
    @ObservationIgnored private let relistAfter: [Duration]
    @ObservationIgnored private var relist: Task<Void, Never>?

    /// - Parameters:
    ///   - me: this member's user id, once the room's welcome says it.
    ///   - nameOf: a member's display name, nil for one the room no longer lists.
    ///   - myColor: this member's colour in the room, worn by the cursor in the code's squares.
    ///   - relistAfter: when to read the list again after a code is accepted; the TV polls
    ///     every 2 s (§12b), so two reads catch it.
    ///   - onConnected: the room says the TV is on its way, once Show on a TV has closed.
    ///   - options: the room's TV switches (PROTOCOL.md §9b) while it is being solved; nil
    ///     otherwise, and the menu offers none.
    ///   - setOptions: flip the room's switches, sending only the flag given.
    public init(
        port: any ScreensPort,
        me: @escaping @MainActor () -> String?,
        nameOf: @escaping @MainActor (String) -> String?,
        options: @escaping @MainActor () -> BoardScreenOptions? = { nil },
        setOptions: @escaping @MainActor (_ openClues: Bool?, _ joinCode: Bool?) -> Void = { _, _ in },
        myColor: @escaping @MainActor () -> IdentityColor? = { nil },
        relistAfter: [Duration] = [.milliseconds(2500), .seconds(6)],
        camera: CodeCamera? = nil,
        onConnected: @escaping @MainActor () -> Void = {}
    ) {
        self.port = port
        self.me = me
        self.nameOf = nameOf
        self.myColor = myColor
        self.relistAfter = relistAfter
        self.camera = camera
        self.onConnected = onConnected
        self.options = options
        self.setOptions = setOptions
    }

    /// The room's TV switches, under its TVs: none while no TV is listed or the room is not
    /// being solved.
    public var switches: [ScreenSwitch] {
        guard !seats.isEmpty, let now = options() else { return [] }
        return [
            ScreenSwitch(option: .openClues, title: Copy.remote.tv.openClues, isOn: now.openClues),
            ScreenSwitch(option: .joinCode, title: Copy.remote.tv.joinCode, isOn: now.joinCode),
        ]
    }

    /// Flip one of the room's switches. Only that flag is sent, so a flip never undoes another
    /// member's other switch.
    public func flip(_ option: ScreenSwitch.Option, to on: Bool) {
        switch option {
        case .openClues: setOptions(on, nil)
        case .joinCode: setOptions(nil, on)
        }
    }

    /// This member's colour, for the cursor in the code's squares; nil is ink.
    public var cursor: IdentityColor? { myColor() }

    /// The TVs as rows, each named by who put the room on it.
    public var rows: [ScreenRow] {
        let self_ = me()
        return seats.map { seat in
            let mine = seat.pairedBy == self_
            let name = nameOf(seat.pairedBy) ?? Copy.common.someone
            return ScreenRow(
                seatId: seat.seatId,
                title: Copy.remote.tv.listName,
                byline: mine ? Copy.remote.tv.pairedByYou : Copy.remote.tv.pairedBy(name: name),
                disconnectLabel: mine
                    ? Copy.remote.tv.disconnectYoursLabel
                    : Copy.remote.tv.disconnectLabel(name: name))
        }
    }

    /// Read the room's TVs. An unreadable list keeps the last one.
    public func refresh() async {
        if let list = await port.list() { seats = list }
    }

    /// Put the room on the TV whose code was typed or scanned. True when the code was accepted.
    @discardableResult
    public func pair(_ typed: String) async -> Bool {
        guard !busy else { return false }
        sent = false
        guard let code = ScreenCode.read(typed) else {
            problem = .malformed
            return false
        }
        problem = nil
        busy = true
        let call = await port.redeem(code: code)
        busy = false
        switch call {
        case .done:
            sent = true
            scheduleRelist()
            return true
        case .refused(let refusal):
            problem = ScreenPairProblem(refusal: refusal)
            return false
        }
    }

    /// Show on a TV has left the screen, by itself or by hand. If a code was accepted while it
    /// was up, the room says the TV is on its way, once.
    public func sheetClosed() {
        guard sent else { return }
        sent = false
        onConnected()
    }

    /// Take the room off a TV. Any member may, whoever put it there.
    public func disconnect(_ seatId: String) async {
        if await port.disconnect(seatId: seatId) {
            seats.removeAll { $0.seatId == seatId }
        }
    }

    private func scheduleRelist() {
        relist?.cancel()
        let delays = relistAfter
        relist = Task { [weak self] in
            for delay in delays {
                try? await Task.sleep(for: delay)
                if Task.isCancelled { return }
                await self?.refresh()
            }
        }
    }
}

// MARK: - The environment

private struct ScreensKey: EnvironmentKey {
    static let defaultValue: ScreensModel? = nil
}

extension EnvironmentValues {
    /// The room's TVs, set by the composition root on the room's screen and read by the share
    /// menu. Nil where no room is wired: the menu offers no Show on a TV.
    public var screens: ScreensModel? {
        get { self[ScreensKey.self] }
        set { self[ScreensKey.self] = newValue }
    }
}
