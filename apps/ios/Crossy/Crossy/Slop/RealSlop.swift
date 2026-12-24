//
//  RealSlop.swift
//  Crossy
//
//  Slop's port over the section 12e routes: mapping and error digestion only, as RealCrews is. The client owns
//  the wire, CrossyUI the screens and what they say.
//

import CrossyAPI
import CrossyProtocol
import CrossyUI
import Foundation

struct RealSlop: SlopPort {
    let api: CrossyAPIClient

    private func ask<T>(_ call: () async throws -> T) async -> SlopAnswer<T> {
        do {
            return .success(try await call())
        } catch {
            return .failure(SlopFailure(digesting: error))
        }
    }

    func asking() async -> SlopAnswer<SlopAsking> { await ask { try await api.slopAsking() } }
    func ask(_ request: AskSlopRequest, in roomId: String?) async -> SlopAnswer<SlopWait> {
        await ask {
            if let roomId { return try await api.askSlop(request, in: roomId) }
            return try await api.askSlop(request)
        }
    }
    func wait(_ roomId: String, tag: String?) async -> SlopAnswer<SlopWaitAnswer> {
        await ask {
            switch try await api.slopWait(roomId, ifNoneMatch: tag) {
            case .wait(let wait, let tag): return .wait(wait, tag: tag)
            case .unchanged: return .unchanged
            }
        }
    }
    func start(at cell: Int, in roomId: String) async -> SlopAnswer<Void> {
        await ask { try await api.startSlop(at: cell, in: roomId) }
    }
    func stop(in roomId: String) async -> SlopAnswer<SlopWait> { await ask { try await api.stopSlop(in: roomId) } }
    func keepWords(_ on: Bool, of askId: String) async -> SlopAnswer<Void> {
        await ask { try await api.keepSlopWords(on, of: askId) }
    }
    func linkView(_ token: SlopToken) async -> SlopAnswer<SlopLinkView> {
        await ask { try await api.slopLinkView(token) }
    }
    func join(_ token: SlopToken) async -> SlopAnswer<JoinedSlop> { await ask { try await api.joinSlop(token) } }
    func startGame(puzzleId: String) async -> SlopAnswer<String> {
        await ask { try await api.createGame(CreateGameRequest(puzzleId: puzzleId)).gameId }
    }
}

extension SlopFailure {
    /// CrossyAPIError to the screens' shape: a code first, since some a screen knows are the server saying "not
    /// now", then what the status alone says.
    init(digesting error: any Error) {
        guard let error = error as? CrossyAPIError else {
            self.init(.unknown)
            return
        }
        switch error {
        case .rateLimited(_, let envelope): self.init(envelope, or: .often)
        case .tokenUnavailable, .api(401, _): self.init(.signedOut)
        case .transport: self.init(.offline)
        case .api(let status, let envelope):
            self.init(envelope, or: status >= 500 ? .offline : status == 404 ? .notOpen : .unknown)
        // A route that is not there answers without the envelope: the account lacks the feature.
        case .invalidResponse(404?): self.init(.notOpen)
        case .invalidResponse(let status): self.init((status ?? 0) >= 500 ? .offline : .unknown)
        case .decodingFailed: self.init(.unknown)
        }
    }

    private init(_ envelope: APIErrorEnvelope, or why: Why) {
        guard let code = envelope.code, code != .internalError, code != .rateLimited else {
            self.init(why)
            return
        }
        self.init(
            .code(code), waitingRoomId: envelope.waitingRoomId, puzzleId: envelope.puzzleId, no: envelope.no,
            nextAt: envelope.nextAt)
    }
}
