// A new crew before there is anything to keep. Pressing New crew opens its page with the reader alone at
// the table and sends nothing; the first thing worth keeping makes the crew: a name, its link, or a puzzle
// started with it (design/crews/ARCHITECTURE.md section 8). Those are on three pages, so what became of the
// crew is known here: going back to the page New crew opened finds the crew it turned into. The twin of
// apps/web/src/crews/newCrew.ts.

import CrossyProtocol
import Observation

@MainActor
@Observable
final class NewCrew {
    /// What the crew that is not made yet goes by, where a crew has its id.
    static let id = "new"

    private final class Asked {
        let name: String?
        let answer: Task<CrewsAnswer<Crew>, Never>

        init(name: String?, answer: Task<CrewsAnswer<Crew>, Never>) {
            self.name = name
            self.answer = answer
        }
    }

    @ObservationIgnored private var asked: Asked?
    /// The crew that the new one became, or nil while there is nothing to keep.
    private(set) var crew: Crew?

    /// The next new crew is another: New crew was pressed, or the last one was left.
    func forget() {
        asked = nil
        crew = nil
    }

    /// Make the crew, once however many things ask for it, and call it `name`.
    func keep(named name: String?, in crews: CrewsModel) async -> CrewsAnswer<Crew> {
        // Outlives the page that asked, so a crew made for somebody who has gone back is still in their lists.
        await Task { await kept(name, crews) }.value
    }

    private func kept(_ name: String?, _ crews: CrewsModel) async -> CrewsAnswer<Crew> {
        let mine =
            asked
            ?? Asked(name: name, answer: Task { await crews.makeCrew(MakeCrewRequest(name: name)).map(\.crew) })
        asked = mine
        var answer = await mine.answer.value
        guard case .success(let made) = answer else {
            if asked === mine { asked = nil }
            return answer
        }
        if asked === mine, crew == nil { crew = made }
        // Made a moment before by something that had no name for it.
        if let name, name != mine.name {
            answer = await crews.port.nameCrew(made.crewId, name)
            if asked === mine, case .success(let named) = answer { crew = named }
        }
        Task { await crews.reload() }
        return answer
    }
}
