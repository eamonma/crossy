// A puzzle file on its way to the server. The kind of file is all that is read here, from how the file begins: the
// answers are in it, and the server alone reads those (INV-6). A file's name decides only what somebody is told of
// a file nothing is recognised in. The twin of apps/web/src/newGame/files.ts.

import CrossyProtocol
import Foundation

public struct PuzzleFile: Codable, Equatable, Sendable {
    public let name: String
    let bytes: Data

    public init(name: String, bytes: Data) {
        self.name = name
        self.bytes = bytes
    }

    /// The body for `POST /puzzles`, or why there is none.
    func body() async -> Result<Data, FileRefusal> {
        if end == ".puz" || bytes.prefix(Self.head).range(of: Self.puzMagic) != nil {
            return written(.puz, bytes.base64EncodedString())
        }
        let text = self.text
        if end == ".ipuz" || text.contains(Self.ipuzVersion) { return written(.ipuz, text) }
        // Any other JSON goes as it is, for the server to say what it makes of it.
        if text.prefixMatch(of: Self.jsonStart) != nil { return .success(Data(text.utf8)) }
        return .failure(end.isEmpty || end == ".json" ? .server(.validation) : .otherFormat(end))
    }

    private static let puzMagic = Data("ACROSS&DOWN\0".utf8)
    /// How much of a file is looked through for that.
    private static let head = 4_096
    private static var ipuzVersion: some RegexComponent { #/"version"\s*:\s*"https?:\\?/\\?/(?:www\.)?ipuz\.org/# }
    private static var jsonStart: some RegexComponent { #/\s*[{\[]/# }

    /// The end of the name, `.puz`, in small letters, or nothing where there is none.
    private var end: String {
        name.firstMatch(of: #/\.[A-Za-z0-9]{1,12}$/#).map { String($0.0).lowercased() } ?? ""
    }

    /// Without the mark some programs put before the first letter, which is no JSON.
    private var text: String {
        let mark = Data([0xEF, 0xBB, 0xBF])
        return String(decoding: bytes.starts(with: mark) ? bytes.dropFirst(mark.count) : bytes, as: UTF8.self)
    }

    private func written(_ format: PuzzleDocument.Format, _ document: String) -> Result<Data, FileRefusal> {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .withoutEscapingSlashes
        // Two strings always encode.
        return Result { try encoder.encode(PuzzleDocument(format: format, document: document)) }
            .mapError { _ in .unreadable }
    }
}
