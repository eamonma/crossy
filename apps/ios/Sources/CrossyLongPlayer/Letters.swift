// The lettering cut into the back of a puzzle: one line for each stroke, as a pantograph engraves an instrument's
// panel. It is in no font, so it is one lettering on every platform (vectors/long-player/letters.json). Pure. The
// twin of packages/long-player/src/letters.ts.

import Foundation

/// Right, and down from where the letters stand.
public struct Spot: Equatable, Sendable {
    public let x: Double
    public let y: Double
    init(_ x: Double, _ y: Double) { (self.x, self.y) = (x, y) }
}
typealias Stroke = [Spot]
/// How wide words are in the phone's own face, in their own heights.
public typealias OwnWidth = @Sendable (String) -> Double

private struct Letter: Sendable {
    let wide: Double
    /// How open its left side and its right one are.
    let left: Double
    let right: Double
    let strokes: [Stroke]
}

/// Every letter there is, made once.
private let alphabet: [Unicode.Scalar: Letter] = {
    let all = LongPlayer.numbers.letters
    var made: [Unicode.Scalar: Letter] = [:]
    func of(_ said: String) -> Unicode.Scalar { said.unicodeScalars.first! }
    for (c, own) in all.cuts {
        let sides = own.sides.map { all.room[String($0)] ?? 0 }
        made[of(c)] = Letter(wide: own.wide, left: sides[0], right: sides[1], strokes: strokesOf(own.cut))
    }
    func with(_ base: Letter, _ more: [Stroke]) -> Letter {
        Letter(wide: base.wide, left: base.left, right: base.right, strokes: base.strokes + more)
    }
    for (c, parts) in all.crossed {
        made[of(c)] = with(made[of(parts[0])]!, strokesOf(parts[1]))
    }
    for (c, parts) in all.accented {
        let (base, mark) = (made[of(parts[0])]!, all.marks[parts[1]]!)
        let isTall = all.tall.of.unicodeScalars.contains(of(parts[0]))
        let up = !mark.under && isTall ? all.tall.by : 0
        let over = all.middle[parts[0]] ?? base.wide / 2
        made[of(c)] = with(base, strokesOf(mark.cut, over, -up))
    }
    return made
}()

private func strokesOf(_ cut: String, _ dx: Double = 0, _ dy: Double = 0) -> [Stroke] {
    let step = LongPlayer.numbers.letters.step
    var strokes: [Stroke] = []
    func goes(_ kind: Character, _ said: String) {
        let n = said.split(separator: " ").compactMap { Double($0) }
        switch kind {
        case "M": strokes.append([Spot(n[0] + dx, n[1] + dy)])
        case "L": strokes[strokes.count - 1].append(Spot(n[0] + dx, n[1] + dy))
        default:
            let (from, to) = (n[4], n[5])
            let steps = max(1, Int((abs(to - from) / step).rounded(.up)))
            for i in 0...steps {
                let t = (from + ((to - from) * Double(i)) / Double(steps)) * .pi / 180
                strokes[strokes.count - 1].append(Spot(n[0] + n[2] * cos(t) + dx, n[1] + n[3] * sin(t) + dy))
            }
        }
    }
    var (kind, said): (Character?, String) = (nil, "")
    for c in cut {
        guard "MLE".contains(c) else {
            said.append(c)
            continue
        }
        if let kind { goes(kind, said) }
        (kind, said) = (c, "")
    }
    if let kind { goes(kind, said) }
    return strokes
}

private func composed(_ words: String) -> String.UnicodeScalarView {
    words.precomposedStringWithCanonicalMapping.unicodeScalars
}

/// Every letter of these is there to be cut. Words with one that is not are drawn in the phone's own face.
func canCut(_ words: String) -> Bool { composed(words).allSatisfy { $0 == " " || alphabet[$0] != nil } }

/// Each letter and where it starts, 100 high.
private func set(_ words: String) -> (letters: [(letter: Letter, x: Double)], width: Double) {
    let all = LongPlayer.numbers.letters
    var letters: [(letter: Letter, x: Double)] = []
    var x = 0.0
    var last: (letter: Letter, c: Unicode.Scalar)?
    for c in composed(words) {
        guard c != " ", let letter = alphabet[c] else {
            x += all.space
            last = nil
            continue
        }
        if let last {
            var pair = String(Character(last.c))
            pair.unicodeScalars.append(c)
            x += last.letter.right + letter.left + (all.closer[pair] ?? 0)
        } else if !letters.isEmpty {
            x += all.unspaced
        }
        letters.append((letter, x))
        x += letter.wide
        last = (letter, c)
    }
    return (letters, x)
}

func widthOf(_ words: String, high: Double, own: OwnWidth) -> Double {
    canCut(words) ? set(words).width * high / 100 : own(words.precomposedStringWithCanonicalMapping) * high
}

/// The words, starting at 0 and standing on 0.
func cutWords(_ words: String, high: Double) -> (strokes: [Stroke], width: Double) {
    let k = high / 100
    let (letters, width) = set(words)
    let strokes = letters.flatMap { letter, x in
        letter.strokes.map { stroke in stroke.map { Spot(($0.x + x) * k, $0.y * k) } }
    }
    return (strokes, width * k)
}

/// Where words stand round a circle: `r` is where their feet are, and `at` their middle, in degrees.
public struct Round: Equatable, Hashable, Sendable {
    public let r: Double
    public let at: Double
    /// Under the middle, and upright all the same.
    public let foot: Bool
}
/// The circle such words are measured along, halfway up them or near it.
func measuredOn(_ on: Round, high: Double) -> Double {
    on.r + (on.foot ? -1 : 1) * high * LongPlayer.numbers.names.middle
}

/// The words round a circle about 0.
func cutRound(_ words: String, high: Double, _ round: Round) -> [Stroke] {
    let k = high / 100
    let (letters, width) = set(words)
    let on = measuredOn(round, high: high)
    let way: Double = round.foot ? -1 : 1
    return letters.flatMap { letter, x -> [Stroke] in
        let along = (x + letter.wide / 2 - width / 2) * k
        let turn = round.at * .pi / 180 + way * along / on
        let (c, s) = (cos(turn), sin(turn))
        return letter.strokes.map { stroke in
            stroke.map { spot in
                let right = (spot.x - letter.wide / 2) * k * way
                let out = round.r - spot.y * k * way
                return Spot(c * out - s * right, s * out + c * right)
            }
        }
    }
}

/// As much of the words as goes in, by width, and an ellipsis for the rest.
func fitWords(_ words: String, high: Double, room: Double, own: OwnWidth) -> String {
    if widthOf(words, high: high, own: own) <= room { return words }
    var all = Array(words.unicodeScalars)
    while all.count > 1 {
        all.removeLast()
        while all.last?.properties.isWhitespace == true { all.removeLast() }
        var less = String(String.UnicodeScalarView(all))
        less += "…"
        if widthOf(less, high: high, own: own) <= room { return less }
    }
    return "…"
}
