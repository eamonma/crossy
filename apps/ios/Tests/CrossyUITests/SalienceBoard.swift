// A busy made-up room for the salience tests (design/solve/SALIENCE.md): a square board fed
// through the store's own inbound path, friends standing about it, stickers on it, and the real
// CrossyGridView drawn to pixels. No network and no app.

import CrossyDesign
import CrossyStore
import SwiftUI
import XCTest

@testable import CrossyUI

@MainActor
struct SalienceBoard {
    let store: GameStore
    let puzzle: GridPuzzle
    let reactions: ReactionModel

    /// The room's people, you first. Roster colours, as the wire carries them.
    static let people: [(id: String, name: String, color: String)] = [
        ("ana", "Ana", "#7F77DD"), ("bee", "Bee", "#2B9C8F"), ("kit", "Kit", "#DE5722"),
        ("moe", "Moe", "#3D6BD6"), ("zoe", "Zoe", "#C2497D"),
    ]

    /// Blocks on every fifth square of every fifth row, so each row and column of the first four
    /// is one long word. `friends` are cursors, taken by the people after you in order.
    init(
        size: Int, friends: [GridSelection], stickers: [Int] = [],
        completed: Bool = false, blocks: Set<Int>? = nil, numbers: [Int: Int]? = nil,
        now: TimeInterval = Date().timeIntervalSinceReferenceDate
    ) {
        let blocks =
            blocks
            ?? Set((0..<(size * size)).filter { ($0 / size) % 5 == 4 && ($0 % size) % 5 == 4 })
        puzzle = GridPuzzle(
            rows: size, cols: size, blocks: blocks, circles: [size * 2 + 2],
            shadedCircles: [size * 2 + 3],
            numbers: numbers ?? Dictionary(uniqueKeysWithValues: (0..<size).map { ($0, $0 + 1) }))
        let playable = blocks
        let cursors = zip(Self.people.dropFirst(), friends)
        let store = GameStore()
        store.receive(
            .welcome(
                .init(
                    protocolVersion: 1,
                    selfIdentity: .init(userId: "ana", role: .solver),
                    board: .init(
                        seq: 400, status: completed ? .completed : .ongoing,
                        firstFillAt: "2026-07-07T19:02:11Z",
                        completedAt: completed ? "2026-07-07T19:32:11Z" : nil, abandonedAt: nil,
                        cells: (0..<(size * size)).map { cell in
                            let filled = !playable.contains(cell) && cell % 5 != 3
                            return .init(
                                v: filled
                                    ? String(UnicodeScalar(UInt8(65 + (cell * 7) % 26))) : nil,
                                by: filled ? Self.people[cell % 4].id : nil)
                        },
                        participants: Self.people.map {
                            .init(
                                userId: $0.id, displayName: $0.name, color: $0.color,
                                role: .solver, connected: true)
                        },
                        cursors: cursors.map { person, at in
                            .init(
                                userId: person.id, cell: at.cell,
                                direction: at.isAcross ? .across : .down)
                        },
                        recentCommandIds: [], stats: nil))))
        self.store = store
        let reactions = ReactionModel()
        for (index, cell) in stickers.enumerated() {
            reactions.receive(
                userId: Self.people[1 + index % 4].id, emoji: "🔥", cell: cell, at: now - 1.5)
        }
        self.reactions = reactions
    }

    func row(_ row: Int) -> Set<Int> {
        Set((0..<puzzle.cols).map { row * puzzle.cols + $0 }).subtracting(puzzle.blocks)
    }
}
