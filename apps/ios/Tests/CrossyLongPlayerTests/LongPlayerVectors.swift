import Foundation
import XCTest

@testable import CrossyLongPlayer

/// vectors/long-player, by path from this file.
enum LongPlayerVectors {
    static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyLongPlayerTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
    static let folder = root.appendingPathComponent("vectors/long-player", isDirectory: true)

    static func read<File: Decodable>(_ file: String, as type: File.Type = File.self) throws -> File {
        try JSONDecoder().decode(File.self, from: Data(contentsOf: folder.appendingPathComponent(file)))
    }

    /// The phone's own face, as the vectors have it: as wide as it is high.
    static let own: OwnWidth = { Double($0.unicodeScalars.count) }

    struct Within: Decodable {
        var length: Double?
        var degrees: Double?
    }
    struct Letters: Decodable {
        struct End: Decodable {
            let stroke: Int
            let points: Int
            let first: [Double]
            let last: [Double]
        }
        struct Case: Decodable {
            let words: String
            let cut: Bool
            let width: Double?
            let strokes: Int?
            let ends: [End]?
        }
        struct Fit: Decodable {
            let words: String
            let high: Double
            let room: Double
            let then: String
        }
        let within: Within
        let letters: [Case]
        let fits: [Fit]
    }
    struct Names: Decodable {
        struct Given: Decodable {
            let people: [Somebody]
            let there: [Somebody]
            let others: Int
            let half: Double
        }
        struct Drop: Decodable {
            let slot: Int?
            let at: Double
        }
        struct Said: Decodable {
            let words: String
            let ring: Int
            let foot: Bool
            let r: Double
            let at: Double
            let drops: [Drop]
        }
        struct Then: Decodable {
            let rings: Int
            let said: [Said]
        }
        struct Case: Decodable {
            let name: String
            let given: Given
            let then: Then
        }
        let within: Within
        let names: [Case]
    }
    struct Windings: Decodable {
        struct Given: Decodable {
            let half: Double
            let rings: Int
            let placed: Int
            let unknown: Int
        }
        struct Turn: Decodable {
            let end: Int
            let degrees: Double
        }
        struct Then: Decodable {
            let disc: Double
            let outer: Double
            let pitch: Double
            let n: Int
            let label: Double
            let turns: [Turn]
            let pin: [Double]?
        }
        struct Case: Decodable {
            let name: String
            let given: Given
            let then: Then
        }
        let within: Within
        let winding: [Case]
    }
    struct Lines: Decodable {
        struct Given: Decodable {
            let people: [Int?]
            let squares: [Int?]
            let order: [Int]
            let white: Int
        }
        struct Then: Decodable {
            let pieces: [Piece]
            let unknown: Int
        }
        struct Case: Decodable {
            let name: String
            let given: Given
            let then: Then
        }
        let line: [Case]
    }
    struct Labels: Decodable {
        struct Given: Decodable {
            let title: String
            let facts: [String]
            let r: Double
        }
        struct Line: Decodable {
            let words: String
            let high: Double
            let y: Double
        }
        struct Case: Decodable {
            let name: String
            let given: Given
            let then: [Line]
        }
        let within: Within
        let label: [Case]
    }
    struct Holds: Decodable {
        struct Within: Decodable {
            let length: Double
            let side: Double
        }
        struct Given: Decodable {
            let wide: Double
            let tall: Double
            let eye: Double
            let turn: Double
        }
        struct Then: Decodable {
            let front: [Double]
            let back: [Double]
            let sides: [Double]
            let half: [Double]
        }
        struct Case: Decodable {
            let name: String
            let given: Given
            let then: Then
        }
        let within: Within
        let held: [Case]
    }
    struct Bakes: Decodable {
        struct Within: Decodable {
            let high: Double
            let open: Double
            let facing: Double
            let colour: Double
            let sheen: Double
        }
        struct Seen: Decodable {
            let x: Double
            let y: Double
            let high: Double
            let open: Double
            let facing: [Double]
            let colour: [Double]
            let sheen: Double
        }
        struct Then: Decodable { let points: [Seen] }
        struct Dark: Decodable { let dark: Bool }
        struct Case: Decodable {
            let name: String
            let given: BackFacts
            let dark: Bool
            let then: Then
            private enum CodingKeys: String, CodingKey { case name, given, then }
            init(from decoder: any Decoder) throws {
                let o = try decoder.container(keyedBy: CodingKeys.self)
                name = try o.decode(String.self, forKey: .name)
                given = try o.decode(BackFacts.self, forKey: .given)
                dark = try o.decode(Dark.self, forKey: .given).dark
                then = try o.decode(Then.self, forKey: .then)
            }
        }
        let within: Within
        let baked: [Case]
    }
}
