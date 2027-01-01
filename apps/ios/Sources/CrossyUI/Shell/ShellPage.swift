// What can stand over the shell's two lists, Rooms and Puzzles (Whereabouts). Join and Settings are sheets and
// are not here.

public enum ShellPage: Hashable, Sendable {
    /// `opening` is how the room was opened: as it stands, or with its replay from the top (RoomOpening). It is
    /// part of the page, so it belongs to this one visit.
    case room(gameId: String, opening: RoomOpening = .room)
    /// A crew's page. A room of the crew's is over it.
    case crew(String)
    /// A crew's solved puzzles round its table, over the crew's page: all of them, one, or air hockey on them.
    /// A room is over them.
    case crewFloor(String, CrewFloorVisit)
    /// Asking Slop for a puzzle (PROTOCOL.md section 12e).
    case slopAsk
    /// Waiting for one. The same page is the room of the game the puzzle becomes, so that its board stays.
    case slopWait(String)
    /// One of the Studio's pages (design/studio/PHONE.md). A room on a puzzle published there is over them.
    case studio(StudioPage)

    /// A room, or a page that leads to nothing but one. Another room takes its place.
    public var isRoom: Bool {
        switch self {
        case .room, .slopAsk, .slopWait: return true
        case .crew, .crewFloor, .studio: return false
        }
    }

    /// It has the whole screen, the tab bar's part included.
    public var isWhole: Bool {
        if case .crew = self { return false }
        return true
    }

    public var studioPage: StudioPage? {
        if case .studio(let page) = self { return page }
        return nil
    }
}

/// The Studio's own pages. The type is here because the stack they are on is the shell's; what is on them is
/// CrossyStudioUI's.
public enum StudioPage: Hashable, Sendable {
    case puzzles
    case trash
    case puzzle(String)
}
