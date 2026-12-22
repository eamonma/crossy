import Foundation
import XCTest

@testable import CrossyUI

// The iOS Solving registry against the cross-client manifest (vectors/settings/solving.json;
// its README is the format and the recipe). The registry is iOS's own source: each entry binds
// a manifest id to its UserDefaults key and NavigationSettingsStore property, and the Solving
// page renders from it. This fails on a missing, extra or misordered group or setting, a
// wrong kind, option list or copy key, or a default the store does not resolve to.

@MainActor
final class SolvingSettingsRegistryTests: XCTestCase {
    private static let manifestURL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/settings/solving.json")

    private var suiteName = ""
    private var defaults: UserDefaults!

    override func setUp() {
        super.setUp()
        suiteName = "test.solving.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suiteName)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suiteName)
        super.tearDown()
    }

    private func manifest() throws -> [String: Any] {
        let data = try Data(contentsOf: Self.manifestURL)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func onIOS(_ list: Any?) throws -> [[String: Any]] {
        let all = try XCTUnwrap(list as? [[String: Any]])
        return all.filter { ($0["platforms"] as? [String] ?? []).contains("ios") }
    }

    func test_groups_matchTheManifest_inOrder_withTitlesDemosAndFooters() throws {
        let groups = try onIOS(manifest()["groups"])
        XCTAssertEqual(SolvingSettingsRegistry.groups.map(\.id), groups.map { $0["id"] as? String })
        for (entry, m) in zip(SolvingSettingsRegistry.groups, groups) {
            XCTAssertEqual(entry.title, m["title"] as? String, entry.id)
            XCTAssertEqual(entry.demo?.rawValue, m["demo"] as? String, entry.id)
            XCTAssertEqual(entry.footer, m["footer"] as? String, entry.id)
        }
    }

    func test_settings_matchTheManifest_eachInItsGroupAndInOrder() throws {
        let settings = try onIOS(manifest()["settings"])
        for group in SolvingSettingsRegistry.groups {
            let want = settings
                .filter { $0["group"] as? String == group.id }
                .sorted { ($0["order"] as? Int ?? 0) < ($1["order"] as? Int ?? 0) }
                .compactMap { $0["id"] as? String }
            XCTAssertEqual(SolvingSettingsRegistry.settings(in: group.id).map(\.id), want, group.id)
        }
        XCTAssertEqual(
            Set(SolvingSettingsRegistry.all.map(\.id)),
            Set(settings.compactMap { $0["id"] as? String }))
        XCTAssertEqual(SolvingSettingsRegistry.all.count, settings.count)
    }

    func test_eachSetting_kindOptionsAndCopyKeys_matchTheManifest() throws {
        for m in try onIOS(manifest()["settings"]) {
            let id = try XCTUnwrap(m["id"] as? String)
            let entry = try XCTUnwrap(SolvingSettingsRegistry.setting(id), id)
            XCTAssertEqual(entry.group, m["group"] as? String, id)
            XCTAssertEqual(entry.copy, m["copy"] as? [String: String], id)
            switch entry.kind {
            case .toggle:
                XCTAssertEqual(m["kind"] as? String, "switch", id)
                XCTAssertNil(m["options"], id)
            case .choice(let options):
                XCTAssertEqual(m["kind"] as? String, "choice", id)
                let want = try XCTUnwrap(m["options"] as? [[String: String]], id)
                XCTAssertEqual(options.map(\.value), want.map { $0["value"] }, id)
                XCTAssertEqual(options.map(\.label), want.map { $0["label"] }, id)
                XCTAssertEqual(options.map(\.explanation), want.map { $0["explanation"] }, id)
            }
        }
    }

    func test_eachSetting_resolvesTheManifestDefault_onAnUnsetDevice() throws {
        let store = NavigationSettingsStore(defaults: defaults)
        for m in try onIOS(manifest()["settings"]) {
            let id = try XCTUnwrap(m["id"] as? String)
            let entry = try XCTUnwrap(SolvingSettingsRegistry.setting(id), id)
            var want = m["default"]
            if let perPlatform = want as? [String: Any] { want = perPlatform["ios"] }
            switch entry.access {
            case .toggle(let keyPath):
                XCTAssertEqual(store[keyPath: keyPath], want as? Bool, id)
            case .choice(let get, _):
                XCTAssertEqual(get(store), want as? String, id)
            }
        }
    }

    func test_storedKeys_areTheShippedOnes_soAChoiceAlreadyMadeSurvives() {
        XCTAssertEqual(
            Dictionary(uniqueKeysWithValues: SolvingSettingsRegistry.all.map { ($0.id, $0.storedKey) }),
            [
                "skipFilledInWord": "nav.skipFilledInWord",
                "endOfWord": "nav.endOfWordIsNextClue",
                "spaceSwitchesDirection": "nav.spaceSwitchesDirection",
                "skipFinishedClues": "nav.skipFinishedClues",
                "backspaceIntoPreviousWord": "nav.backspaceIntoPreviousWord",
                "swipeSensitivity": "input.swipeSensitivity",
                "makeRoom": "board.makeRoom",
                "outlinedBoardMarks": "board.outlinedMarks",
            ])
    }

    func test_eachSetting_writesThroughTheStore_underItsStoredKey_andReadsBack() throws {
        let store = NavigationSettingsStore(defaults: defaults)
        for entry in SolvingSettingsRegistry.all {
            switch entry.access {
            case .toggle(let keyPath):
                let flipped = !store[keyPath: keyPath]
                store[keyPath: keyPath] = flipped
                XCTAssertEqual(NavigationSettingsStore(defaults: defaults)[keyPath: keyPath], flipped, entry.id)
            case .choice(let get, let set):
                guard case .choice(let options) = entry.kind else { return XCTFail(entry.id) }
                for option in options {
                    set(store, option.value)
                    XCTAssertEqual(get(NavigationSettingsStore(defaults: defaults)), option.value, entry.id)
                }
            }
            XCTAssertNotNil(defaults.object(forKey: entry.storedKey), entry.id)
        }
    }

    func test_everyCopyKey_resolvesInTheSettingsTable() {
        var keys = SolvingSettingsRegistry.groups.flatMap { [$0.title] + ($0.footer.map { [$0] } ?? []) }
        for entry in SolvingSettingsRegistry.all {
            keys += entry.copy.values
            if case .choice(let options) = entry.kind {
                keys += options.flatMap { [$0.label] + ($0.explanation.map { [$0] } ?? []) }
            }
        }
        for key in keys {
            XCTAssertFalse(SolvingSettingsRegistry.text(key).isEmpty, key)
        }
    }
}
