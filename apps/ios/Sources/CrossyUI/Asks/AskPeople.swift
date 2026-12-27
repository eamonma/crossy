// Whom a held clue can be asked of (design/solve/ASKING.md A3, A4, A7): worked out from the room's roster
// and the reader's crews, and nothing else. Pure, so every rule is pinned with no screen.

import CrossyCopy
import CrossyDesign
import CrossyProtocol

struct AskPeople: Equatable, Sendable {
    /// `asking.menu.everyone`: somebody else is connected to be shown the clue.
    let everyone: Bool
    /// Everybody else of the room: those who are not connected, then those who are, each in the order they
    /// joined.
    let room: [RosterMember]
    /// The people who share a crew with the reader and have no seat in the room, each once.
    let crews: [RosterMember]

    var isEmpty: Bool { !everyone && room.isEmpty && crews.isEmpty }

    /// `roster` in the order they joined.
    static func of(roster: [RosterMember], crews: [Crew], selfUserId: String?) -> AskPeople {
        let others = roster.filter { $0.userId != selfUserId }
        let here = others.filter(\.connected)
        var seen = Set(roster.map(\.userId))
        if let selfUserId { seen.insert(selfUserId) }
        var outside: [RosterMember] = []
        for person in crews.flatMap(\.people) where person.joinedAt != nil && !person.asked {
            if seen.insert(person.userId).inserted { outside.append(.init(crew: person)) }
        }
        return AskPeople(
            everyone: !here.isEmpty, room: others.filter { !$0.connected } + here, crews: outside)
    }

    /// Who has the menu (A4): a host or a solver, while the puzzle is being solved, on a clue with a square
    /// still empty.
    static func isOffered(
        _ clue: ClueEntry, isSeated: Bool, status: RoomStatus, filled: Set<Int>
    ) -> Bool {
        isSeated && status == .ongoing && !ClueBrowserList.isFilled(clue, filled: filled)
    }

    /// What Show everyone here points at (A7): the reader's own square when the held clue's word holds it,
    /// else the word's first empty square, always in the clue's own direction.
    static func called(_ clue: ClueEntry, from selection: GridSelection, filled: Set<Int>) -> GridSelection {
        guard !clue.cells.contains(selection.cell) else {
            return GridSelection(cell: selection.cell, isAcross: clue.isAcross)
        }
        return ClueBrowserList.rowTapTarget(clue, filled: filled)
    }

    /// The faces beside the line that says the room was called (A8): whoever of the room is away, the most
    /// recently here first. `departed` is who this phone saw leave, the last of them first; whoever was away
    /// before that follows in the order they joined.
    static func away(roster: [RosterMember], departed: [String], selfUserId: String?) -> [RosterMember] {
        let away = roster.filter { !$0.connected && $0.userId != selfUserId }
        let left = departed.compactMap { id in away.first { $0.userId == id } }
        return left + away.filter { !departed.contains($0.userId) }
    }
}

extension RosterMember {
    /// A person as a face at its full strength. Being away is no reason to be drawn faint where everybody is
    /// asked alike (A22).
    init(face id: String, name: String?, avatarUrl: String?, wireColor: String) {
        self.init(
            userId: id, displayName: AskWords.name(name), wireColor: wireColor, avatarUrl: avatarUrl,
            isHost: false, isSpectator: false, connected: true)
    }

    init(crew person: CrewPerson) {
        self.init(
            face: person.userId, name: person.name, avatarUrl: person.avatarUrl,
            wireColor: IdentityRoster.wire(slot: person.slot))
    }

    /// Somebody the room knows is drawn as the room draws them, so a colour changed since is the one shown.
    init(asker: Asker, roster: [RosterMember]) {
        let known = roster.first { $0.userId == asker.userId }
        let wire = known?.wireColor ?? asker.slot.map(IdentityRoster.wire(slot:))
        self.init(
            face: asker.userId, name: known?.displayName ?? asker.name,
            avatarUrl: known?.avatarUrl ?? asker.avatarUrl, wireColor: wire ?? "")
    }

    var atFullStrength: RosterMember {
        RosterMember(face: userId, name: displayName, avatarUrl: avatarUrl, wireColor: wireColor)
    }
}

extension IdentityRoster {
    /// A colour string of the wire's shape that reads as this slot (`slot(forWireColor:)`).
    static func wire(slot: Int) -> String {
        "#00000" + String(slot, radix: 16, uppercase: true)
    }
}

/// Which of the catalog's lines an ask reads. A person is called by their whole name.
enum AskWords {
    static func name(_ name: String?) -> String {
        guard let name, !name.isEmpty else { return Copy.common.someone }
        return name
    }

    static func names(_ people: [RosterMember]) -> String { CopyList.names(people.map(\.displayName)) }

    static func label(number: Int, isAcross: Bool) -> String {
        Copy.solve.clueName(number: number, direction: CopyDirection(isAcross: isAcross).rawValue)
    }

    static func label(_ clue: ClueName) -> String {
        label(number: clue.number, isAcross: clue.direction == .across)
    }
}

extension ClueEntry {
    /// "36 Down".
    var spokenName: String { AskWords.label(number: number, isAcross: isAcross) }
    var ref: ClueName { ClueName(number: number, direction: isAcross ? .across : .down) }
}

extension ClueBook {
    func entry(_ ref: ClueName) -> ClueEntry? {
        (ref.direction == .across ? across : down).first { $0.number == ref.number }
    }
}
