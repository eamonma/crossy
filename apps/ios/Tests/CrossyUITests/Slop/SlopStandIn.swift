import CrossyProtocol
import Foundation

@testable import CrossyUI

/// A server for Slop's tests: it answers what the test set, and keeps what it was asked. On the main actor with
/// the models, so letting the main actor run lets every answer land.
@MainActor
final class SlopStandIn: SlopPort {
    private(set) var calls: [String] = []
    var asked: [AskSlopRequest] = []

    var standing: SlopAnswer<SlopAsking> = .success(SlopAsking(can: true))
    var asks: SlopAnswer<SlopWait> = .failure(SlopFailure(.offline))
    var room: SlopAnswer<SlopWaitAnswer> = .failure(SlopFailure(.offline))
    var stopped: SlopAnswer<SlopWait> = .failure(SlopFailure(.offline))
    var kept: SlopAnswer<Void> = .success(())
    var link: SlopAnswer<SlopLinkView> = .failure(SlopFailure(.offline))
    var joined: SlopAnswer<JoinedSlop> = .failure(SlopFailure(.offline))
    var game: SlopAnswer<String> = .success("game")
    /// Runs before `GET /slop/rooms/{id}` or a square answers, to do something meanwhile.
    var before: (String) async -> Void = { _ in }

    func asking() async -> SlopAnswer<SlopAsking> { note("asking", standing) }
    func ask(_ request: AskSlopRequest, in roomId: String?) async -> SlopAnswer<SlopWait> {
        asked.append(request)
        return note("ask \(roomId ?? "new")", asks)
    }
    func wait(_ roomId: String, tag: String?) async -> SlopAnswer<SlopWaitAnswer> {
        let answer = note("wait \(roomId) \(tag ?? "-")", room)
        await before("wait")
        return answer
    }
    func start(at cell: Int, in roomId: String) async -> SlopAnswer<Void> {
        calls.append("start \(cell)")
        await before("start")
        return .success(())
    }
    func stop(in roomId: String) async -> SlopAnswer<SlopWait> { note("stop", stopped) }
    func keepWords(_ on: Bool, of askId: String) async -> SlopAnswer<Void> {
        calls.append("keep \(on) \(askId)")
        return kept
    }
    func linkView(_ token: SlopToken) async -> SlopAnswer<SlopLinkView> { note("link", link) }
    func join(_ token: SlopToken) async -> SlopAnswer<JoinedSlop> { note("join", joined) }
    func startGame(puzzleId: String) async -> SlopAnswer<String> { note("game \(puzzleId)", game) }

    private func note<T>(_ call: String, _ answer: SlopAnswer<T>) -> SlopAnswer<T> {
        calls.append(call)
        return answer
    }
    func forgetCalls() { calls = [] }
}

enum SlopMade {
    static let mask = [
        "....#....", "....#....", "....#....", "........#", "###...###", "#........", "....#....", "....#....", "....#....",
    ]
    static let token = "AbCdEfGhIjKlMnOpQrSt_-"

    static func wait(
        _ state: SlopState = .words, host: String = "mara", ask change: (inout SlopAsk) -> Void = { _ in }, gameId: String? = nil,
        id: String = "a1"
    ) -> SlopWait {
        var ask = SlopAsk(askId: id, state: state, words: "a pigeon's five year plan")
        change(&ask)
        return SlopWait(
            waitingRoomId: "w1", link: "https://crossy.party/slop/\(token)", host: host,
            people: [SlopPerson(userId: "mara", name: "Mara Voss"), SlopPerson(userId: "ivo", name: "Ivo")], ask: ask,
            gameId: gameId)
    }
    static func settled(_ state: SlopState = .clues, gameId: String? = nil) -> SlopWait {
        wait(state, ask: {
            $0.title = "Coo d'État"
            $0.mask = mask
            $0.entries = 30
        }, gameId: gameId)
    }
}
