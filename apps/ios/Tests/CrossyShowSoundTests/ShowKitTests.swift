import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyShowSound

/// The fourteen sounds and their room, held to the numbers that the website keeps of its own
/// (apps/web/src/art/ending/sound/heard.json, which its heard.test.ts writes): the same length to the sample, and the
/// same samples.
final class ShowKitTests: XCTestCase {
    private struct Side: Decodable {
        let length: Int
        let rms: Double
        let some: [Double]
    }
    private struct Kept: Decodable {
        struct Sound: Decodable {
            let sound: String
            let note: Int?
            let sides: [Side]
        }
        let rate: Double
        let room: [Side]
        let sounds: [Sound]
    }
    private func website() throws -> Kept {
        let root = (0..<5).reduce(URL(fileURLWithPath: #filePath)) { url, _ in url.deletingLastPathComponent() }
        let file = root.appendingPathComponent("apps/web/src/art/ending/sound/heard.json")
        return try JSONDecoder().decode(Kept.self, from: Data(contentsOf: file))
    }

    /// How far off the worst sample is.
    private func compare(_ made: ShowTone, _ kept: [Side], _ name: String) -> Double {
        XCTAssertEqual(made.sides.count, kept.count, name)
        var most = 0.0
        for (side, was) in zip(made.sides, kept) {
            XCTAssertEqual(side.count, was.length, name)
            guard side.count == was.length else { continue }
            let power = side.reduce(0) { $0 + Double($1) * Double($1) } / Double(side.count)
            XCTAssertEqual(power.squareRoot(), was.rms, accuracy: 1e-6, name)
            for (i, v) in was.some.enumerated() {
                most = max(most, abs(Double(side[i * side.count / was.some.count]) - v))
            }
        }
        XCTAssertLessThan(most, 2e-6, name)
        return most
    }

    func test_eachSoundIsTheWebsites_sampleForSample_PROTOCOL12() throws {
        let kept = try website()
        XCTAssertEqual(Set(kept.sounds.map(\.sound)), Set(StageSound.allCases.map(\.rawValue)))
        var most = 0.0
        for one in kept.sounds {
            let sound = try XCTUnwrap(StageSound(rawValue: one.sound))
            most = max(
                most, compare(ShowKit.sound(sound, note: one.note, rate: kept.rate), one.sides, "\(one.sound) \(one.note ?? 0)"))
        }
        print("SAY the farthest sample is \(most) from the website's")
    }

    func test_theRoomIsTheWebsites() throws {
        let kept = try website()
        _ = compare(ShowRoom.response(kept.rate), kept.room, "room")
    }
}
