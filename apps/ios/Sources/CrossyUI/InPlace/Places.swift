// What is being said and where it stands (apps/ios/DESIGN.md section 4, "In place"). A message belongs to a
// place and not to a queue: whatever was pressed says what came of the press, so three things pressed fast are
// three messages, each with its own Undo and its own time. The time runs wherever the person goes, and the
// message is there if they come back within it. What nothing was pressed for, or whose place has gone, is said in
// the heading of the page the person is on, which in a room is the clue bar.

import CrossyCopy
import CrossyProtocol
import Foundation
import Observation
import SwiftUI

/// Where a message stands.
public enum Place: Hashable, Sendable {
    /// The note under a room's card on Rooms, or the card of its own of a room the reader is not in. By game.
    case note(String)
    /// A crew's picture on Rooms.
    case crew(String)
    /// An invitation, and one that was put off, further down the page.
    case invitation(String)
    case passed(String)
    /// Something Rooms says once about a crew.
    case notice(String)
    /// On a crew's page: a puzzle, one being made, the way to older ones, and the switch for invitations.
    case puzzle(String)
    case making(String)
    case older(String)
    case invitations(String)
    /// The button that gives a watcher a seat, by game.
    case joinIn(String)
    /// What a room itself says, by game: its clue bar.
    case room(String)
    /// A crew that is about to be invited to a room's puzzle, by game: the room's clue bar too.
    case inviting(String)
    /// That a room's board is full and wrong, by game: the room's clue bar too.
    case fullBoard(String)
    /// The heading of whatever page the person is on.
    case heading
}

public struct PlaceMessage: Equatable, Identifiable, Sendable {
    /// Whoever is away of a room that was just called, to be asked about the clue one at a time.
    public struct Away: Equatable, Sendable {
        let clue: ClueName
        let people: [RosterMember]
    }

    public let id: Int
    public let text: String
    var hasUndo = false
    var isFailure = false
    /// Undo stands where it stood, and does nothing more.
    var isTooLate = false
    /// What it says is over and done with, so a room's clue keeps its bar and only the button is there.
    var standsAside = false
    var away: Away?
    /// What to press instead of Undo: where the message leads.
    var way: String?
    /// Its button does more than lead somewhere, so a small one is the words again and not the button.
    var opensFirst = false
    /// Its button is held, and a short press on it does nothing.
    var isHeld = false

    var hasButton: Bool { hasUndo || way != nil }
}

@MainActor
@Observable
public final class Places {
    /// Who says how long a message stands.
    enum Time {
        /// So long, and as long as a message of its kind stands where nothing says.
        case seconds(Double)
        case usual
        /// Its owner's, which ends the message, and is told of a finger on it.
        case owners(_ held: (Bool) -> Void)
    }

    /// What can be on a message, and stops its time. `cover` is another message over it, and `aside` is somebody's
    /// line, or the clue list, where the message stands.
    enum Hold { case finger, focus, cover, aside }

    public private(set) var said: [Place: PlaceMessage] = [:]
    /// Places whose thing is gone, and whose room on the page is kept until the page next moves.
    private(set) var spent: Set<Place> = []

    static let undoSeconds = AskDismissal.undoSeconds
    static let waySeconds = 10.0
    static let failureSeconds = 5.0
    static let plainSeconds = 3.0

    private struct Ends {
        var time: Time
        /// What the button does: Undo, or where the message leads.
        var act: (() -> Void)?
        var gone: (() -> Void)?
        /// The thing went as this was said, and leaves its room behind.
        var leavesRoom: Bool
        var holds: Set<Hold> = []
        var clock: Task<Void, Never>?
    }
    @ObservationIgnored private var ends: [Place: Ends] = [:]
    @ObservationIgnored private var count = 0
    /// How long something to press, meant to stand for so many seconds, stands for whoever is reading now.
    @ObservationIgnored private let stands: (Double) -> Duration
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private let announce: @MainActor (String) -> Void

