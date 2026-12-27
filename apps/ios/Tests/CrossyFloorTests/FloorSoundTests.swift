import CrossyFloor
import XCTest

/// The floor's sound: none until it is asked for, thinned so that a run is heard as a run, and quiet.
final class FloorSoundTests: XCTestCase {
    func test_withTheBellDown_nothingIsHeard() {
        var sounds = FloorSounds(isOn: false)
        for told in [FloorTold.joint(1), .table(1), .lands(1), .night, .plays] {
            XCTAssertNil(sounds.hear(told, note: 3, at: 10))
        }
        XCTAssertNil(sounds.square(of: 1, at: 11))
    }

    func test_eachThingHasItsOwnSound_louderForMoreForce() throws {
        func heard(_ told: FloorTold) throws -> FloorSounds.Note {
            var sounds = FloorSounds(isOn: true)
            return try XCTUnwrap(sounds.hear(told, note: 2, at: 10))
        }
        XCTAssertEqual(try heard(.joint(0.5)).kind, .slab)
        XCTAssertEqual(try heard(.table(1)).kind, .heavy)
        XCTAssertEqual(try heard(.lands(1)).kind, .heavy)
        XCTAssertEqual(try heard(.bump(1)).kind, .small)
        XCTAssertEqual(try heard(.plays).kind, .tick)
        XCTAssertGreaterThan(try heard(.joint(1)).loud, try heard(.joint(0.2)).loud)
    }

    func test_aRunIsThinned() {
        var sounds = FloorSounds(isOn: true)
        let heard = (0..<100).filter { sounds.hear(.joint(1), note: $0, at: 10 + Double($0) * 0.004) != nil }.count
        XCTAssertGreaterThan(heard, 5)
        XCTAssertLessThan(heard, 20)
    }

    func test_aStruckPlate_isShort_startsAndEndsAtNothing_andDoesNotClip() {
        for kind in FloorSounds.Kind.allCases {
            for note in 0..<kind.notes {
                let wave = kind.wave(note, rate: 44_100)
                XCTAssertLessThan(Double(wave.count) / 44_100, 1)
                XCTAssertEqual(wave.first!, 0, accuracy: 0.01)
                XCTAssertEqual(wave.last!, 0, accuracy: 0.01)
                let most = wave.map(abs).max()!
                XCTAssertGreaterThan(most, 0.05, "\(kind)")
                XCTAssertLessThan(most, 1.2, "\(kind)")
            }
        }
    }
}
