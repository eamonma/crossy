// Letters put one by one where a text field has laid them, so that what is typed on the poster is cast as it is
// typed. A letter that keeps its line keeps still or moves with the caret; one whose line or size changes goes
// there in a tenth of a second; a new one is there at once, a little large, and settles.

#if os(iOS)
import Foundation

/// One letter and where it stands.
struct SlopStruck: Equatable {
    /// A capital, as it is cast.
    let letter: Character
    /// Its left end, on the line it stands on, in points on the screen.
    let pen: CGPoint
    let em: CGFloat
}

@MainActor
final class SlopStruckType {
    struct Letter {
        let letter: Character
        let glyph: SlopCast.Glyph
        var home: SIMD2<Float>
        var at: SIMD2<Float>
        var line: Float
        var homeEm: Float
        var em: Float
        var alpha: Float = 1
        var age: Float
        var isMoving = false
        /// Half as large again when it is struck.
        var scale: Float { age >= Self.landing ? 1 : 1 + 0.26 * pow(1 - age / Self.landing, 3) }
        static let landing: Float = 0.12
    }
    struct Group {
        let name: String
        var kind: SlopMetalKind
        var capHeight: Float
        var letters: [Letter]
        /// The band of the screen it shows in: what has scrolled out of the field is not over the field's edge.
        var clip: ClosedRange<Float>?
        /// Goes to its place more slowly, as a line does that crosses the poster.
        var flies = false

        func showing(_ one: Letter) -> Float {
            guard let clip else { return 1 }
            let half = one.em * 0.36
            let above = (one.at.y + half * 0.4 - clip.lowerBound) / half
            let below = (clip.upperBound - one.at.y + half * 0.4) / half
            return max(0, min(1, min(above, below)))
        }
    }
    private(set) var groups: [Group] = []
    var isBusy: Bool { groups.contains { $0.letters.contains { $0.isMoving || $0.age < Letter.landing } } }

    func strike(
        _ name: String, _ kind: SlopMetalKind, _ letters: [SlopStruck], flies: Bool, isStill: Bool,
        clip: ClosedRange<CGFloat>?, alpha: Float = 1
    ) {
        guard let cast = SlopPress.shared.cast(kind) else { return }
        let index = groups.firstIndex { $0.name == name }
        let was = index.map { groups[$0] }
        let old = was?.letters ?? []
        // The letters before what changed and the letters after are the same letters.
        var head = 0
        while head < min(old.count, letters.count), old[head].letter == letters[head].letter { head += 1 }
        var tail = 0
        while tail < min(old.count, letters.count) - head,
            old[old.count - 1 - tail].letter == letters[letters.count - 1 - tail].letter
        { tail += 1 }
        let isRecast = was.map { $0.kind != kind } ?? false
        var made: [Letter] = []
        made.reserveCapacity(letters.count)
        for (i, one) in letters.enumerated() {
            guard let glyph = cast.ready(one.letter) else { continue }
            let em = Float(one.em)
            let line = Float(one.pen.y)
            let home = SIMD2(
                Float(one.pen.x) - Float(SlopCast.pad / SlopCast.em) * em + glyph.width * em / 2,
                line - cast.capHeight * em - glyph.capTop * em + glyph.height * em / 2)
            let from: Letter? = i < head ? old[i] : i >= letters.count - tail ? old[old.count - letters.count + i] : nil
            guard let from, !isStill, !isRecast else {
                made.append(
                    Letter(
                        letter: one.letter, glyph: glyph, home: home, at: home, line: line, homeEm: em, em: em,
                        age: isStill || isRecast ? Letter.landing : 0))
                continue
            }
            var next = Letter(
                letter: one.letter, glyph: glyph, home: home, at: from.at, line: line, homeEm: em, em: from.em,
                age: from.age)
            next.isMoving = from.isMoving
            if from.line == line, from.homeEm == em, !flies {
                // Along its own line it moves as the caret does: with the key.
                next.at += home - from.home
            } else if from.home != home || from.homeEm != em {
                // Somebody typing fast does not wait for letters on their way: these are there at once.
                if from.isMoving, !flies { Self.land(&next) } else { next.isMoving = true }
            }
            made.append(next)
        }
        for i in made.indices { made[i].alpha = alpha }
        let group = Group(
            name: name, kind: kind, capHeight: cast.capHeight, letters: made,
            clip: clip.map { Float($0.lowerBound)...Float($0.upperBound) }, flies: flies)
        if let index { groups[index] = group } else { groups.append(group) }
    }

    /// Straight to their places, as when the field is scrolled under a finger.
    func settle(_ name: String) {
        guard let g = groups.firstIndex(where: { $0.name == name }) else { return }
        for i in groups[g].letters.indices { Self.land(&groups[g].letters[i]) }
    }
    private static func land(_ letter: inout Letter) {
        letter.at = letter.home
        letter.em = letter.homeEm
        letter.isMoving = false
    }

    func step(_ dt: Float, isStill: Bool) {
        for g in groups.indices {
            let share = 1 - exp(-dt * (groups[g].flies ? 13 : 38))
            for i in groups[g].letters.indices {
                groups[g].letters[i].age += dt
                guard groups[g].letters[i].isMoving else { continue }
                let off = groups[g].letters[i].home - groups[g].letters[i].at
                let grow = groups[g].letters[i].homeEm - groups[g].letters[i].em
                if isStill || (abs(off.x) + abs(off.y) < 0.2 && abs(grow) < 0.1) {
                    Self.land(&groups[g].letters[i])
                } else {
                    groups[g].letters[i].at += off * share
                    groups[g].letters[i].em += grow * share
                }
            }
        }
    }
}
#endif
