// The privacy manifests against the code each bundle ships. App Store Connect rejects a build
// whose binary calls a required-reason API that its PrivacyInfo.xcprivacy does not declare
// (https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api).
// A source scan, like CopyRatchetTests: it reads every Swift file a bundle compiles, line by
// line, skipping comment lines, and flags a symbol from Apple's list. Each hit names a category
// the bundle's manifest must declare with at least one reason.
//
// What it misses, on purpose (widen it when a miss lands):
// - symbols off the list below (add the API and its category when new code reaches for one);
// - third-party SDKs (PostHog ships its own manifest inside its package);
// - a call split across lines or reached through a wrapper declared outside these folders.

import Foundation
import XCTest

final class PrivacyManifestTests: XCTestCase {
    func test_appManifestDeclaresEveryRequiredReasonAPIItsCodeUses() throws {
        try assertDeclared(bundle: Self.app)
    }

    func test_widgetManifestDeclaresEveryRequiredReasonAPIItsCodeUses() throws {
        try assertDeclared(bundle: Self.widgets)
    }

    // MARK: - Bundles

    private struct ShippedBundle {
        let manifest: String
        /// Folders under apps/ios whose Swift files compile into the bundle: its own
        /// synchronized groups plus the package modules it links, transitively.
        let roots: [String]
    }

    /// The app links CrossyUI, CrossyAPI, CrossySession and CrossyProtocol, which between them
    /// pull in every module under Sources.
    private static let app = ShippedBundle(
        manifest: "Crossy/Crossy/PrivacyInfo.xcprivacy",
        roots: ["Crossy/Crossy", "Crossy/Shared", "Sources"])

    /// The widget extension links CrossyProtocol only.
    private static let widgets = ShippedBundle(
        manifest: "Crossy/CrossyWidgets/PrivacyInfo.xcprivacy",
        roots: ["Crossy/CrossyWidgets", "Crossy/Shared", "Sources/CrossyProtocol"])

    // MARK: - Apple's list, as Swift spells it

    private static let categories: [(category: String, pattern: String)] = [
        (
            "NSPrivacyAccessedAPICategoryUserDefaults",
            #"\bUserDefaults\b|@AppStorage\b|NSUserDefaults"#
        ),
        (
            "NSPrivacyAccessedAPICategorySystemBootTime",
            #"\bsystemUptime\b|\bmach_absolute_time\b|kern\.boottime"#
        ),
        (
            "NSPrivacyAccessedAPICategoryActiveKeyboards",
            #"\bactiveInputModes\b"#
        ),
        (
            "NSPrivacyAccessedAPICategoryFileTimestamp",
            #"\b(creationDate|contentModificationDate|modificationDate|fileModificationDate|fileCreationDate)\b|\battributesOfItem\b|\bgetattrlist\b|\b[fl]?stat(at)?\("#
        ),
        (
            "NSPrivacyAccessedAPICategoryDiskSpace",
            #"\bvolume(Available|Total)Capacity|\battributesOfFileSystem\b|\bsystem(Free)?Size\b|\bstatv?fs\b|NSFileSystem(Free)?Size"#
        ),
    ]

    // MARK: - The check

    private func assertDeclared(bundle: ShippedBundle) throws {
        let declared = try Self.declaredCategories(in: bundle.manifest)
        for (category, uses) in try Self.uses(in: bundle).sorted(by: { $0.key < $1.key }) {
            XCTAssertTrue(
                declared.contains(category),
                "\(bundle.manifest) is missing \(category) (with a reason code) for: "
                    + uses.prefix(5).joined(separator: ", "))
        }
    }

    /// Category to the `file:line` of each use, across every Swift file the bundle compiles.
    private static func uses(in bundle: ShippedBundle) throws -> [String: [String]] {
        let compiled = try categories.map {
            ($0.category, try NSRegularExpression(pattern: $0.pattern))
        }
        var found: [String: [String]] = [:]
        for url in try swiftFiles(under: bundle.roots) {
            let lines = try String(contentsOf: url, encoding: .utf8)
                .components(separatedBy: "\n")
            for (index, line) in lines.enumerated() {
                let trimmed = line.trimmingCharacters(in: .whitespaces)
                if trimmed.hasPrefix("//") || trimmed.hasPrefix("*") || trimmed.hasPrefix("/*") {
                    continue
                }
                let range = NSRange(line.startIndex..., in: line)
                for (category, regex) in compiled
                where regex.firstMatch(in: line, range: range) != nil {
                    found[category, default: []].append("\(url.lastPathComponent):\(index + 1)")
                }
            }
        }
        return found
    }

    /// The manifest's accessed-API categories that carry at least one reason.
    private static func declaredCategories(in manifest: String) throws -> Set<String> {
        let data = try Data(contentsOf: iosRoot.appendingPathComponent(manifest))
        let plist = try PropertyListSerialization.propertyList(from: data, format: nil)
        let types = (plist as? [String: Any])?["NSPrivacyAccessedAPITypes"] as? [[String: Any]]
        return Set(
            (types ?? []).compactMap { entry in
                guard let category = entry["NSPrivacyAccessedAPIType"] as? String,
                    let reasons = entry["NSPrivacyAccessedAPITypeReasons"] as? [String],
                    !reasons.isEmpty
                else { return nil }
                return category
            })
    }

    private static func swiftFiles(under roots: [String]) throws -> [URL] {
        var files: [URL] = []
        for root in roots {
            let url = iosRoot.appendingPathComponent(root)
            XCTAssertTrue(FileManager.default.fileExists(atPath: url.path), "missing: \(url.path)")
            guard let walk = FileManager.default.enumerator(at: url, includingPropertiesForKeys: nil)
            else { continue }
            for case let file as URL in walk where file.pathExtension == "swift" {
                files.append(file)
            }
        }
        return files.sorted { $0.path < $1.path }
    }

    private static var iosRoot: URL {
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()  // CrossyUITests
            .deletingLastPathComponent()  // Tests
            .deletingLastPathComponent()  // apps/ios
    }
}
