import Foundation
import XCTest

@testable import CrossyUI

// The app icons a person can choose in Settings: Crosstopher at home and in six other rooms.
// The list is data (AppIconCatalog.all): adding one is an entry there, its appiconset in the
// app's asset catalog, its preview here, and its name in copy/settings.yaml. These hold the
// list, which one is current, the fallback to the default, the store's write through the
// system, and that every entry's assets exist.

final class AppIconCatalogTests: XCTestCase {
    // MARK: - The list

    func test_theDefaultComesFirstAndCarriesNoAlternateName() {
        let first = AppIconCatalog.all.first
        XCTAssertEqual(first, AppIconCatalog.defaultChoice)
        XCTAssertEqual(first?.id, "studio")
        XCTAssertNil(first?.alternateName, "the default is the primary icon, never an alternate")
    }

    func test_theListIsTheDefaultThenTheSixRooms() {
        XCTAssertEqual(
            AppIconCatalog.all.map(\.id),
            ["studio", "firstSnow", "orbit", "library", "drift", "windfall", "onsen"])
    }

    func test_idsAndAlternateNamesAreUnique() {
        let ids = AppIconCatalog.all.map(\.id)
        XCTAssertEqual(Set(ids).count, ids.count)
        let names = AppIconCatalog.all.compactMap(\.alternateName)
        XCTAssertEqual(Set(names).count, names.count)
        XCTAssertEqual(names.count, AppIconCatalog.all.count - 1, "every room is an alternate")
    }

    /// The alternate name is the appiconset's name: AppIcon- and the id in upper camel case.
    /// ASCII casing only (INV-1).
    func test_anAlternateNameIsAppIconDashTheIdInUpperCamel_INV1() {
        XCTAssertEqual(AppIconChoice(id: "firstSnow").alternateName, "AppIcon-FirstSnow")
        XCTAssertEqual(AppIconChoice(id: "orbit").alternateName, "AppIcon-Orbit")
        XCTAssertEqual(AppIconChoice(id: "\u{131}nk").alternateName, "AppIcon-\u{131}nk")
        XCTAssertNil(AppIconCatalog.defaultChoice.alternateName)
    }

    /// The preview is named for its appiconset, the name
    /// docs/design/logo/app-icon/alternates/previews.py writes.
    func test_thePreviewIsNamedForItsAppIconSet() {
        XCTAssertEqual(AppIconChoice(id: "drift").previewAssetName, "Preview-AppIcon-Drift")
        XCTAssertEqual(AppIconCatalog.defaultChoice.previewAssetName, "Preview-AppIcon")
    }

    // MARK: - Current, and the fallback

    func test_noAlternateNameIsTheDefault() {
        XCTAssertEqual(AppIconCatalog.choice(forAlternateName: nil), AppIconCatalog.defaultChoice)
    }

    func test_eachAlternateNameResolvesToItsChoice() {
        for choice in AppIconCatalog.all {
            XCTAssertEqual(AppIconCatalog.choice(forAlternateName: choice.alternateName), choice)
        }
    }

    func test_anUnknownAlternateNameFallsBackToTheDefault() {
        // A name from a build that had an icon this one dropped, or a typo.
        for name in ["AppIcon-Neon", "", "AppIcon", "appicon-orbit", "Orbit"] {
            XCTAssertEqual(
                AppIconCatalog.choice(forAlternateName: name), AppIconCatalog.defaultChoice, name)
        }
    }

    // MARK: - Names

    func test_everyChoiceHasItsOwnName() {
        let names = AppIconCatalog.all.map(\.name)
        XCTAssertFalse(names.contains(""), "an id with no name in copy/settings.yaml")
        XCTAssertEqual(Set(names).count, names.count)
        XCTAssertEqual(
            names, ["Studio", "First Snow", "Orbit", "Library", "Drift", "Windfall", "Onsen"])
    }

    // MARK: - The store

    @MainActor
    func test_theStoreReadsTheCurrentIconFromTheSystem() {
        XCTAssertEqual(AppIconStore(port: FakePort(name: "AppIcon-Library")).current.id, "library")
        XCTAssertEqual(AppIconStore(port: FakePort(name: nil)).current.id, "studio")
        XCTAssertEqual(AppIconStore(port: FakePort(name: "AppIcon-Gone")).current.id, "studio")
    }

    @MainActor
    func test_choosingWritesTheAlternateNameAndMarksItCurrent() async {
        let port = FakePort(name: nil)
        let store = AppIconStore(port: port)
        await store.choose(AppIconChoice(id: "orbit"))
        XCTAssertEqual(port.writes, ["AppIcon-Orbit"])
        XCTAssertEqual(store.current.id, "orbit")
        XCTAssertFalse(store.failed)
        await store.choose(AppIconCatalog.defaultChoice)
        XCTAssertEqual(port.writes, ["AppIcon-Orbit", nil], "the default writes nil")
        XCTAssertEqual(store.current, AppIconCatalog.defaultChoice)
    }

    @MainActor
    func test_choosingTheCurrentIconWritesNothing() async {
        // The system shows its alert on every write, so a tap on the marked icon stays quiet.
        let port = FakePort(name: "AppIcon-Drift")
        let store = AppIconStore(port: port)
        await store.choose(AppIconChoice(id: "drift"))
        XCTAssertEqual(port.writes, [])
    }

