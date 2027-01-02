// What somebody has written on their pages, kept on this iPad and never sent: a file for each game of each account. The
// notes are guesses, so nobody else is shown them. They go when the person signs out, deletes their account, or the game
// leaves their list.

import CoreGraphics
import CrossyPen
import Foundation

public actor PageShelf {
    private let folder: URL
    /// The accounts whose pages have been asked for. A room that is still on its way out when somebody signs out keeps
    /// nothing after them.
    private var open: Set<String> = []

    public init(folder: URL) { self.folder = folder }

    /// The app's own. It is the person's writing, so it is not among what the system may clear.
    public init() { self.init(folder: URL.applicationSupportDirectory.appending(path: "Paper")) }

    func marks(game: String, account: String) -> [PageMark] {
        open.insert(account)
        guard let file = file(game, account), let data = try? Data(contentsOf: file),
            let page = try? JSONDecoder().decode(PageFile.self, from: data)
        else { return [] }
        return page.marks.compactMap(\.mark)
    }

    /// A page with nothing on it has no file.
    func keep(_ marks: [PageMark], game: String, account: String) {
        guard open.contains(account), let file = file(game, account) else { return }
        guard !marks.isEmpty else {
            try? FileManager.default.removeItem(at: file)
            return
        }
        guard let data = try? JSONEncoder().encode(PageFile(marks: marks.map(PageFile.Mark.init))) else { return }
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: file, options: .atomic)
    }

    /// Nobody is signed in, or their account is gone.
    public func forget() {
        open = []
        try? FileManager.default.removeItem(at: folder)
    }

    /// The whole of an account's list of games: a page of any other is a game they are out of.
    public func keepOnly(games: Set<String>, account: String) {
        guard let home = home(account) else { return }
        for file in (try? FileManager.default.contentsOfDirectory(at: home, includingPropertiesForKeys: nil)) ?? []
        where !games.contains(file.deletingPathExtension().lastPathComponent) {
            try? FileManager.default.removeItem(at: file)
        }
    }

    private func home(_ account: String) -> URL? { Self.isName(account) ? folder.appending(path: account) : nil }

    private func file(_ game: String, _ account: String) -> URL? {
        guard Self.isName(game) else { return nil }
        return home(account)?.appending(path: "\(game).json")
    }

    /// Ids come from outside, and one of these makes a path.
    private static func isName(_ id: String) -> Bool {
        !id.isEmpty && id.utf8.count <= 64
            && id.utf8.allSatisfy { (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) || $0 == 45 || $0 == 95 }
    }
}

/// The file. A mark this app cannot read is left out.
struct PageFile: Codable, Equatable {
    struct Mark: Codable, Equatable {
        var ring: String?
        var note: String?
        var large: Bool?
        var at: String?
        /// The page a note was last written on.
        var home: String?
        /// What a ring went round.
        var wide: Double?
        var high: Double?
        /// When each line began after the first, and its points: where, when and how hard.
        var lines: [[Double]]
    }

    var version = 1
    var marks: [Mark]
}

extension PageFile.Mark {
    init(_ mark: PageMark) {
        func short(_ number: Double, _ places: Double) -> Double { (number * places).rounded() / places }
        let first = mark.strokes.first?.began ?? 0
        home = mark.home
        lines = mark.strokes.map { stroke in
            [short(stroke.began - first, 100)]
                + Self.thinned(stroke.points).flatMap {
                    [short($0.x, 10), short($0.y, 10), short($0.time, 100), short($0.force, 100)]
                }
        }
        switch mark.place {
        case .ring(let clue, let isLarge, let size):
            (ring, large) = (clue, isLarge ? true : nil)
            (wide, high) = (short(Double(size.width), 10), short(Double(size.height), 10))
        case .note(let clue, let isLarge, let side):
            (note, large, at) = (clue, isLarge ? true : nil, side.rawValue)
        case .board: break
        }
    }

    /// A pen is heard four times as often as its line needs.
    static func thinned(_ points: [PenPoint]) -> [PenPoint] {
        guard let first = points.first, let end = points.last else { return [] }
        var kept = [first]
        for point in points.dropFirst().dropLast() {
            let before = kept[kept.count - 1]
            if hypot(point.x - before.x, point.y - before.y) >= 1.2 { kept.append(point) }
        }
        return points.count > 1 ? kept + [end] : kept
    }

    var mark: PageMark? {
        let strokes = lines.compactMap { line -> PenStroke? in
            guard let began = line.first, line.count > 4, line.count % 4 == 1, line.allSatisfy(\.isFinite) else { return nil }
            return PenStroke(
                began: began,
                points: stride(from: 1, to: line.count, by: 4).map {
                    PenPoint(x: line[$0], y: line[$0 + 1], time: line[$0 + 2], force: line[$0 + 3])
                })
        }
        guard !strokes.isEmpty else { return nil }
        if let ring, let wide, let high {
            return PageMark(
                .ring(clue: ring, isLarge: large == true, around: CGSize(width: wide, height: high)), strokes)
        }
        if let note {
            guard let side = at.flatMap(PageMark.Side.init) else { return nil }
            return PageMark(.note(clue: note, isLarge: large == true, at: side), strokes, home: home)
        }
        return PageMark(.board, strokes, home: home)
    }
}
