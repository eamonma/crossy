// Why a puzzle file was not added, and the one plain sentence for it: the website's sentences, in the same words
// (apps/web/src/newGame/refusals.ts). Never the code or the server's own prose.

import CrossyCopy
import CrossyProtocol

public enum FileRefusal: Error, Equatable, Sendable {
    /// The server's code and what the code carries (PROTOCOL.md section 12, "Puzzle files"). Nil is a code nobody
    /// here knows.
    case server(APIErrorCode?, clues: Int? = nil, kind: String? = nil)
    /// Nobody answered: the server, or whoever keeps the file for the phone.
    case offline
    /// The phone could not read the file.
    case unreadable
    /// No puzzle file, by the end of its name.
    case otherFormat(String)

    /// Sending the same file again may be answered otherwise: nothing was said about the file itself.
    var mayPass: Bool {
        switch self {
        case .offline, .server(nil, _, _), .server(.internalError, _, _), .server(.rateLimited, _, _),
            .server(.unauthorized, _, _):
            return true
        case .server, .unreadable, .otherFormat: return false
        }
    }

    /// The server's own limits, which two of the sentences name.
    private static let mostLettersInASquare = 10
    private static let widestGrid = 25

    var sentence: String {
        let file = Copy.create.file.self
        let error = Copy.create.error.self
        switch self {
        case .offline: return Copy.common.errors.network
        case .unreadable: return error.fileRead
        case .otherFormat(let end): return file.otherFormat(kind: end)
        case .server(let code, let clues, let kind):
            switch code {
            case .validation, .unknownFormat: return file.notAPuzzle
            case .fileTooBig: return file.tooBig
            case .fileDamaged:
                if let clues, clues > 0 { return file.cutShort(count: clues) }
                return file.damaged
            case .puzzleLocked: return file.locked
            case .solutionMissing: return file.noAnswers
            case .notACrossword: return file.otherKind(kind: kind ?? "")
            case .barredGrid: return file.barred
            case .cluesMismatch: return file.clues
            case .unsolvableCell: return error.unsolvableSquare
            case .rebusTooLong: return error.rebusTooLong(max: Self.mostLettersInASquare)
            case .oversizeGrid: return error.oversizeGrid(size: Self.widestGrid)
            case .ambiguousSolution: return error.ambiguousSolution
            case .degenerateGrid: return error.degenerateGrid
            case .diagramless: return error.diagramless
            case .fullAccountRequired: return error.fullAccountRequired
            case .unauthorized: return Copy.common.errors.unauthorized
            default: return error.notAdded
            }
        }
    }
}
