// Who is in the endgame (design/post-game/ENDGAME-SURFACE.md section 4): each person's name and
// identity colour on the room's ground, as every form draws them.

import CrossyDesign
import CrossyProtocol
import SwiftUI

/// A person's colour on a ground: the roster's identity colour, by the wire colour the room holds
/// and the user id's own hash where the roster has no one. Equal when the roster and the ground
/// are, since every name and colour is read off those two.
struct EndgamePeople: Equatable {
    let members: [EndgameMember]
    let ground: GridGround
    private let names: [String: String]
    private let colors: [String: CrossyDesign.RGBColor]

    init(members: [EndgameMember], ground: GridGround) {
        self.members = members
        self.ground = ground
        var names: [String: String] = [:]
        var colors: [String: CrossyDesign.RGBColor] = [:]
        for m in members {
            let name = m.name.trimmingCharacters(in: .whitespaces)
            if !name.isEmpty { names[m.userId] = name }
            colors[m.userId] = ground.rosterColor(
                GridPresence.rosterColor(wireColor: m.wireColor, userId: m.userId))
        }
        self.names = names
        self.colors = colors
    }

    static func == (a: EndgamePeople, b: EndgamePeople) -> Bool {
        a.members == b.members && a.ground == b.ground
    }

    func name(_ userId: String) -> String? { names[userId] }

    func color(_ userId: String) -> CrossyDesign.RGBColor {
        colors[userId]
            ?? ground.rosterColor(GridPresence.rosterColor(wireColor: "", userId: userId))
    }
}
