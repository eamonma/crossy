// Your colour while your own place is pressed (PROTOCOL.md section 12g): the free ones to stand round the
// board, and the change to one of them. What is free is asked as the board steps back, so that the press
// finds the answer here. The room paints it at once, as a letter is, and puts it back if the
// answer is no. The twin of apps/web/src/around/useYourColour.ts. The server says what is free, since a
// colour can be held by somebody of the room's crew who is not here.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import Foundation
import Observation
import SwiftUI

/// What became of a change.
public enum RoomColourChange: Equatable, Sendable {
    case changed(RoomColour)
    /// Somebody has it. What is free now comes with the refusal.
    case taken(RoomColour)
    /// Nothing changed, and nothing is known of why.
    case failed
}

/// The two routes, injected by the composition root.
public struct RoomColours: Sendable {
    /// The room's crew, for somebody in it: a change there is the crew's too.
    let crew: CrewBrief?
    /// Nil when nobody could say, a server from before this included.
    let ask: @Sendable () async -> RoomColour?
    let change: @Sendable (Int) async -> RoomColourChange

    public init(
        crew: CrewBrief?, ask: @escaping @Sendable () async -> RoomColour?,
        change: @escaping @Sendable (Int) async -> RoomColourChange
    ) {
        self.crew = crew
        self.ask = ask
        self.change = change
    }
}

/// What a room brings to stepping back from its board.
public struct AroundRoom: Sendable {
    /// The room, to remember that it has been looked round; nil where it never opens that way.
    let opensAs: String?
    /// Nil offers no colour.
    let colours: RoomColours?

    public init(opensAs: String?, colours: RoomColours?) {
        self.opensAs = opensAs
        self.colours = colours
    }
}

private struct AroundRoomKey: EnvironmentKey {
    static let defaultValue: AroundRoom? = nil
}

extension EnvironmentValues {
    public var aroundRoom: AroundRoom? {
        get { self[AroundRoomKey.self] }
        set { self[AroundRoomKey.self] = newValue }
    }
}

enum ColourWords {
    private static func key(_ slot: Int) -> String {
        IdentityRoster.colors[abs(slot) % IdentityRoster.colors.count].name
    }
    /// A colour in a sentence, and on its own.
    static func name(_ slot: Int) -> String { Copy.room.colour.name(colour: key(slot)) }
    static func title(_ slot: Int) -> String { Copy.room.colour.title(colour: key(slot)) }
}

@MainActor
@Observable
final class YourColour {
    /// The free colours, in the order they stand in.
    private(set) var free: [Int] = []
    /// Said once, for somebody who cannot see it.
    private(set) var heard: String?
    private var known: RoomColour?
    private var note: String?
    @ObservationIgnored var port: RoomColours?
    @ObservationIgnored private var asked = 0
    /// The turn of an ask that has not been answered.
    @ObservationIgnored private var asking: Int?
    @ObservationIgnored private var isChanging = false

    /// The most people a crew has, and so how many colours its people can hold.
    private static let fullCrew = 12

    private func learn(_ colour: RoomColour?) {
        known = colour
        free = colour.map { AroundPlaces.standing(free, free: $0.free) } ?? []
    }

    /// The board has stepped back, or somebody's colour changed while it was: ask what is free.
    func open() async {
        guard !isChanging, let port else { return }
        asked += 1
        let turn = asked
        asking = turn
        let colour = await port.ask()
        if asking == turn { asking = nil }
        // Nobody could say: what was free a moment ago is the best there is.
        if turn == asked, !isChanging, let colour { learn(colour) }
    }

    /// Your own place is pressed. Asked again where nobody has said and nobody is about to.
    func press() async {
        if known == nil, asking == nil { await open() }
    }

    /// What was said is over with the press it was said of.
    func letGo() {
        note = nil
        heard = nil
    }

    /// The board is back.
    func close() {
        asked += 1
        known = nil
        free = []
        note = nil
        heard = nil
    }

    /// Change to one of the free ones. `paint` colours this phone's own room.
    func take(_ slot: Int, from had: Int, paint: (Int) -> Void) async {
        guard !isChanging, let port, free.contains(slot) else { return }
        isChanging = true
        defer { isChanging = false }
        asked += 1
        let turn = asked
        note = nil
        heard = nil
        paint(slot)
        learn(RoomColour(slot: slot, free: (free.filter { $0 != slot } + [had]).sorted()))
        let answer = await port.change(slot)
        // Their place may have been let go of meanwhile. The room is painted all the same.
        let isOpen = turn == asked
        switch answer {
        case .changed(let colour):
            if colour.slot != slot { paint(colour.slot) }
            guard isOpen else { return }
            learn(colour)
            heard = Copy.room.around.now(colour: ColourWords.name(colour.slot))
        case .taken(let colour):
            paint(had)
            guard isOpen else { return }
            learn(colour)
            note = Copy.room.around.taken(colour: ColourWords.name(slot))
            heard = note
        case .failed:
            paint(had)
            guard isOpen else { return }
            note = Copy.room.around.failed
            heard = note
            let colour = await port.ask()
            if turn == asked { learn(colour) }
        }
    }

    /// What the line says of your colour.
    func says(slot: Int, you: String?) -> String {
        if let note { return note }
        let title = ColourWords.title(slot)
        guard let port else { return title }
        let crew = port.crew.map { CrewWords.name($0, you: you) }
        if known?.free.isEmpty == true {
            if let crew, (port.crew?.people.count ?? 0) >= Self.fullCrew {
                return Copy.room.around.fullCrew(crew: crew)
            }
            return Copy.room.around.full
        }
        // Not said where nothing can be changed: a server from before this.
        guard let crew, known != nil else { return title }
        return Copy.room.around.inCrew(colour: title, crew: crew)
    }
}