    @MainActor
    func test_aRefusedWriteKeepsTheIconThatIsShowingAndSaysSo() async {
        let port = FakePort(name: "AppIcon-Library")
        port.fails = true
        let store = AppIconStore(port: port)
        await store.choose(AppIconChoice(id: "windfall"))
        XCTAssertEqual(store.current.id, "library")
        XCTAssertTrue(store.failed)
        port.fails = false
        await store.choose(AppIconChoice(id: "windfall"))
        XCTAssertEqual(store.current.id, "windfall")
        XCTAssertFalse(store.failed, "a later success clears the line")
    }

    @MainActor
    func test_theStoreSaysWhetherTheSystemAllowsChoosing() {
        let port = FakePort(name: nil)
        port.supported = false
        XCTAssertFalse(AppIconStore(port: port).isAvailable)
        XCTAssertTrue(AppIconStore(port: FakePort(name: nil)).isAvailable)
    }

    // MARK: - Assets

    /// Each choice's preview image set ships in CrossyUI (copied raw by SwiftPM's native build
    /// system, compiled by Xcode; the wordmark test's pattern).
    func test_everyChoiceHasAPreviewWithALightAndADarkAppearance() throws {
        let catalog = Self.iosRoot.appendingPathComponent(
            "Sources/CrossyUI/Resources/\(AppIconCatalog.previewCatalog).xcassets")
        for choice in AppIconCatalog.all {
            let set = catalog.appendingPathComponent("\(choice.previewAssetName).imageset")
            let images = try Self.images(in: set)
            XCTAssertEqual(
                Set(images.map(\.appearance)), [nil, "dark"], "\(choice.id): light and dark")
            for image in images {
                XCTAssertTrue(
                    FileManager.default.fileExists(
                        atPath: set.appendingPathComponent(image.filename).path),
                    "\(choice.id): \(image.filename) is missing")
            }
        }
    }

    /// Each alternate is an appiconset in the app's catalog with light, dark and tinted, as the
    /// default is; and no appiconset ships that the list cannot choose.
    func test_everyAlternateIsAnAppIconSetWithAllThreeAppearances() throws {
        let catalog = Self.iosRoot.appendingPathComponent("Crossy/Crossy/Assets.xcassets")
        let sets = try FileManager.default.contentsOfDirectory(atPath: catalog.path)
            .filter { $0.hasSuffix(".appiconset") }
            .map { String($0.dropLast(".appiconset".count)) }
        XCTAssertEqual(
            Set(sets),
            Set(AppIconCatalog.all.map { $0.alternateName ?? AppIconCatalog.primaryIconName }))
        for name in sets {
            let images = try Self.images(in: catalog.appendingPathComponent("\(name).appiconset"))
            XCTAssertEqual(
                Set(images.map(\.appearance)), [nil, "dark", "tinted"], "\(name): three appearances")
            for image in images {
                XCTAssertTrue(
                    FileManager.default.fileExists(
                        atPath: catalog.appendingPathComponent("\(name).appiconset/\(image.filename)")
                            .path),
                    "\(name): \(image.filename) is missing")
            }
        }
    }

    /// The app target compiles every appiconset into the bundle as an alternate, so a new one
    /// needs no build-setting edit.
    func test_theAppTargetIncludesEveryAppIconSet() throws {
        let project = try String(
            contentsOf: Self.iosRoot.appendingPathComponent(
                "Crossy/Crossy.xcodeproj/project.pbxproj"), encoding: .utf8)
        let appConfigs = project.components(
            separatedBy: "ASSETCATALOG_COMPILER_APPICON_NAME = \(AppIconCatalog.primaryIconName);")
        XCTAssertEqual(appConfigs.count, 3, "the app target's Debug and Release")
        let setting = "ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = YES;"
        XCTAssertEqual(project.components(separatedBy: setting).count, 3, "Debug and Release")
    }

    // MARK: - Helpers

    private static var iosRoot: URL {
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()  // CrossyUITests
            .deletingLastPathComponent()  // Tests
            .deletingLastPathComponent()  // apps/ios
    }

    private struct Entry {
        let filename: String
        let appearance: String?
    }

    private static func images(in set: URL) throws -> [Entry] {
        struct Contents: Decodable {
            struct Image: Decodable {
                struct Appearance: Decodable {
                    let appearance: String
                    let value: String
                }
                let filename: String?
                let appearances: [Appearance]?
            }
            let images: [Image]
        }
        let data = try Data(contentsOf: set.appendingPathComponent("Contents.json"))
        return try JSONDecoder().decode(Contents.self, from: data).images.compactMap { image in
            guard let filename = image.filename else { return nil }
            return Entry(
                filename: filename,
                appearance: image.appearances?.first { $0.appearance == "luminosity" }?.value)
        }
    }
}

@MainActor
private final class FakePort: AppIconPort {
    var name: String?
    var supported = true
    var fails = false
    private(set) var writes: [String?] = []

    init(name: String?) { self.name = name }

    var supportsAlternateIcons: Bool { supported }
    var alternateIconName: String? { name }

    func setAlternateIconName(_ name: String?) async throws {
        writes.append(name)
        if fails { throw CocoaError(.featureUnsupported) }
        self.name = name
    }
}
