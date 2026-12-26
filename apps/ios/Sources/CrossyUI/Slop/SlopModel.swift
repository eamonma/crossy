// Slop for the account that is signed in: whether it may ask, the way in on Puzzles, and the way back into a
// waiting room it is in. Nothing is asked of the server for an account that has no Slop and is in no waiting
// room.

import CrossyProtocol
import CrossySlop
import Foundation
import Observation

@MainActor
@Observable
public final class SlopModel {
    /// The account may ask for puzzles. Waiting, joining by the link and playing need no feature.
    public private(set) var isOn = false
    public private(set) var you = ""
    /// The waiting room Puzzles leads back into, watched while Puzzles is looked at.
    private(set) var making: SlopRoomModel?
    /// It was being made while its row was on the screen, and now it is a game.
    private(set) var ready: (gameId: String, title: String?)?
    /// Something is being made in `making`, or was when its row came up.
    @ObservationIgnored private var hasSeenIt = false

    /// A puzzle has been asked for, whatever came of asking: how many are left may have changed.
    @ObservationIgnored public var onAsked: () -> Void = {}

    @ObservationIgnored let port: any SlopPort
    @ObservationIgnored let lately: SlopLately

    public convenience init(port: any SlopPort) { self.init(port: port, lately: SlopLately()) }
    init(port: any SlopPort, lately: SlopLately) {
        self.port = port
        self.lately = lately
    }

    /// `GET /me` has answered.
    public func account(_ userId: String, features: [String]) {
        if userId != you { drop() }
        you = userId
        isOn = features.contains(AccountFeature.slop)
    }
    /// Signed in, and `GET /me` has not answered yet.
    public func expect(_ userId: String) { if you.isEmpty { you = userId } }
    /// Signed out.
    public func forget() {
        drop()
        lately.clear()
        you = ""
        isOn = false
    }
    private func drop() {
        making = nil
        ready = nil
        hasSeenIt = false
    }

    public func room(_ roomId: String) -> SlopRoomModel {
        SlopRoomModel(roomId: roomId, you: you, port: port, lately: lately, onAsked: onAsked)
    }

    // MARK: Asking

    /// Ask, and say where the waiting room is. Somebody whose puzzle is being made already is taken to that.
    func ask(_ request: AskSlopRequest) async -> Result<String, SlopFailure> {
        defer { onAsked() }
        switch await port.ask(request, in: nil) {
        case .success(let wait):
            remember(wait)
            return .success(wait.waitingRoomId)
        case .failure(let failure):
            if failure.has(.slopRunning) {
                return failure.waitingRoomId.map(Result.success) ?? .failure(SlopFailure(.unknown))
            }
            return .failure(failure)
        }
    }
    private func remember(_ wait: SlopWait) {
        guard let token = SlopToken(link: wait.link) else { return }
        lately.remember(SlopLatelyRoom(roomId: wait.waitingRoomId, token: token.value, mine: wait.host == you), for: you)
    }

    /// The waiting room this person's own puzzle is being made in, if this phone knows of one.
    func running() async -> String? {
        for room in lately.rooms(of: you) where room.mine {
            switch await port.wait(room.roomId, tag: nil) {
            case .success(.wait(let wait, _)):
                if wait.gameId != nil {
                    lately.forget(room.roomId, for: you)
                } else if !WaitScreen(wait, you: you).line.isOver {
                    return room.roomId
                }
            case .success(.unchanged): break
            case .failure(let failure): if failure.has(.slopNotFound) { lately.forget(room.roomId, for: you) }
            }
        }
        return nil
    }

    // MARK: The row on Puzzles

    /// There is something to draw on Puzzles: a way in for whoever may ask, and a way back for whoever waits.
    var hasRow: Bool { isOn || making != nil || ready != nil }

    /// The news on the row while a puzzle is being made: one headline for as long as its step lasts.
    var headline: String? {
        guard ready == nil, let making, let wait = making.wait else { return nil }
        return SlopNews.headline(SlopSuit(making.line), SlopDeal.seed(wait.ask.askId))
    }

    /// Puzzles is being looked at. Runs until it is not.
    func watch() async {
        while !Task.isCancelled {
            guard let room = lately.rooms(of: you).first else {
                making = nil
                return
            }
            let model = making?.roomId == room.roomId ? making! : self.room(room.roomId)
            while !Task.isCancelled {
                await model.look()
                guard !Task.isCancelled else { return }
                if tell(model) { break }
                do { try await Task.sleep(for: SlopRoomModel.every) } catch { return }
            }
        }
    }

    /// Takes in what a waiting room has become. True when there is nothing more to watch in it.
    func tell(_ model: SlopRoomModel) -> Bool {
        // Puzzles shows no patterns, so its line waits for none to be played.
        model.showLastPattern()
        if let gameId = model.gameId {
            // Finished while nobody was looking, it is among their rooms like any other.
            if hasSeenIt { ready = (gameId, model.wait?.ask.title) }
        } else if model.state != .gone, !model.line.isOver || hasSeenIt {
            if model.wait != nil {
                making = model
                hasSeenIt = true
                ready = nil
            }
            return false
        }
        lately.forget(model.roomId, for: you)
        making = nil
        hasSeenIt = false
        return true
    }
    /// The row that says a puzzle is ready has led somewhere.
    func opened() { ready = nil }
}
