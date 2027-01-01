// Reading one capital with a reader of pages. A round letter that stands alone is a drawing to Apple's reader, and it says
// nothing of it. After an H it is writing. Each letter is read both ways, and where the two differ the nearer shape wins
// (LetterReading.settle).

import Foundation

public struct TwiceReader: LetterReader {
    private let pages: any PageReader
    private let own: any OwnLetters

    public init(_ pages: any PageReader, own: any OwnLetters = NoOwnLetters()) { (self.pages, self.own) = (pages, own) }

    public func read(_ letter: [PenStroke]) async -> LetterReading {
        let first = await pages.read(LetterSheet.afterAnH.page(letter))
        let second = await pages.read(LetterSheet.alone.page(letter))
        let shape = LetterShape(letter)
        return LetterReading.settle(
            LetterSheet.afterAnH.letter(in: first), LetterSheet.alone.letter(in: second),
            far: { shape.distance(to: $0, in: own) })
    }
}

/// By shape alone, and never sure: for when a reader has not answered.
public struct ShapeReader: LetterReader {
    private let own: any OwnLetters

    public init(own: any OwnLetters = NoOwnLetters()) { self.own = own }

    public func read(_ letter: [PenStroke]) async -> LetterReading {
        let shape = LetterShape(letter)
        return LetterReading.settle(nil, nil, far: { shape.distance(to: $0, in: own) })
    }
}

/// A reader that is waited for only so long, and then another. A letter never stands on the board unread without end.
public struct ReaderInTime: LetterReader {
    private let reader: any LetterReader
    private let other: any LetterReader
    private let limit: Duration

    public init(_ reader: any LetterReader, or other: any LetterReader, after limit: Duration = .seconds(2)) {
        (self.reader, self.other, self.limit) = (reader, other, limit)
    }

    private actor First {
        private var waiting: CheckedContinuation<LetterReading, Never>?
        init(_ waiting: CheckedContinuation<LetterReading, Never>) { self.waiting = waiting }
        var isAnswered: Bool { waiting == nil }
        func answer(_ reading: LetterReading) {
            waiting?.resume(returning: reading)
            waiting = nil
        }
    }

    public func read(_ letter: [PenStroke]) async -> LetterReading {
        await withCheckedContinuation { waiting in
            let first = First(waiting)
            let late = Task {
                try? await Task.sleep(for: limit)
                guard await !first.isAnswered else { return }
                await first.answer(other.read(letter))
            }
            Task {
                await first.answer(reader.read(letter))
                late.cancel()
            }
        }
    }
}

/// How one letter is laid out on a sheet for a reader of pages, and what its answer comes to.
enum LetterSheet {
    case afterAnH, alone

    /// What the side of a square comes to on paper, in points.
    private static let paper = 18.0

    func page(_ letter: [PenStroke]) -> [PenStroke] {
        let corner = 72.0
        var all: [PenStroke] = []
        func put(_ strokes: [PenStroke], at place: Double) {
            let start = (all.last?.ended ?? -0.4) + 0.4
            let first = strokes.first?.began ?? 0
            all += strokes.moved(by: corner + place * Self.paper * 0.85, corner, scale: Self.paper).map {
                PenStroke(began: $0.began - first + start, points: $0.points)
            }
        }
        if self == .afterAnH { put(MadeUpLetters.letter("H", seed: 9, untidy: 0.2), at: 0) }
        put(letter, at: self == .afterAnH ? 1 : 0)
        return all
    }

    /// The capital in what the reader said, knowing that it can only be one.
    func letter(in said: String?) -> Character? {
        var heard = (said ?? "").filter { !$0.isWhitespace }
        if self == .afterAnH {
            guard heard.count > 1 else { return nil }
            heard.removeFirst()
        }
        return heard.count == 1 ? heard.first.flatMap(Self.capital) : nil
    }

    /// The capital that a mark has to be if it is one. By its bytes, and no language's rules (INV-1).
    static func capital(_ mark: Character) -> Character? {
        if let known = alike[mark] { return known }
        // An accent comes apart from its letter.
        guard let plain = String(mark).decomposedStringWithCanonicalMapping.unicodeScalars.first else { return nil }
        switch plain.value {
        case 65...90: return Character(plain)
        case 97...122: return Unicode.Scalar(plain.value - 32).map { Character($0) }
        default: return nil
        }
    }

    private static let alike: [Character: Character] = [
        "0": "O", "1": "I", "l": "I", "|": "I", "!": "I", "/": "I", "'": "I", "2": "Z", "3": "B", "4": "A", "5": "S",
        "6": "G", "7": "T", "8": "B", "9": "G", "(": "C", "<": "C", "+": "T", "$": "S", "€": "E", "Ø": "O", "°": "O",
    ]
}
