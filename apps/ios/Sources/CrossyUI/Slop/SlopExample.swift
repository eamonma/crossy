// The example on an empty poster: something to type, faint and in the poster's own letters, in the room that is kept
// for the first letter. It is never in the field, so nothing can send it. Pure.

import CoreGraphics
import CrossyCopy
import CrossySlop

enum SlopExamples {
    /// The website's eleven, in its order (apps/web/src/slop/poster/examples.ts).
    static var all: [String] {
        let more = Copy.slop.ask.examples.self
        return [
            Copy.slop.ask.example, more.geese, more.sea, more.soup, more.knight, more.bottle, more.sofa, more.moth,
            more.dracula, more.viking, more.salmon,
        ]
    }
    /// One to a visit.
    static func words(_ visit: UInt32) -> String { SlopDeal.card(all, visit, 0) }

    /// What stands on the poster: nothing once there is a letter, and nothing for somebody who cannot ask.
    static func shown(_ visit: UInt32, words typed: String, isBlocked: Bool) -> String? {
        typed.isEmpty && !isBlocked ? SlopWords.typeset(words(visit)) : nil
    }

    /// What the field is called: a screen reader is told that these are not words already typed.
    static func label(_ label: String, example: String?, words: String) -> String {
        guard words.isEmpty, let example else { return label }
        return "\(label) \(Copy.slop.ask.exampleSaid(words: example))"
    }
}

extension SlopPoster {
    /// Between the letters of an example, in ems. They are faint, and without it the dark edge that keeps an I from
    /// its neighbours is too faint to. More than on the website, where they are larger.
    static let air: CGFloat = 0.08
    /// The room at the foot of an empty poster, for a first letter as large as it is set.
    static func low(_ field: CGSize) -> CGFloat { Room(field).most * line(.wide) }
}

/// An example as it stands in the field, in the field's own points.
struct SlopExample: Equatable {
    struct Letter: Equatable {
        /// A capital, as it is cast.
        let letter: Character
        /// Its left end, on the line it stands on.
        let pen: CGPoint
    }
    let setting: SlopPoster.Setting
    let letters: [Letter]
    /// Where the caret stands: before the first letter, as nothing is typed.
    let caret: CGRect

    /// `advance` is a character's width and `cap` how tall a capital is, in ems.
    init(
        _ words: String, in field: CGSize, advance: (SlopPoster.Face, Character) -> CGFloat, cap: (SlopPoster.Face) -> CGFloat
    ) {
        func airy(_ face: SlopPoster.Face, _ one: Character) -> CGFloat { advance(face, one) + SlopPoster.air }
        let low = SlopPoster.low(field)
        var room = SlopPoster.Room(field)
        // The caret has a place of its own at either side, so the rows are in the middle.
        let side: CGFloat = 8
        (room.wide, room.tall) = (field.width - side * 2, low - 4)
        room.least = min(room.least, 16)
        setting = SlopPoster.setting(words, in: room, advance: airy)
        let (face, em) = (setting.face, setting.em)
        let measure = SlopPoster.balanced(words, setting, in: room, advance: airy)
        let rows = SlopPoster.broken(words, setting, wide: measure, advance: airy)
        let (row, tall) = (SlopPoster.line(face) * em, cap(face) * em)
        let top = field.height - low + (low - row * CGFloat(rows.count)) / 2
        var letters: [Letter] = []
        for (i, text) in rows.enumerated() {
            // After its last letter there is no air.
            let wide = text.reduce(-SlopPoster.air) { $0 + airy(face, $1) } * em
            var x = (field.width - wide) / 2
            let foot = top + row * CGFloat(i) + (row + tall) / 2
            for one in text {
                if one != " " { letters.append(Letter(letter: SlopPoster.capital(one) ?? one, pen: CGPoint(x: x, y: foot))) }
                x += airy(face, one) * em
            }
        }
        self.letters = letters
        let bar = max(3, em * 0.055)
        let first = letters.first?.pen ?? CGPoint(x: field.width / 2, y: top + (row + tall) / 2)
        // Clear of the letter's dark edge.
        caret = CGRect(x: max(0, first.x - em * 0.075 - bar - 1), y: first.y - tall * 1.1, width: bar, height: tall * 1.2)
    }
}
