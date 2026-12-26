// Where somebody who opened a crew's link stands: what the link is, then what pressing Join came to
// (PROTOCOL.md section 12d, "The link"). The twin of apps/web/src/crews/useCrewLink.ts.

import CrossyCopy
import CrossyCrews
import CrossyProtocol
import Observation

@MainActor
@Observable
final class CrewLinkModel {
    enum Link: Equatable {
        case loading
        /// A place in the crew, or a full crew that may have a place of the reader's own.
        case open(CrewLinkView)
        case replaced
        case notFound
        /// Removed from this crew. Known only once they press Join.
        case denied
        case failed(CrewsFailure)
    }

    private(set) var link = Link.loading
    private(set) var isJoining = false
    /// The last press came to nothing, for a reason that may pass.
    private(set) var problem: String?
    let token: CrewToken
    private let crews: CrewsModel

    init(token: CrewToken, crews: CrewsModel) {
        self.token = token
        self.crews = crews
    }

    func load() async {
        link = .loading
        crews.comesBack(by: token)
        switch await crews.port.linkView(token) {
        case .success(let view): link = .open(view)
        case .failure(let failure): link = Self.settled(failure) ?? .failed(failure)
        }
    }

    /// Into the crew. Answers its id, also for somebody in it already.
    func join() async -> String? {
        isJoining = true
        problem = nil
        defer { isJoining = false }
        switch await crews.joinCrew(token) {
        case .success(let crewId): return crewId
        case .failure(let failure):
            if let settled = Self.settled(failure) {
                link = settled
            } else {
                problem = CrewWords.whyNot(failure)
                // Somebody took the last place while this was open.
                if failure.has(.crewFull), case .open(let view) = link {
                    link = .open(CrewLinkView(name: view.name, people: view.people, full: true))
                }
            }
            return nil
        }
    }

    /// An answer that settles what the link is, whichever call gave it.
    private static func settled(_ failure: CrewsFailure) -> Link? {
        switch failure.why {
        case .code(.crewLinkReplaced): return .replaced
        case .code(.crewLinkNotFound): return .notFound
        case .code(.denied): return .denied
        default: return nil
        }
    }

    // MARK: Words

    /// Who the crew is, to somebody looking in.
    static func line(_ view: CrewLinkView) -> String {
        let people = view.people.enumerated().map { NamedPerson(userId: "\($0)", name: $1.name) }
        let names = CrewWords.name(nil, people, you: nil)
        return view.name.map { Copy.crews.link.named(crew: $0, names: names) }
            ?? Copy.crews.link.unnamed(names: names, count: people.count)
    }

    /// The crew's chairs, with one in gold for the reader where there is one.
    static func chairs(_ view: CrewLinkView) -> [CrewChair] {
        let people = view.people.enumerated().map { index, person in
            let name = PersonName.whole(person.name) ?? Copy.common.someone
            return CrewChair(
                id: "\(index)", name: name, initial: PersonName.initial(of: name), avatarUrl: nil,
                slot: person.slot, stands: .up)
        }
        guard !view.full else { return people }
        return people + [
            CrewChair(
                id: you, name: Copy.crews.you, initial: "", avatarUrl: nil, slot: 0, stands: .yours)
        ]
    }

    static let you = "you"
}
