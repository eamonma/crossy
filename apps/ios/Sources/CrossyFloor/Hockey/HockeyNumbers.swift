// Every number of air hockey the platforms have to agree on (Resources/air-hockey.json), as this module reads them. The
// file is packages/air-hockey's own, copied whole, and nothing here says one of them again. What each means is in
// vectors/air-hockey/README.md and design/crews/AIR-HOCKEY.md.

import Foundation

struct HockeyNumbers: Decodable, Sendable {
    static let own: HockeyNumbers = {
        guard let url = Bundle.module.url(forResource: "air-hockey", withExtension: "json"),
            let data = try? Data(contentsOf: url), let numbers = try? JSONDecoder().decode(Self.self, from: data)
        else { preconditionFailure("air-hockey.json is part of this module, and a test reads it") }
        return numbers
    }()

    struct Rink: Decodable, Sendable {
        let halfWidth, halfLength, corner, gap, post, open, goes, tuned, perPlace, serve: Double
    }
    struct Glass: Decodable, Sendable {
        struct Slips: Decodable, Sendable { let least, most, share: Double }
        let radius, fastest, drag, grip, wall, mallet: Double
        let slips: Slips
    }
    struct Mallet: Decodable, Sendable { let radius, fastest, evens: Double }
    struct Match: Decodable, Sendable {
        let wins: Int
        let tooLong, rests, between, falls, comes, deep, past, near, far: Double
    }
    struct Mind: Decodable, Sendable {
        struct Eases: Decodable, Sendable {
            let from, over: Int
            let most: Double
        }
        struct Sharp: Decodable, Sendable { let notices, wrong: Double }
        struct Soft: Decodable, Sendable { let aims, hard, stays: Double }
        let looks: Double
        let runs: Int
        let runSteps, toward, away, round, waits, sees, draws, through, slowest, gives, push: Double
        let eases: Eases
        let sharp: Sharp
        let soft: Soft
    }
    struct Way: Decodable, Sendable {
        struct Follows: Decodable, Sendable { let share, most: Double }
        struct Wrong: Decodable, Sendable { let straight, banked: Double }
        struct Banks: Decodable, Sendable { let left, right: Double }
        /// How far out from its own goal it waits.
        let home: Double
        /// How much of the glass's way across it goes along with while it waits, and at most how far.
        let follows: Follows
        /// It never stands still in front of its goal: it leans one way or the other, so far and for so long.
        let leans, leansFor: ClosedRange<Double>
        /// Seconds before it sees that a shot has been played.
        let notices: ClosedRange<Double>
        /// How fast it goes home, across to save, and round behind the glass to hit that.
        let homeward, across, behind: Double
        /// A glass that comes faster than this is saved, and a slower one is hit back at once.
        let savesOver: Double
        /// How far off it may be about where a glass will cross, for each 1,000 of its speed; and one that comes off a wall.
        let wrong: Wrong
        /// How hard it hits.
        let hard: ClosedRange<Double>
        /// How often it plays off the left wall and off the right one, or `takesTurns` with them.
        let banks: Banks
        let takesTurns: Bool
        /// How far off the middle of the goal it aims.
        let aims: ClosedRange<Double>
        /// How far out it comes for a glass that lies there, and after how many seconds it comes further.
        let reach, patience: Double
        /// Seconds it stays where a shot has taken it.
        let staysOut: Double
        /// How often it does a lesser thing that somebody might have done, and leaves a good shot.
        let lesser: Double
    }
    struct Door: Decodable, Sendable {
        struct Flick: Decodable, Sendable {
            let least, share: Float
            let over: Double
        }
        let flick: Flick
        let pieces: [Float]
        let stands, ahead: Float
    }

    let steps: Double
    let rink: Rink
    let glass: Glass
    let mallet: Mallet
    let match: Match
    let mind: Mind
    let ways: [String: Way]
    let plays: [String: String]
    let door: Door
}
