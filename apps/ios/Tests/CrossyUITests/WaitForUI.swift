import XCTest

@MainActor
func waitForUI(
    _ what: String, file: StaticString = #filePath, line: UInt = #line, until ready: () -> Bool
) async {
    let deadline = ContinuousClock.now + .seconds(10)
    while !ready() {
        guard ContinuousClock.now < deadline, !Task.isCancelled else {
            XCTFail("Still waiting for \(what)", file: file, line: line)
            return
        }
        try? await Task.sleep(for: .milliseconds(10))
    }
}
