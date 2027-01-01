// A wide home with nothing in it yet: one empty table, and the three ways to begin. There is no list, because there is
// nothing to choose between.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

struct HomeFirstDay: View {
    let you: AccountIdentity?
    /// Nil for an account without crews.
    let onNewCrew: (() -> Void)?
    let onJoin: () -> Void
    let onNewGame: () -> Void
    @Environment(\.gridGround) private var ground

    /// The reader, in their own colour, and three places for the others in nobody's.
    private var chairs: [CrewChair] {
        let others = (0..<3).map {
            CrewChair(id: "\($0)", name: "", initial: "", avatarUrl: nil, slot: 0, stands: .asked, isAnyones: true)
        }
        guard let you else { return others }
        let name = PersonName.whole(you.displayName) ?? Copy.common.someone
        return [
            CrewChair(
                id: you.userId, name: Copy.crews.you, initial: PersonName.initial(of: name), avatarUrl: you.avatarUrl,
                slot: IdentityRoster.slot(for: you.userId), stands: .up)
        ] + others
    }

    var body: some View {
        HomeTable(chairs: chairs, you: you?.userId, showsNames: true) { _ in
            EmptyView()
        } words: {
            Text(verbatim: Copy.rooms.empty).font(.title3).foregroundStyle(Color(rgb: ground.tokens.ink))
            VStack(spacing: 12) {
                HomeButton(Copy.join.title, isMain: true, action: onJoin)
                HStack(spacing: 12) {
                    if let onNewCrew { HomeButton(Copy.crews.new, action: onNewCrew) }
                    HomeButton(Copy.shell.nav.newGame, action: onNewGame)
                }
            }
            .padding(.top, 20)
        }
    }
}
