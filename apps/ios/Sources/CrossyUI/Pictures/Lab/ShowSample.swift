// The website's lab puzzles that end with a show (debug builds only), to look at and listen to on a phone and to test
// with: Slop wrote each and staged how it ends. Nothing that people solve on reads this. Open the list on a phone with
// the link crossy://debug?boardPictures=1.

#if DEBUG
    import CrossyBoards
    import CrossyProtocol
    import Foundation

    public struct ShowSample: EndingSample, Identifiable {
        private struct File: Decodable {
            let title: String
            let rows: [String]
            let across: [String: String]
            let down: [String: String]
        }

        /// The name it has in the file.
        public let rawValue: String
        public let title: String
        public let lines: [String]
        public let clues: (across: [Int: String], down: [Int: String])
        private let show: SentJSON

        public var id: String { rawValue }

        public static let all: [ShowSample] = {
            let data = Data(ShowFiles.all.utf8)
            guard let files = try? JSONDecoder().decode([String: File].self, from: data), let sent = SentJSON(data)
            else { return [] }
            return files.keys.sorted().compactMap { name in
                guard let file = files[name], let show = sent[name]?["show"] else { return nil }
                return ShowSample(name, file, show)
            }
        }()

        private init(_ name: String, _ file: File, _ show: SentJSON) {
            func numbered(_ clues: [String: String]) -> [Int: String] {
                clues.reduce(into: [:]) { all, clue in Int(clue.key).map { all[$0] = clue.value } }
            }
            (rawValue, title, lines, self.show) = (name, file.title, file.rows, show)
            clues = (numbered(file.across), numbered(file.down))
        }
        public init?(rawValue: String) {
            guard let one = Self.all.first(where: { $0.rawValue == rawValue }) else { return nil }
            self = one
        }

        /// The launch line the room opens with: with one letter to go, or solved by others before you came.
        public func arguments(solved: Bool) -> [String] { EndingSamples.arguments(rawValue, solved: solved) }

        public var art: SentJSON? { nil }
        public func picture(_ hash: String) -> Data? { nil }
        public var ending: Data {
            (try? JSONEncoder().encode(Written.object([("art", .array([])), ("show", show)]))) ?? Data()
        }
    }
#endif
