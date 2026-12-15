import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyWidgetCopy

// The Live Activity reads the catalog (docs/design/copy-catalog.md §8, "Live Activity"). The
// widget extension links no CrossyCopy, so its words ship in tables generated into its own folder
// (apps/ios/Crossy/CrossyWidgets/Copy), which this target compiles the same way the extension does.
// Each test holds the words the activity renders to what it rendered before it read the catalog:
// the literals below are the pre-catalog widget code, verbatim.

final class LiveActivityCopyTests: XCTestCase {
    private struct Case: Decodable {
        let name: String
        let contentState: IslandContentState
    }

    /// vectors/live-activity/content-state.json, five components up from this file.
    private static let contentStateVectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyWidgetCopyTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/live-activity/content-state.json")

    private func vectorStates() throws -> [(String, IslandContentState)] {
        let data = try Data(contentsOf: Self.contentStateVectors)
        let cases = try JSONDecoder().decode([Case].self, from: data)
        XCTAssertFalse(cases.isEmpty)
        return cases.map { ($0.name, $0.contentState) }
    }

    /// The pre-catalog fold (CrossyWidgets.swift before the catalog), kept as the baseline.
    private func before(_ state: IslandContentState, roomName: String) -> (String, String?) {
        let prePush = state.pucks.isEmpty || state.total == 0
        let counts: String? = prePush ? nil : "\(state.filled) of \(state.total)"
        let roomLine = state.status == .completed ? "Solved together" : roomName
        return (roomLine, counts)
    }

    private func after(_ state: IslandContentState, roomName: String) -> (String, String?) {
        (IslandLines.roomLine(state, roomName: roomName), IslandLines.counts(state))
    }

    func test_everyVectorStateRendersTheWordsItDidBeforeTheCatalog() throws {
        var states = try vectorStates()
        states.append(("the empty decode floor, before the first push", IslandContentState()))
        for (name, state) in states {
            for roomName in ["Sunday Stumper", "", "A room whose name runs past the lock screen row"] {
                let (oldLine, oldCounts) = before(state, roomName: roomName)
                let (newLine, newCounts) = after(state, roomName: roomName)
                XCTAssertEqual(newLine, oldLine, "\(name): room line")
                XCTAssertEqual(newCounts, oldCounts, "\(name): counts")
            }
        }
    }

    func test_theVectorsCoverEveryStateTheActivityWords() throws {
        let states = try vectorStates().map(\.1)
        XCTAssertTrue(states.contains { $0.status == .ongoing })
        XCTAssertTrue(states.contains { $0.status == .completed })
        XCTAssertTrue(states.contains { $0.status == .abandoned })
        XCTAssertEqual(
            try vectorStates().first { $0.1.status == .completed }.map {
                IslandLines.roomLine($0.1, roomName: "Sunday Stumper")
            },
            "Solved together")
    }

    /// Every count a grid can reach (the 25 by 25 cap is 625 squares) reads as it did, so no
    /// grouping separator or other formatting crept in.
    func test_everyReachableCountReadsAsBefore() {
        for total in 1...625 {
            for filled in Set([0, 1, total / 2, total - 1, total]) {
                XCTAssertEqual(
                    Copy.liveActivity.progress(filled: filled, total: total), "\(filled) of \(total)")
            }
        }
    }

    /// The lookup resolves from the bundle these files compile into (here the module's; in the
    /// Xcode build the widget extension's), not by echoing its key.
    func test_theTablesResolveFromTheirOwnBundle() {
        XCTAssertNotNil(CopyTable.bundle.path(forResource: "LiveActivity", ofType: "strings"))
        XCTAssertNotNil(CopyTable.bundle.path(forResource: "Completion", ofType: "strings"))
        XCTAssertEqual(Copy.completion.solved(company: "solo"), "Solved")
        XCTAssertEqual(Copy.completion.solved(company: "together"), "Solved together")
        XCTAssertNotEqual(Copy.liveActivity.progress(filled: 1, total: 2), "liveActivity.progress")
    }

    // MARK: - The Quarters headline

    private let ongoing = IslandContentState(
        pucks: [IslandPuck(initial: "E", red: 1, green: 2, blue: 3, connected: true)],
        filled: 60, total: 120)
    private let until = Date(timeIntervalSince1970: 10)

    /// Asleep, the headline is the room line: the name, or the solved line once solved.
    func test_asleepTheHeadlineIsTheRoomLine() {
        XCTAssertEqual(IslandLines.headline(ongoing, roomName: "Sunday Mini", moment: nil), "Sunday Mini")
        let done = IslandContentState(
            pucks: ongoing.pucks, filled: 120, total: 120, status: .completed,
            completedAt: "2026-12-14T00:00:00Z")
        XCTAssertEqual(IslandLines.headline(done, roomName: "Sunday Mini", moment: nil), "Solved together")
    }

    /// Awake, the headline names the beat; the finish keeps the solved line.
    func test_awakeTheHeadlineNamesTheBeat() {
        func line(_ beat: IslandBeat, _ initial: String? = nil, _ state: IslandContentState? = nil) -> String {
            IslandLines.headline(
                state ?? ongoing, roomName: "Sunday Mini",
                moment: .init(beat: beat, initial: initial, until: until))
        }
        XCTAssertEqual(line(.join, "M"), "M joins")
        XCTAssertEqual(line(.half), "Halfway")
        XCTAssertEqual(line(.threeQuarters), "Three quarters")
        let done = IslandContentState(
            pucks: ongoing.pucks, filled: 120, total: 120, status: .completed,
            completedAt: "2026-12-14T00:00:00Z")
        XCTAssertEqual(line(.finish, nil, done), "Solved together")
    }

    /// The percentage floors on the counts, so a grid one square short never reads 100% and no
    /// float error shaves a point (58 of 100 is 58%); a solved grid reads 100%.
    func test_thePercentageFloorsOnTheCounts() {
        XCTAssertEqual(IslandLines.percent(filled: 119, total: 120, sealed: false), 99)
        XCTAssertEqual(IslandLines.percent(filled: 60, total: 120, sealed: false), 50)
        XCTAssertEqual(IslandLines.percent(filled: 90, total: 120, sealed: false), 75)
        XCTAssertEqual(IslandLines.percent(filled: 58, total: 100, sealed: false), 58)
        XCTAssertEqual(IslandLines.percent(filled: 29, total: 100, sealed: false), 29)
        XCTAssertEqual(IslandLines.percent(filled: 40, total: 100, sealed: true), 100)
        XCTAssertEqual(IslandLines.percent(filled: 0, total: 120, sealed: false), 0)
        XCTAssertEqual(IslandLines.percent(filled: 130, total: 120, sealed: false), 100)
        XCTAssertNil(IslandLines.percent(filled: 0, total: 0, sealed: false))
    }
}
