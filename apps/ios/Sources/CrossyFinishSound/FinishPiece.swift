// The piece of one finish: the chords with the puzzle's notes over them, as one sound. The twin of
// apps/web/src/finishSound/piece.ts. Players started one by one would drift, so it is put together first and
// started once. Resources/Sounds is packages/finish-sound/sounds, copied whole, and a test holds the copy to it.

import Accelerate
import Foundation

/// One sound, an ear at a time.
public struct FinishStereo: Equatable, Sendable {
    public var l: [Float]
    public var r: [Float]

    public init(l: [Float], r: [Float]) {
        self.l = l
        self.r = r
    }
}

/// Every file, decoded.
public struct FinishFiles: Sendable {
    public let rate: Double
    /// All that is the same every time.
    public let chords: FinishStereo
    public let notes: [Int: FinishStereo]

    public init(rate: Double, chords: FinishStereo, notes: [Int: FinishStereo]) {
        self.rate = rate
        self.chords = chords
        self.notes = notes
    }
}

public enum FinishPiece {
    /// Where each note's file is, and under nil the chords'. Nil if one is not in the app.
    public static var urls: [Int?: URL]? {
        var all: [Int?: URL] = [:]
        for note in [nil] + FinishNotes.all.map(Optional.some) {
            let name = note.map(String.init) ?? "chords"
            guard let url = Bundle.module.url(forResource: name, withExtension: "mp3", subdirectory: "Sounds")
            else { return nil }
            all[note] = url
        }
        return all
    }

    /// What a puzzle sounds like when it is finished. It is put together only then (INV-6).
    public static func of(_ puzzle: FinishGrid, _ files: FinishFiles) -> FinishStereo {
        mixed(files, FinishNotes.read(puzzle))
    }

    static func mixed(_ files: FinishFiles, _ played: [FinishNote]) -> FinishStereo {
        var made = files.chords
        for note in played {
            guard let sound = files.notes[note.note] else { continue }
            let from = Int((Double(note.at) / 1000 * files.rate).rounded())
            add(sound.l, to: &made.l, from: from, loud: Float(note.left))
            add(sound.r, to: &made.r, from: from, loud: Float(note.right))
        }
        return made
    }

    private static func add(_ sound: [Float], to all: inout [Float], from: Int, loud: Float) {
        let count = min(sound.count, all.count - from)
        guard count > 0 else { return }
        all.withUnsafeMutableBufferPointer { all in
            guard let to = all.baseAddress.map({ $0 + from }) else { return }
            vDSP_vsma(sound, 1, [loud], to, 1, to, 1, vDSP_Length(count))
        }
    }
}
