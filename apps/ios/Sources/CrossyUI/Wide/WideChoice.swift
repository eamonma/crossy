// Which layout a person has in a wide window: one setting, kept on this iPad by its name and never sent. The app makes
// one of these and sets it once (`wideRoom`). The menu in the room's bar and `\` change it, and the arrangement is all
// that reads it.

import Foundation
import Observation
import SwiftUI

@MainActor
@Observable
public final class WideChoice {
    /// Once shipped it never changes, so that a choice survives. `-room.wideLayout ways` on the launch line sets it
    /// for a run.
    static let key = "room.wideLayout"

    @ObservationIgnored private let defaults: UserDefaults

    private(set) var layout: WideLayout {
        didSet { defaults.set(layout.id, forKey: Self.key) }
    }

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        layout = .named(defaults.string(forKey: Self.key))
    }

    func choose(_ id: String) { layout = .named(id) }

    /// What the room has in its environment. It asks for the layout each time it is asked itself, so a change is seen
    /// by the room that is open.
    var arrangement: WideArrangement {
        WideArrangement(
            offer: WideOffer(
                layouts: WideLayout.all.map { .init(id: $0.id, name: $0.name(), picture: $0.picture) },
                chosen: layout.id, choose: choose,
                // Straight between the two: the lists away, and back from wherever one is.
                flip: { self.choose(self.layout.id == WideLayout.lists.id ? WideLayout.ways.id : WideLayout.lists.id) }),
            places: { self.layout.places(in: $0) }, beside: { self.layout.beside($0) })
    }
}

extension View {
    /// Rooms in a wide window are arranged as this person has chosen.
    public func wideRoom(_ choice: WideChoice) -> some View {
        environment(\.wideArrangement, choice.arrangement)
    }
}
