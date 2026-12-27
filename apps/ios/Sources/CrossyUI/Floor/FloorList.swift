// A crew's floor on a phone that cannot draw one: the same puzzles as the list on the crew's page, the last solved
// first, each still the way into its room.

import CrossyCopy
import CrossyProtocol
import SwiftUI

struct FloorList: View {
    let tiles: [Int: CrewTile]
    let people: [CrewPerson]
    let onOpen: (CrewTile) -> Void
    @Environment(\.gridGround) private var ground

    var body: some View {
        List {
            Section(Copy.crews.page.together.title) {
                ForEach(Self.rows(tiles), id: \.number) { tile in
                    let row = CrewSolvedRow(game: tile.solved, people: people)
                    if tile.open {
                        Button { onOpen(tile) } label: { row }.buttonStyle(.plain)
                    } else {
                        row
                    }
                }
            }
            .listRowBackground(Color(rgb: ground.tokens.cell))
        }
        .scrollContentBackground(.hidden)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
    }

    static func rows(_ tiles: [Int: CrewTile]) -> [CrewTile] { tiles.values.sorted { $0.number > $1.number } }
}

extension CrewTile {
    /// The same puzzle as a crew's page has it.
    var solved: CrewPuzzleSolved { CrewPuzzleSolved(face: face, solve: solve, completedAt: completedAt, open: open) }
}
