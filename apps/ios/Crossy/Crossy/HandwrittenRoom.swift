//
//  HandwrittenRoom.swift
//  Crossy
//
//  A demo room whose letters were written by hand, by nobody (-demoHands): everything a hand on the board has to be
//  looked at with, and a board full of them beside the same one typed, to time.
//

import CrossyProtocol
import CrossyUI

extension DemoFixture {
    enum Handwriting: String {
        /// Typed and written together, with guesses among both and three letters marked wrong.
        case some
        /// Every square written, and the same board typed.
        case full, typed
    }

    static func requestedHandwriting(_ arguments: [String]) -> Handwriting? {
        guard let index = arguments.firstIndex(of: "-demoHands") else { return nil }
        return arguments.indices.contains(index + 1) ? Handwriting(rawValue: arguments[index + 1]) ?? .some : .some
    }

    /// The same welcome with its letters in hands. One open square is left open, so that nothing finishes the board, and
    /// a room that came with its own play keeps its letters and who wrote them.
    static func handwritten(
        _ welcome: WelcomeMessage, _ how: Handwriting, letters: [Int: String], isPlayed: Bool
    ) -> WelcomeMessage {
        let board = welcome.board
        let people = board.participants.map(\.userId)
        let last = letters.keys.max()
        let cells = board.cells.enumerated().map { cell, held -> Cell in
            guard let letter = letters[cell], isPlayed ? held.v != nil : cell != last else { return held }
            if how == .some, !isPlayed, cell % 5 == 3 { return held }
            let value = held.v ?? letter
            let isWritten = how == .full || (how == .some && cell % 3 != 1)
            return Cell(
                v: value, by: isPlayed ? held.by : people[cell / 2 % people.count],
                p: how == .some && !isPlayed && cell % 11 == 6,
                h: isWritten ? value.first.flatMap { MadeUpHand.text($0, seed: UInt64(cell % 9 + 1)) } : nil)
        }
        let wrong = how == .some && !isPlayed ? cells.indices.filter { cells[$0].v != nil && $0 % 13 == 2 }.prefix(6) : []
        return WelcomeMessage(
            protocolVersion: welcome.protocolVersion, selfIdentity: welcome.selfIdentity,
            board: Board(
                seq: board.seq, status: board.status, firstFillAt: board.firstFillAt, completedAt: board.completedAt,
                abandonedAt: board.abandonedAt, cells: cells, checkedWrongCells: Array(wrong), checkCount: wrong.isEmpty ? 0 : 1,
                participants: board.participants, cursors: board.cursors, recentCommandIds: [], stats: board.stats))
    }
}
