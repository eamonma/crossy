// Whose squares the finished board lights (design/post-game/PERSONALITIES.md, Where they show). One
// person's at a time, in their colour at more than half strength, every other white square stepped
// back, letter and all. The titles' tiles step back with them, but for the ones that person earned on
// squares they placed; the animals stand on black squares and stay. Pure: the board draws it
// (EndgameStageCanvas, EndgameTitlesRest).

import CrossyDesign
import SwiftUI

/// What the reader has pressed. Just after the ceremony, before any press, their own are lit.
struct PersonalityPress: Equatable, Sendable {
    enum Chosen: Equatable, Sendable { case untouched, nobody, person(String) }

    private(set) var chosen = Chosen.untouched
    /// Everyone's sentence has been opened.
    var isOpen = false

    /// Whoever is lit. `live`: this phone saw the finish land.
    func lit(live: Bool, mine: String?) -> String? {
        switch chosen {
        case .untouched: return live ? mine : nil
        case .nobody: return nil
        case .person(let id): return id
        }
    }

    mutating func press(_ userId: String, lit: String?) {
        chosen = lit == userId ? .nobody : .person(userId)
    }

    /// Somebody's place round the board is pressed (Around/): the same light as their part of the sentence.
    mutating func light(_ userId: String) { chosen = .person(userId) }

    /// The board leaves its rest: a play, a step, a drag or a word takes the light off it.
    mutating func release() { chosen = .nobody }
}

/// One person's squares, lit in their colour.
struct PersonalityLight: Equatable, Sendable {
    let userId: String
    let color: CrossyDesign.RGBColor
    let cells: Set<Int>

    init(userId: String, color: CrossyDesign.RGBColor, cells: Set<Int>) {
        self.userId = userId
        self.color = color
        self.cells = cells
    }

    /// Nil with nobody pressed, or while nobody's squares are known (the analysis on its way).
    init?(userId: String?, owners: [Int: String], color: @autoclosure () -> CrossyDesign.RGBColor) {
        guard let userId else { return nil }
        let cells = Set(owners.filter { $0.value == userId }.keys)
        guard !cells.isEmpty else { return nil }
        self.init(userId: userId, color: color(), cells: cells)
    }

    /// The titles' glazed squares while `light` is up: the ones that person earned among the squares
    /// they placed, each in their colour alone, since a lit square says who and nothing else.
    static func glazes(_ glazes: [Int: [String]], light: PersonalityLight?) -> [Int: [String]] {
        guard let light else { return glazes }
        return glazes.filter { light.cells.contains($0.key) && $0.value.contains(light.userId) }
            .mapValues { _ in [light.userId] }
    }

    /// The share of its colour a square nobody has pressed keeps, and its letter's ink.
    static let restWash = 0.07
    static let restInk = 0.5
    /// The board changes from one person to another over this.
    static let fade = 0.25
}

/// A person's colour on a square of the board and on their part of the sentence, and the ink on it.
/// By day it is a wash under the room's ink; the night's identity colours are light, so by night it is
/// near solid under a dark one.
struct PersonalityPaint: Equatable {
    let fill: CrossyDesign.RGBColor
    let ink: CrossyDesign.RGBColor

    static func wash(_ ground: GridGround) -> Double { ground.isDark ? 0.88 : 0.58 }

    static func litInk(_ ground: GridGround) -> CrossyDesign.RGBColor {
        ground.isDark ? Ground.studio.ink : ground.tokens.ink
    }

    init(_ color: CrossyDesign.RGBColor, lit: Bool, on ground: GridGround) {
        fill = ground.board.cell.mixed(
            toward: color, amount: lit ? Self.wash(ground) : StageModule.washAlpha)
        ink = lit ? Self.litInk(ground) : ground.tokens.ink
    }
}

/// What everyone was like, as a finished room's page holds it: what is said, and what is pressed. The
/// surface keeps the one state; the forms press it and the boards read it.
struct PersonalitiesRoom {
    let told: PersonalitiesTold
    @Binding var press: PersonalityPress
    let live: Bool

    var lit: String? { press.lit(live: live, mine: told.mine?.userId) }
    var isOpen: Bool { told.shows(open: press.isOpen) }
    /// Everyone's sentence stands and can be put away.
    var closes: Bool { press.isOpen && told.mine != nil }

    /// A press on the words. What a screen reader should hear of it, if anything.
    @MainActor @discardableResult
    func pressed(_ target: PersonalityTarget.Kind, nameOf: (String) -> String?) -> String? {
        switch target {
        case .everyone:
            press.isOpen.toggle()
            return nil
        case .person(let id):
            let was = lit
            press.press(id, lit: was)
            guard was != id, let person = told.person(id) else { return nil }
            return person.line
        }
    }
}