    public init(
        stands: @escaping (Double) -> Duration = { .seconds($0) },
        sleep: (@MainActor (Duration) async throws -> Void)? = nil,
        announce: @escaping @MainActor (String) -> Void = { AccessibilityNotification.Announcement($0).post() }
    ) {
        self.stands = stands
        self.sleep = sleep ?? { try await Task.sleep(for: $0) }
        self.announce = announce
    }

    /// Say this in this place. `gone` is called once, as the message goes by any way but its button. A newer message in
    /// the same place ends the one before, and what that one could undo is done.
    func post(
        _ text: String, at place: Place, isFailure: Bool = false, standsAside: Bool = false, time: Time = .usual,
        leavesRoom: Bool = false, away: PlaceMessage.Away? = nil, undo: (() -> Void)? = nil, gone: (() -> Void)? = nil
    ) {
        count += 1
        say(
            PlaceMessage(
                id: count, text: text, hasUndo: undo != nil, isFailure: isFailure, standsAside: standsAside, away: away),
            at: place, Ends(time: time, act: undo, gone: gone, leavesRoom: leavesRoom))
    }

    private func say(_ message: PlaceMessage, at place: Place, _ end: Ends) {
        let before = ends[place]
        before?.clock?.cancel()
        spent.remove(place)
        ends[place] = end
        said[place] = message
        before?.gone?()
        announce(message.text)
        run(place)
        cover()
    }

    func post(_ text: String, at place: Place, seconds: Double) { post(text, at: place, time: .seconds(seconds)) }

    /// Say this in the heading of whatever page the person is on: it came of nothing that is on the page.
    public func say(_ text: String) { post(text, at: .heading) }

    /// The same with somewhere to go in place of Undo: nobody is taken from where they are, and everybody is shown
    /// the way.
    public func lead(_ text: String, way: String, onWay: @escaping () -> Void) {
        count += 1
        say(
            PlaceMessage(id: count, text: text, way: way), at: .heading,
            Ends(time: .seconds(Self.waySeconds), act: onWay, leavesRoom: false))
    }

    /// The same in a place of its own, for as long as whoever says it does not withdraw it. `isHeld`: the button
    /// asks other people, so it is held.
    func offer(
        _ text: String, at place: Place, way: String, isHeld: Bool = false, onWay: @escaping () -> Void,
        gone: @escaping () -> Void
    ) {
        count += 1
        say(
            PlaceMessage(id: count, text: text, way: way, opensFirst: true, isHeld: isHeld), at: place,
            Ends(time: .owners { _ in }, act: onWay, gone: gone, leavesRoom: false))
    }

    /// A finger or the focus is on the message, or has gone from it. Its time starts again then.
    func hold(_ place: Place, _ isHeld: Bool, by hold: Hold) {
        guard var one = ends[place], one.holds.contains(hold) != isHeld else { return }
        let was = one.holds.isEmpty
        if isHeld { one.holds.insert(hold) } else { one.holds.remove(hold) }
        ends[place] = one
        guard one.holds.isEmpty != was else { return }
        if case .owners(let held) = one.time { return held(!one.holds.isEmpty) }
        if one.holds.isEmpty { run(place) } else { one.clock?.cancel() }
    }

    /// The button beside the words.
    func press(_ place: Place) {
        guard let act = ends[place]?.act, said[place]?.isTooLate == false else { return }
        take(place)
        act()
    }

    /// The message is over: its time is up, or it was put away.
    func finish(_ place: Place) {
        guard let one = ends[place] else { return }
        take(place)
        if one.leavesRoom { spent.insert(place) }
        one.gone?()
    }

    /// The message goes, and nobody is told: whoever said it knows.
    func withdraw(_ place: Place) { if said[place] != nil { take(place) } }

    /// Whoever the button asks has come, or the last of them has gone.
    func isHeld(_ place: Place, _ isHeld: Bool) {
        if let now = said[place]?.isHeld, now != isHeld { said[place]?.isHeld = isHeld }
    }

