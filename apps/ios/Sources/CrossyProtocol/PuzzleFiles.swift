// A puzzle file on the wire (PROTOCOL.md section 12, "Puzzle files"): what it is sent in, how large it may be, and
// the names of what was left out of it. Twin of packages/protocol/src/puzzle-files.ts. What is in the file is the
// server's alone to read (INV-6).

/// The `{format, document}` body of `POST /puzzles`.
public struct PuzzleDocument: Sendable, Equatable, Codable {
    /// The formats a person's own file can have.
    public enum Format: String, Sendable, Codable {
        /// `document` is standard base64 of the file's bytes.
        case puz
        /// `document` is the file's text.
        case ipuz
    }

    public let format: Format
    public let document: String

    public init(format: Format, document: String) {
        self.format = format
        self.document = document
    }

    /// The largest file the server reads, in bytes.
    public static let maxFileBytes = 1 << 20
}

/// What a file had that the puzzle does not, in the order the answer lists them (`PuzzleView.leftOut`).
public enum LeftOut: String, Sendable, CaseIterable {
    case letters, shades, areas, marks, gaps, numbers, pictures, sounds, explanations, difficulty, words
}
