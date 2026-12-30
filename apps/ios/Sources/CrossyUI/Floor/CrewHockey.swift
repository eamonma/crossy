// What this phone keeps of air hockey for each person who has signed in on it (design/crews/AIR-HOCKEY.md): that they
// have found the mallets, that they have turned the game off, the match that was on when the app went away, and how
// each match against an animal ended. None of it leaves the phone.

import CrossyFloor
import Foundation
import Observation

/// How a match against an animal ended.
struct HockeyResult: Codable, Equatable, Sendable {
    let crewId: String
    /// The animal, by the title it stands for. Nil for a mallet that played by itself.
    let kind: String?
    let score: HockeyScore
    /// Seconds since 1970.
    let endedAt: Double
}

public struct HockeyShelf: @unchecked Sendable {
    private let defaults: UserDefaults
    public init(_ defaults: UserDefaults = .standard) { self.defaults = defaults }

    private enum Key: String, CaseIterable {
        case found, off, match, results
        func of(_ userId: String) -> String { "hockey.\(rawValue).\(userId)" }
    }
    /// The match that was on, and when and where that was.
    struct Stopped: Codable {
        let crewId: String
        let at: Double
        let match: HockeyStopped
    }
    /// As many as are kept.
    static let most = 200

    func hasFound(_ userId: String) -> Bool { defaults.bool(forKey: Key.found.of(userId)) }
    func find(_ userId: String) { defaults.set(true, forKey: Key.found.of(userId)) }
    func isOff(_ userId: String) -> Bool { defaults.bool(forKey: Key.off.of(userId)) }
    func turn(on: Bool, _ userId: String) { defaults.set(!on, forKey: Key.off.of(userId)) }

    func stopped(_ userId: String) -> Stopped? { read(.match, userId) }
    func keep(_ stopped: Stopped?, _ userId: String) { write(stopped, .match, userId) }
    func results(_ userId: String) -> [HockeyResult] { read(.results, userId) ?? [] }
    func add(_ result: HockeyResult, _ userId: String) {
        write((results(userId) + [result]).suffix(Self.most).map { $0 }, .results, userId)
    }
    /// The account is gone, and all of this with it.
    func forget(_ userId: String) {
        for key in Key.allCases { defaults.removeObject(forKey: key.of(userId)) }
    }

    private func read<Value: Decodable>(_ key: Key, _ userId: String) -> Value? {
        defaults.data(forKey: key.of(userId)).flatMap { try? JSONDecoder().decode(Value.self, from: $0) }
    }
    private func write<Value: Encodable>(_ value: Value?, _ key: Key, _ userId: String) {
        defaults.set(value.flatMap { try? JSONEncoder().encode($0) }, forKey: key.of(userId))
    }
}

@MainActor
@Observable
public final class CrewHockey {
    /// What the crew's menu has of it.
    enum Row: Hashable { case play, turnOff, turnOn }

    @ObservationIgnored private let shelf: HockeyShelf
    @ObservationIgnored private let now: () -> Double
    private var you = ""
    private(set) var hasFound = false
    private(set) var isOn = true
    /// The rink is up.
    var isPlaying = false
    /// Seconds for which a match that was stopped can be gone on with.
    static let keeps = 86_400.0

    public init(shelf: HockeyShelf = HockeyShelf(), now: @escaping () -> Double = { Date().timeIntervalSince1970 }) {
        (self.shelf, self.now) = (shelf, now)
    }

    /// Whose it is from here on. Nobody's is empty.
    func belongs(to userId: String) {
        you = userId
        (hasFound, isOn) = (!userId.isEmpty && shelf.hasFound(userId), !shelf.isOff(userId))
    }
    func forget(_ userId: String) {
        shelf.forget(userId)
        if userId == you { belongs(to: "") }
    }

    /// Nothing until the mallets have been found, but for somebody who listens to the screen and could not find them.
    func rows(isSpoken: Bool) -> [Row] {
        if !isOn { return [.turnOn] }
        return hasFound || isSpoken ? [.play, .turnOff] : []
    }
    /// The mallets have come to the table, or one has been taken.
    func find() {
        guard !hasFound, !you.isEmpty else { return }
        hasFound = true
        shelf.find(you)
    }
    func turn(on: Bool) {
        isOn = on
        shelf.turn(on: on, you)
    }

    /// The match that was on at this crew's table, for a day.
    func stopped(in crewId: String) -> HockeyStopped? {
        guard let kept = shelf.stopped(you), kept.crewId == crewId, (0..<Self.keeps).contains(now() - kept.at) else { return nil }
        return kept.match
    }
    /// Nil once there is none to go on with.
    func keep(_ match: HockeyStopped?, in crewId: String) {
        shelf.keep(match.map { .init(crewId: crewId, at: now(), match: $0) }, you)
    }
    func ended(_ score: HockeyScore, against kind: String?, in crewId: String) {
        shelf.add(HockeyResult(crewId: crewId, kind: kind, score: score, endedAt: now()), you)
    }
}
