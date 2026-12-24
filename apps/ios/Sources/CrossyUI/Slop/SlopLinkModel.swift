// Where somebody who opened a waiting room's link stands: what the link is, then what pressing the button came
// to (PROTOCOL.md section 12e, "The link"). The twin of apps/web/src/slop/LinkPage.tsx.

import CrossyProtocol
import Observation

@MainActor
@Observable
final class SlopLinkModel {
    enum Link: Equatable {
        case loading
        case open(SlopLinkView)
        case notFound
        /// Removed from the room. Known only once they press the button.
        case denied
        case failed(SlopFailure)
    }
    enum Destination: Equatable {
        case waitingRoom(String)
        case game(String)
    }

    private(set) var link = Link.loading
    private(set) var isJoining = false
    /// The last press came to nothing, for a reason that may pass.
    private(set) var problem: String?
    let token: SlopToken
    private let port: any SlopPort

    init(token: SlopToken, port: any SlopPort) {
        self.token = token
        self.port = port
    }

    func load() async {
        switch await port.linkView(token) {
        case .success(let view): link = .open(view)
        case .failure(let failure): link = failure.has(.slopLinkNotFound) ? .notFound : .failed(failure)
        }
    }

    /// One press, whatever the room has become since the link was read. Nil when it led nowhere.
    func join() async -> Destination? {
        guard !isJoining else { return nil }
        isJoining = true
        problem = nil
        defer { isJoining = false }
        switch await port.join(token) {
        case .success(.waitingRoom(let id)): return .waitingRoom(id)
        case .success(.game(let id)): return .game(id)
        case .failure(let failure) where failure.has(.slopOver): return await over(failure.puzzleId)
        case .failure(let failure):
            if failure.has(.denied) {
                link = .denied
            } else if failure.has(.slopLinkNotFound) {
                link = .notFound
            } else {
                problem = SlopWords.whyNot(failure)
            }
            return nil
        }
    }

    /// They have no seat in the finished room, which would show them the answers. A room of their own does not
    /// (INV-6). It takes a press that said so, or the page says what became of the puzzle.
    private func over(_ puzzleId: String?) async -> Destination? {
        guard let puzzleId, case .open(let view) = link, view.state == .solved else {
            await load()
            return nil
        }
        switch await port.startGame(puzzleId: puzzleId) {
        case .success(let gameId): return .game(gameId)
        case .failure(let failure):
            problem = SlopWords.whyNot(failure)
            return nil
        }
    }
}