    func isTooLate(_ place: Place) { if said[place]?.isTooLate == false { said[place]?.isTooLate = true } }

    /// What was pressed is not on the page any more, so its heading says it for the time that is left.
    func moveToHeading(_ place: Place) {
        guard let message = said[place], let one = ends[place] else { return }
        finish(.heading)
        one.clock?.cancel()
        (said[place], ends[place]) = (nil, nil)
        (said[.heading], ends[.heading]) = (message, one)
        ends[.heading]?.leavesRoom = false
        run(.heading)
    }

    /// Another press on the same thing: why the last one failed is over.
    func again(_ place: Place) { if said[place]?.isFailure == true { finish(place) } }

    private func take(_ place: Place) {
        ends.removeValue(forKey: place)?.clock?.cancel()
        said[place] = nil
        cover()
    }

    /// Whoever cannot see Undo has no time to press it.
    private func cover() {
        for case .inviting(let gameId) in Array(said.keys) {
            hold(.inviting(gameId), heading(inRoom: gameId)?.place != .inviting(gameId), by: .cover)
        }
    }

    /// The page is moving under the person's own finger, or is being left: what was kept can close now.
    func pageMoved() { if !spent.isEmpty { spent = [] } }

    /// The app goes behind another and may not be back, so nothing that waits on Undo waits any longer.
    func appLeaves() {
        for (place, one) in ends where one.act != nil && one.gone != nil {
            // Whoever keeps the time themselves hears of it themselves.
            if case .owners = one.time { continue }
            finish(place)
        }
    }

    /// Whoever these were said to has signed out.
    func forget() {
        for place in Array(said.keys) { finish(place) }
        spent = []
    }

    /// Something is on the message, and its time waits.
    func isHeld(_ place: Place) -> Bool { ends[place]?.holds.isEmpty == false }

    /// The place of a thing that is gone still has its room on the page.
    func isKept(_ place: Place) -> Bool { spent.contains(place) || said[place] != nil && ends[place]?.leavesRoom == true }

    /// Something is said here, or was and has left its room.
    func stands(_ place: Place) -> Bool { said[place] != nil || spent.contains(place) }

    /// What the heading of a page says. In a room that is the clue bar, which the room's own things share.
    func heading(inRoom gameId: String?) -> (place: Place, said: PlaceMessage)? {
        let all: [Place] = [.heading] + (gameId.map { [.room($0), .inviting($0), .fullBoard($0)] } ?? [])
        return all.compactMap { place in said[place].map { (place, $0) } }.max { $0.1.id < $1.1.id }
    }

    private func run(_ place: Place) {
        guard let one = ends[place], let said = said[place] else { return }
        let seconds: Double
        switch one.time {
        case .owners: return
        case .seconds(let time): seconds = time
        case .usual:
            seconds = said.hasUndo ? Self.undoSeconds : said.isFailure ? Self.failureSeconds : Self.plainSeconds
        }
        one.clock?.cancel()
        // Words alone were spoken as they came, and are over what was pressed for no longer than anybody's.
        let time = said.hasButton || said.away != nil ? stands(seconds) : .seconds(seconds)
        ends[place]?.clock = Task { [weak self, sleep] in
            guard (try? await sleep(time)) != nil, !Task.isCancelled else { return }
            self?.finish(place)
        }
    }

    // MARK: - The order of a page

    /// `now` with those of `was` that have gone and whose place is kept, each after the neighbour it stood after.
    nonisolated static func keeping<ID: Hashable>(of was: [ID], in now: [ID], _ isKept: (ID) -> Bool) -> [ID] {
        var all = now
        var has = Set(now)
        for (i, id) in was.enumerated() where !has.contains(id) && isKept(id) {
            let before = was[..<i].last { has.contains($0) }
            all.insert(id, at: before.flatMap(all.firstIndex(of:)).map { $0 + 1 } ?? 0)
            has.insert(id)
        }
        return all
    }
}
