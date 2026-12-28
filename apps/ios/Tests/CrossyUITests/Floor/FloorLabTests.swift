#if DEBUG
    import XCTest

    @testable import CrossyUI

    /// The lab's link (debug builds only): crossy://debug?floor=1 opens it and =0 closes it.
    final class FloorLabTests: XCTestCase {
        func test_theLinkSetsAndClearsTheSwitch_andOtherLinksPassBy() throws {
            let name = "FloorLabTests.\(UUID().uuidString)"
            let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
            defer { defaults.removePersistentDomain(forName: name) }
            FloorLab.apply(URL(string: "crossy://debug?floor=1")!, to: defaults)
            XCTAssertTrue(defaults.bool(forKey: FloorLab.key))
            FloorLab.apply(URL(string: "crossy://debug?partyRemote=0")!, to: defaults)
            FloorLab.apply(URL(string: "crossy://debug?floor=maybe")!, to: defaults)
            XCTAssertTrue(defaults.bool(forKey: FloorLab.key))
            FloorLab.apply(URL(string: "crossy://debug?floor=0")!, to: defaults)
            XCTAssertNil(defaults.object(forKey: FloorLab.key))
        }
    }
#endif
