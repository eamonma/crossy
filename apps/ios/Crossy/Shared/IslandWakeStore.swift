//
//  IslandWakeStore.swift
//  Crossy (Shared)
//
//  Where the island's wake memory lives between renders: one IslandWakeBook (CrossyProtocol, the
//  rules) as a JSON file in the App Group container, so the app and the widget extension read and
//  write the same book. The app seeds a game's memory as each island starts, with what the person
//  saw in the room; the widget folds every rendered content-state in and asks whether Crosstopher
//  is awake. A render is a pure function of the state, the book and the clock, and folding the
//  same state twice is idempotent, so the island's several presentations rendering one update in
//  any order agree.
//
//  Plain Data reads and atomic writes, like IslandAvatarStore's, so neither bundle reaches for a
//  required-reason API (PrivacyManifestTests). This file compiles into both targets through the
//  Shared/ synchronized folder. No container (an unentitled build) is a clean no-op: every seed
//  is dropped and every observe is asleep, so the island renders as if he never woke.
//

import CrossyProtocol
import Foundation

struct IslandWakeStore {
    private static let fileName = "island-wake.json"
    private let url: URL?

    init(appGroupIdentifier: String = IslandAvatarKey.appGroupIdentifier) {
        url = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier)?
            .appendingPathComponent(Self.fileName)
    }

    /// The app, as an island starts: everything in `state` is known, nothing in it wakes him.
    func seed(game: String, state: IslandContentState, at now: Date = .now) {
        update { $0.seed(game: game, state: state, at: now) }
    }

    /// The widget, at each render: fold the state in and return the moment he is awake for.
    func observe(game: String, state: IslandContentState, at now: Date = .now) -> IslandWake.Moment? {
        var moment: IslandWake.Moment?
        update { moment = $0.observe(game: game, state: state, at: now) }
        return moment
    }

    /// The lab's replay: the game starts over with no history.
    func forget(game: String) {
        update { $0.forget(game: game) }
    }

    private func update(_ change: (inout IslandWakeBook) -> Void) {
        guard let url else { return }
        var book = (try? Data(contentsOf: url))
            .flatMap { try? JSONDecoder().decode(IslandWakeBook.self, from: $0) } ?? IslandWakeBook()
        change(&book)
        guard let data = try? JSONEncoder().encode(book) else { return }
        try? data.write(to: url, options: .atomic)
    }
}
