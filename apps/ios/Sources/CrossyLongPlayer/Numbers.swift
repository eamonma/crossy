// Every number that decides how the back of a solved puzzle looks (Resources/long-player.json), as this module reads
// them. The file is packages/long-player's own, copied whole, and nothing here says one of them again.

import Foundation

/// Long Player: the back of a solved puzzle, as every platform draws it (design/crews/LONG-PLAYER.md).
public enum LongPlayer {
    public static let numbers: Numbers = {
        guard let url = Bundle.module.url(forResource: "long-player", withExtension: "json"),
            let data = try? Data(contentsOf: url), let numbers = try? JSONDecoder().decode(Numbers.self, from: data)
        else { preconditionFailure("long-player.json is part of this module, and a test reads it") }
        return numbers
    }()
}

/// Red, green and blue, 0 to 255, written `#rrggbb`.
public struct Tint: Equatable, Sendable, Decodable {
    public let red: Double
    public let green: Double
    public let blue: Double

    init(red: Double, green: Double, blue: Double) { (self.red, self.green, self.blue) = (red, green, blue) }
    public init(from decoder: any Decoder) throws {
        let said = try decoder.singleValueContainer().decode(String.self)
        let all = Int(said.dropFirst(), radix: 16) ?? 0
        red = Double(all >> 16 & 255)
        green = Double(all >> 8 & 255)
        blue = Double(all & 255)
    }
}

public struct Numbers: Decodable, Sendable {
    public struct Slab: Decodable, Sendable {
        public struct Roll: Decodable, Sendable {
            let over: Double
            let down: Double
        }
        public let corner: Double
        let roll: Roll
        let least: Double
    }
    struct Names: Decodable, Sendable {
        struct Drop: Decodable, Sendable {
            let r: Double
            let deep: Double
            let apart: Double
            let most: Int
        }
        let high: Double
        let edge: Double
        let lines: Double
        let arc: Double
        let between: Double
        let drop: Drop
        let middle: Double
        let narrower: Double
    }
    struct Corner: Decodable, Sendable {
        let high: Double
        let x: Double
        let y: Double
    }
    struct Bed: Decodable, Sendable {
        let wide: Double
        let deep: Double
    }
    struct Disc: Decodable, Sendable {
        struct Edge: Decodable, Sendable {
            let from: Double
            let down: Double
        }
        let under: Double
        let bed: Bed
        let up: Double
        let edge: Edge
    }
    struct Line: Decodable, Sendable {
        struct Empty: Decodable, Sendable {
            let wide: Double
            let deep: Double
            let dark: Double
        }
        let edge: Double
        let inner: Double
        let long: Double
        let most: Double
        let wide: Double
        let deep: Double
        let gap: Double
        let empty: Empty
        let corner: Double
    }
    struct Label: Decodable, Sendable {
        struct Hole: Decodable, Sendable {
            let r: Double
            let deep: Double
        }
        struct Title: Decodable, Sendable {
            let from: Double
            let lines: Double
            /// The largest and the smallest of one line, of two, and so on.
            let sizes: [[Double]]
        }
        struct Facts: Decodable, Sendable {
            let from: Double
            let lines: Double
            let sizes: [Double]
            let wrapped: Double
        }
        let r: Double
        let share: Double
        let single: Double
        let apart: Double
        let up: Double
        let hole: Hole
        let edge: Double
        let title: Title
        let facts: Facts
    }
    struct Pin: Decodable, Sendable {
        let r: Double
        let apart: Double
        let bed: Bed
        let up: Double
        let round: Double
    }
    struct Letters: Decodable, Sendable {
        struct Cut: Decodable, Sendable {
            let wide: Double
            let sides: String
            let cut: String
        }
        struct Tall: Decodable, Sendable {
            let of: String
            let by: Double
        }
        struct Mark: Decodable, Sendable {
            let cut: String
            let under: Bool
        }
        let step: Double
        let space: Double
        let unspaced: Double
        let room: [String: Double]
        let tall: Tall
        let middle: [String: Double]
        let cuts: [String: Cut]
        /// The letter, and the stroke through it.
        let crossed: [String: [String]]
        let marks: [String: Mark]
        /// The letter, and its mark's name.
        let accented: [String: [String]]
        let closer: [String: Double]
    }
    /// What a back is painted with.
    public struct Colours: Decodable, Sendable {
        /// The twelve, and somebody whose colour nobody remembers.
        public let people: [Tint]
        public let clay: Tint
        public let disc: Tint
        let label: Tint
        public let ink: Tint
        let brass: Tint
    }
    public struct ByLight<Value: Decodable & Sendable>: Decodable, Sendable {
        public let day: Value
        public let night: Value
        public func callAsFunction(dark: Bool) -> Value { dark ? night : day }
    }
    public struct Sheen: Decodable, Sendable {
        public let clay: Double
        let disc: Double
        let line: Double
        let empty: Double
        let label: Double
        let ink: Double
        let drop: Double
    }
    public struct Light: Decodable, Sendable {
        public struct Kind: Decodable, Sendable {
            public let sun: [Double]
            public let sky: [Double]
            public let earth: [Double]
        }
        public let sun: [Double]
        public let key: [Double]
        public let bar: [Double]
        public let day: Kind
        public let night: Kind
    }
    public struct Bytes: Decodable, Sendable {
        public struct High: Decodable, Sendable {
            public let under: Double
            public let times: Double
        }
        public struct Open: Decodable, Sendable {
            public let times: Double
            let blur: Double
            let over: Double
            let least: Double
            let most: Double
        }
        public let facing: Double
        public let high: High
        public let open: Open
    }
    /// How large the back is in the hand, in the crystal's radii.
    public struct Held: Decodable, Sendable {
        struct Lens: Decodable, Sendable {
            let near: Double
            let far: Double
            let deep: Double
        }
        /// The longer half of a puzzle on the crystal's foot, and the share of that the front's picture has room for.
        public let half: Double
        public let shows: Double
        let lens: Lens
        /// How far over the foot the middle is that it is turned about.
        public let middle: Double
        let grown: Double
    }
    public struct Hand: Decodable, Sendable {
        public let past: Double
        public let tips: Double
        public let comes: Double
    }
    public struct OwnFace: Decodable, Sendable {
        public let size: Double
        public let weight: Double
    }

    /// Points to the longer side.
    public let points: Int
    public let slab: Slab
    let names: Names
    let number: Corner
    let disc: Disc
    let line: Line
    let label: Label
    let pin: Pin
    let cutter: Bed
    let letters: Letters
    public let colours: ByLight<Colours>
    public let sheen: Sheen
    public let light: Light
    public let baked: Bytes
    public let hand: Hand
    public let ownFace: OwnFace
    public let held: Held
}
