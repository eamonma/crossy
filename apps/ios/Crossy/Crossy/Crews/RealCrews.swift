//
//  RealCrews.swift
//  Crossy
//
//  The crews screens' port over the section 12d routes: mapping and error digestion only, as RealRooms
//  is. The client owns the wire, CrossyUI the screens and what they say.
//

import CrossyAPI
import CrossyCrews
import CrossyProtocol
import CrossyUI
import Foundation

struct RealCrews: CrewsPort {
    let api: CrossyAPIClient

    private func ask<T>(_ call: () async throws -> T) async -> CrewsAnswer<T> {
        do {
            return .success(try await call())
        } catch {
            return .failure(CrewsFailure(digesting: error))
        }
    }

    func crews() async -> CrewsAnswer<[Crew]> { await ask { try await api.crews() } }
    func crew(_ crewId: String) async -> CrewsAnswer<CrewPage> { await ask { try await api.crew(crewId) } }
    func crewGames(_ crewId: String, before: String) async -> CrewsAnswer<CrewGames> {
        await ask { try await api.crewGames(crewId, before: before) }
    }
    func crewTiles(_ crewId: String, before: Int?) async -> CrewsAnswer<CrewTiles> {
        await ask { try await api.crewTiles(crewId, before: before) }
    }
    func makeCrew(_ body: MakeCrewRequest) async -> CrewsAnswer<CrewAndPuzzle> {
        await ask { try await api.makeCrew(body) }
    }
    func addPeople(to crewId: String, _ body: AddPeopleRequest) async -> CrewsAnswer<CrewAndPuzzle> {
        await ask { try await api.addPeople(to: crewId, body) }
    }
    func inviteCrew(_ crewId: String, to gameId: String) async -> CrewsAnswer<CrewAndPuzzle> {
        await ask { try await api.inviteCrew(crewId, to: gameId) }
    }
    func removePuzzle(_ gameId: String, from crewId: String) async -> CrewsAnswer<Void> {
        await ask { try await api.removePuzzle(gameId, from: crewId) }
    }
    func room(_ gameId: String) async -> CrewsAnswer<CrewRoom> {
        await ask { CrewRoom(try await api.game(gameId)) }
    }
    func nameCrew(_ crewId: String, _ name: String?) async -> CrewsAnswer<Crew> {
        await ask { try await api.nameCrew(crewId, name) }
    }
    func updateMe(_ crewId: String, _ body: CrewMeRequest) async -> CrewsAnswer<Void> {
        await ask { try await api.updateCrewMe(crewId, body) }
    }
    func leave(_ crewId: String) async -> CrewsAnswer<Void> { await ask { try await api.leaveCrew(crewId) } }
    func remove(_ userId: String, from crewId: String) async -> CrewsAnswer<Void> {
        await ask { try await api.removePerson(userId, from: crewId) }
    }
    func newLink(_ crewId: String) async -> CrewsAnswer<CrewLink> {
        await ask { try await api.newCrewLink(crewId) }
    }
    func joinPuzzle(_ gameId: String, of crewId: String) async -> CrewsAnswer<String> {
        await ask { try await api.joinCrewPuzzle(gameId, of: crewId).gameId }
    }
    func joinMaking(_ waitingRoomId: String, of crewId: String) async -> CrewsAnswer<JoinedSlop> {
        await ask { try await api.joinCrewSlop(waitingRoomId, of: crewId) }
    }
    func linkView(_ token: CrewToken) async -> CrewsAnswer<CrewLinkView> {
        await ask { try await api.crewLinkView(token) }
    }
    func joinCrew(_ token: CrewToken) async -> CrewsAnswer<String> {
        await ask { try await api.joinCrew(token: token) }
    }
    func invitations(tag: String?) async -> CrewsAnswer<InvitationsAnswer> {
        await ask {
            switch try await api.invitations(ifNoneMatch: tag) {
            case .list(let list, let tag): return .list(list, tag: tag)
            case .unchanged: return .unchanged
            }
        }
    }
    func joinInvitation(_ id: String) async -> CrewsAnswer<JoinedInvitation> {
        await ask { try await api.joinInvitation(id) }
    }
    func mark(_ id: String, _ mark: MarkInvitationRequest.Mark) async -> CrewsAnswer<Void> {
        await ask { try await api.markInvitation(id, mark) }
    }
    func startGame(puzzleId: String, crewId: String?) async -> CrewsAnswer<String> {
        await ask {
            try await api.createGame(CreateGameRequest(puzzleId: puzzleId, crewId: crewId)).gameId
        }
    }
}

extension CrewsFailure {
    /// CrossyAPIError to the screens' shape, as the web's `answersWith` digests a response: a code first,
    /// since some a screen knows are the server saying "not now", then what the status alone says.
    init(digesting error: any Error) {
        guard let error = error as? CrossyAPIError else {
            self.init(.unknown)
            return
        }
        switch error {
        case .rateLimited: self.init(.busy)
        case .tokenUnavailable, .api(401, _): self.init(.signedOut)
        case .transport: self.init(.offline)
        case .api(let status, let envelope):
            if let code = envelope.code, code != .internalError {
                self.init(.code(code), how: envelope.how, crewId: envelope.crewId)
            } else {
                self.init(status >= 500 ? .offline : status == 404 ? .notOpen : .unknown)
            }
        // A route that is not there answers without the envelope: the account lacks the feature.
        case .invalidResponse(404?): self.init(.notOpen)
        case .invalidResponse(let status): self.init((status ?? 0) >= 500 ? .offline : .unknown)
        case .decodingFailed: self.init(.unknown)
        }
    }
}
