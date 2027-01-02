//
//  RealPuzzleFiles.swift
//  Crossy
//
//  Adding a puzzle from a file over POST /puzzles: error digestion only, as RealSlop is. The client owns the wire,
//  CrossyUI what is read, sent and said.
//

import CrossyAPI
import CrossyProtocol
import CrossyUI
import Foundation

struct RealPuzzleFiles: PuzzleFilesPort {
    let api: CrossyAPIClient

    func add(_ body: Data) async -> Result<PuzzleView, FileRefusal> {
        do {
            return .success(try await api.addPuzzle(body))
        } catch {
            return .failure(FileRefusal(digesting: error))
        }
    }
}

extension FileRefusal {
    init(digesting error: any Error) {
        switch error as? CrossyAPIError {
        case .api(_, let envelope), .rateLimited(_, let envelope):
            self = .server(envelope.code, clues: envelope.clues, kind: envelope.kind)
        case .transport: self = .offline
        case .tokenUnavailable: self = .server(.unauthorized)
        case .invalidResponse, .decodingFailed, nil: self = .server(nil)
        }
    }
}

/// The offline composition: every file is the first puzzle of FixturePuzzles, which is there already.
struct FixturePuzzleFiles: PuzzleFilesPort {
    func add(_ body: Data) async -> Result<PuzzleView, FileRefusal> {
        try? await Task.sleep(for: .milliseconds(800))
        let puzzle = ClientPuzzle(
            rows: 9, cols: 9, blocks: [], circles: [], shadedCircles: nil, clues: Clues(across: [], down: []))
        return .success(
            PuzzleView(puzzleId: "fixture-ajar", puzzle: puzzle, duplicate: true, leftOut: [LeftOut.shades.rawValue]))
    }
}
