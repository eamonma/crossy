// Who is in the endgame (design/post-game/ENDGAME-SURFACE.md section 4): each person's name and
// identity colour on the room's ground, as every form draws them.

import CrossyDesign
import CrossyProtocol
import SwiftUI

/// A person's colour on a ground: the roster's identity colour, by the wire colour the room holds
/// and the user id's own hash where the roster has no one. Equal when the roster, the ground and
/// plainness are, since every name and colour is read off those.
struct EndgamePeople: Equatable {
    let members: [EndgameMember]
    let ground: GridGround
    /// No one's colour: everyone in the ground's number ink (`plain`).
    let isPlain: Bool
    private let names: [String: String]
    private let colors: [String: CrossyDesign.RGBColor]

    init(members: [EndgameMember], ground: GridGround) {
        self.init(members: members, ground: ground, plain: false)
    }

    private init(members: [EndgameMember], ground: GridGround, plain: Bool) {
        self.members = members
        self.ground = ground
        self.isPlain = plain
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
        a.members == b.members && a.ground == b.ground && a.isPlain == b.isPlain
    }

    /// The same people with no one's colour: every name kept, everyone in the ground's number ink,
    /// the neutral Android draws someone unknown in. The quiet phone's page while the TV says the
    /// names (ENDGAME.md rulings 50 and 52).
    var plain: EndgamePeople { EndgamePeople(members: members, ground: ground, plain: true) }

    func name(_ userId: String) -> String? { names[userId] }

    func color(_ userId: String) -> CrossyDesign.RGBColor {
        if isPlain { return ground.tokens.number }
        return colors[userId]
            ?? ground.rosterColor(GridPresence.rosterColor(wireColor: "", userId: userId))
    }
}
