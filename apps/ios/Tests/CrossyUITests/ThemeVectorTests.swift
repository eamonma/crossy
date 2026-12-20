import CrossyCopy
import CrossyDesign
import Foundation
import XCTest

@testable import CrossyUI

// The looks a person can choose (Settings, Colours), pinned to vectors/themes (the contract
// every client is held to; README.md there is the format). Four things:
//
// 1. Every theme iOS carries paints the vector's `native` column, role by role, in each mode
//    it offers (`modes`, absent for both), and offers exactly those modes. The `roles` map
//    names the iOS property each role lands on.
// 2. The vector and Themes.swift hold the same ids and the same hidden ones, so adding a
//    theme is one entry per place.
// 3. Each theme's name is a copy key that resolves in the Settings table.
// 4. Every floor in floors.json bound to `native` runs over every theme iOS carries, in the
//    modes it names that the theme offers, from iOS's own tokens.
//
// The metrics are restated here, not borrowed from production helpers, so the tests do not
// grade their own homework:
// - WCAG 2.x contrast from relative luminance (sRGB channel threshold 0.03928);
// - OKLab from linear sRGB (Ottosson's matrices; the standard 0.04045 threshold), chroma as
//   the OKLCH C, distance as the Euclidean OKLab distance;
// - a coat composites in sRGB and rounds each channel, the way an `.opacity` coat lands.
//
// Operands: `$ink` is GroundTokens.ink, `$roster` the twelve roster colours on this mode's
// side, `$coat` each of them at the tint style's teammate alpha laid over `b`, `$primary` the
// analysis gold. A metric, operand, role or floor key this file does not know fails it.

/// QuickDraw also exports an `RGBColor` on the macOS test host.
private typealias RGBColor = CrossyDesign.RGBColor

final class ThemeVectorTests: XCTestCase {
    // MARK: The vector on disk

    /// vectors/themes, five components above this file (apps/ios/Tests/CrossyUITests).
    private static let family: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/themes")

    private func json(_ name: String) throws -> [String: Any] {
        let data = try Data(contentsOf: Self.family.appendingPathComponent(name))
        return try XCTUnwrap(
            JSONSerialization.jsonObject(with: data) as? [String: Any], "\(name) is an object")
    }

    private func vectorThemes() throws -> [[String: Any]] {
        try XCTUnwrap(json("themes.json")["themes"] as? [[String: Any]], "themes is a list")
    }

    /// The modes a vector entry offers: its `modes`, or both when absent.
    private func offeredModes(_ entry: [String: Any]) throws -> [String] {
        guard let modes = entry["modes"] else { return ["light", "dark"] }
        let list = try XCTUnwrap(modes as? [String], "modes is a list")
        for mode in list where mode != "light" && mode != "dark" {
            XCTFail("unknown mode \(mode) in modes")
        }
        XCTAssertFalse(list.isEmpty, "a theme offers at least one mode")
        return ["light", "dark"].filter(list.contains)
    }

    /// The native column's role names (`ground.canvas`) and the iOS property each one names.
    private func nativeRoles() throws -> [(role: String, property: String)] {
        let roles = try XCTUnwrap(json("themes.json")["roles"] as? [String: [String: Any]])
        return roles.keys.sorted().compactMap { role in
            (roles[role]?["native"] as? String).map { (role, $0) }
        }
    }

    // MARK: How iOS reads a role

    /// The iOS property a role names in the vector, read from a ground. A property this
    /// file does not know is a failure, never a skip.
    private static let properties: [String: @Sendable (GridGround) -> RGBColor] = [
        "GroundTokens.canvas": { $0.tokens.canvas },
        "GroundTokens.cell": { $0.tokens.cell },
        "GroundTokens.gridLine": { $0.tokens.gridLine },
        "GroundTokens.number": { $0.tokens.number },
        "BoardTokens.cell": { $0.board.cell },
        "BoardTokens.block": { $0.board.block },
        "BoardTokens.gridLine": { $0.board.gridLine },
        "BoardTokens.number": { $0.board.number },
        "BoardTokens.check": { $0.board.check },
        "BoardTokens.graphite": { $0.board.graphite },
        "SilhouetteTokens.open": { $0.silhouette.open },
        "SilhouetteTokens.block": { $0.silhouette.block },
        "SilhouetteTokens.line": { $0.silhouette.line },
    ]

    private func ground(_ theme: Theme, _ mode: String) throws -> GridGround {
        switch mode {
        case "light": return GridGround(theme: theme, dark: false)
        case "dark": return GridGround(theme: theme, dark: true)
        default:
            XCTFail("unknown mode \(mode)")
            throw ThemeVectorError.unknown("mode \(mode)")
        }
    }

    // MARK: 1. Pinned, role by role

    func test_everyThemePaintsTheVectorsNativeColumn_roleByRole_inTheModesItOffers_ID6() throws {
        let roles = try nativeRoles()
        XCTAssertFalse(roles.isEmpty)
        let known: Set<String> = ["id", "name", "modes", "hidden", "light", "dark"]
        for entry in try vectorThemes() {
            let id = try XCTUnwrap(entry["id"] as? String)
            for key in entry.keys where !known.contains(key) {
                XCTFail("\(id): unknown theme key \(key)")
            }
            guard let theme = Theme.all.first(where: { $0.id == id }) else { continue }
            let offered = try offeredModes(entry)
            for mode in ["light", "dark"] {
                XCTAssertEqual(
                    theme.offers(dark: mode == "dark"), offered.contains(mode),
                    "\(id): offers \(mode) exactly when the vector does")
                guard offered.contains(mode) else {
                    XCTAssertNil(entry[mode], "\(id) holds a \(mode) block it does not offer")
                    continue
                }
                let block = try XCTUnwrap(
                    (entry[mode] as? [String: Any])?["native"] as? [String: [String: String]],
                    "\(id) \(mode): a native block")
                let ground = try ground(theme, mode)
                // The block carries exactly the native roles: none missing, none extra.
                let carried = Set(block.flatMap { section, values in values.keys.map { "\(section).\($0)" } })
                XCTAssertEqual(carried, Set(roles.map(\.role)), "\(id) \(mode): native roles")
                for (role, property) in roles {
                    guard let read = Self.properties[property] else {
                        XCTFail("\(role): unknown iOS property \(property)")
                        continue
                    }
                    let parts = role.split(separator: ".").map(String.init)
                    let hex = try XCTUnwrap(block[parts[0]]?[parts[1]], "\(id) \(mode) \(role)")
                    XCTAssertEqual(
                        read(ground).hexString, hex.uppercased(), "\(id) \(mode) \(role) (\(property))")
                }
            }
        }
    }

    // MARK: 2. The same themes in both places

    func test_theVectorAndThemesSwift_holdTheSameThemeIds_ID6() throws {
        let vector = try vectorThemes().compactMap { $0["id"] as? String }
        let ios = Theme.all.map(\.id)
        for id in vector where !ios.contains(id) {
            XCTFail("vectors/themes holds \(id) and Themes.swift does not: add its Theme entry")
        }
        for id in ios where !vector.contains(id) {
            XCTFail("Themes.swift carries \(id) and vectors/themes does not: add it there first")
        }
        XCTAssertEqual(Set(ios).count, ios.count, "theme ids are unique")
        XCTAssertEqual(Theme.all.first?.id, "studio", "Studio is the baseline and comes first")
    }

    func test_theVectorAndThemesSwift_hideTheSameThemes() throws {
        let vector = Set(
            try vectorThemes().filter { ($0["hidden"] as? Bool) == true }.compactMap {
                $0["id"] as? String
            })
        for entry in try vectorThemes() {
            if let hidden = entry["hidden"] { XCTAssertTrue(hidden is Bool, "hidden is a Bool") }
        }
        XCTAssertEqual(Set(Theme.all.filter(\.hidden).map(\.id)), vector)
        XCTAssertFalse(Theme.studio.hidden, "Studio, the default, is always listed")
        XCTAssertTrue(Theme.studio.offers(dark: false) && Theme.studio.offers(dark: true))
    }

    // MARK: 3. Each name resolves

    func test_eachThemeNameIsItsVectorCopyKey_andResolvesInTheSettingsStrings() throws {
        for entry in try vectorThemes() {
            let id = try XCTUnwrap(entry["id"] as? String)
            let key = try XCTUnwrap(entry["name"] as? String)
            guard let theme = Theme.all.first(where: { $0.id == id }) else { continue }
            XCTAssertEqual(theme.nameKey, key, "\(id): name key")
            let resolved = CopyLookup.string(key, table: "Settings")
            XCTAssertNotNil(resolved, "\(key) is not in Settings.strings")
            XCTAssertEqual(theme.name, resolved, "\(id): the name Settings shows")
        }
    }

    // MARK: 4. The floors

    func test_everyNativeFloor_holdsOnEveryTheme_inTheModesItNames_people() throws {
        let file = try json("floors.json")
        let metrics = Set(try XCTUnwrap(file["metrics"] as? [String]))
        XCTAssertEqual(
            metrics, ["contrast", "chroma", "louder", "distanceKept", "contrastKept"],
            "floors.json names a metric this runner does not implement")
        let floors = try XCTUnwrap(file["floors"] as? [[String: Any]])
        let known: Set<String> = ["id", "note", "metric", "a", "b", "min", "max", "floor", "on"]
        var ran = 0
        for floor in floors {
            let id = try XCTUnwrap(floor["id"] as? String)
            for key in floor.keys where !known.contains(key) {
                XCTFail("\(id): unknown floor key \(key)")
            }
            let on = try XCTUnwrap(floor["on"] as? [String: [String]], "\(id): on")
            guard let modes = on["native"] else { continue }
            for theme in Theme.all {
                for mode in modes where theme.offers(dark: mode == "dark") {
                    try run(floor, id: id, theme: theme, mode: mode)
                }
            }
            ran += 1
        }
        XCTAssertGreaterThan(ran, 0, "no floor names native")
    }

    private func names(_ value: Any?) -> [String] {
        if let one = value as? String { return [one] }
        return value as? [String] ?? []
    }

    /// One floor over one theme in one mode.
    private func run(_ floor: [String: Any], id: String, theme: Theme, mode: String) throws {
        let metric = try XCTUnwrap(floor["metric"] as? String)
        let a = names(floor["a"])
        let b = names(floor["b"])
        XCTAssertFalse(a.isEmpty, "\(id): a")
        let here = try ground(theme, mode)
        let studio = try ground(.studio, mode)
        let label = "\(id) [\(theme.id) \(mode)]"

        switch metric {
        case "contrast":
            let min = try XCTUnwrap(floor["min"] as? Double, "\(id): min")
            let max = floor["max"] as? Double
            for (x, y, what) in try pairs(a, b, here) {
                let ratio = contrast(x, y)
                XCTAssertGreaterThanOrEqual(ratio, min, "\(label) \(what): \(fmt(ratio))")
                if let max {
                    XCTAssertLessThanOrEqual(ratio, max, "\(label) \(what): \(fmt(ratio))")
                }
            }
        case "chroma":
            let max = try XCTUnwrap(floor["max"] as? Double, "\(id): max")
            XCTAssertTrue(b.isEmpty, "\(id): chroma takes no b")
            for name in a {
                for (value, what) in try resolve(name, here) {
                    let c = chroma(value)
                    XCTAssertLessThan(c, max, "\(label) \(what) \(value.hexString): C \(fmt(c))")
                }
            }
        case "louder":
            for (x, y, what) in try pairs(a, b, here) {
                XCTAssertGreaterThan(
                    chroma(x), chroma(y),
                    "\(label) \(what): C \(fmt(chroma(x))) vs \(fmt(chroma(y)))")
            }
        case "distanceKept":
            let min = try XCTUnwrap(floor["min"] as? Double, "\(id): min")
            let mine = try pairs(a, b, here)
            let base = try pairs(a, b, studio)
            XCTAssertEqual(mine.count, base.count, "\(label): pairs line up with Studio's")
            for (m, s) in zip(mine, base) {
                let d = distance(m.0, m.1)
                let ds = distance(s.0, s.1)
                XCTAssertGreaterThanOrEqual(
                    d, min * ds, "\(label) \(m.2): \(fmt(d)) vs Studio \(fmt(ds))")
            }
        case "contrastKept":
            let min = try XCTUnwrap(floor["min"] as? Double, "\(id): min")
            let level = try XCTUnwrap(floor["floor"] as? Double, "\(id): floor")
            let mine = try pairs(a, b, here)
            let base = try pairs(a, b, studio)
            XCTAssertEqual(mine.count, base.count, "\(label): pairs line up with Studio's")
            for (m, s) in zip(mine, base) {
                let r = contrast(m.0, m.1)
                let rs = contrast(s.0, s.1)
                XCTAssertGreaterThanOrEqual(
                    r, min * rs, "\(label) \(m.2): \(fmt(r)) vs Studio \(fmt(rs))")
                if rs >= level {
                    XCTAssertGreaterThanOrEqual(
                        r, level, "\(label) \(m.2): \(fmt(r)) lost the \(level) Studio clears")
                }
            }
        default:
            XCTFail("\(id): unknown metric \(metric)")
        }
    }

    /// Every (a, b) pair a floor holds for, in a stable order. `$coat` is the one operand
    /// that depends on `b`: each roster colour coated over that `b`.
    private func pairs(_ a: [String], _ b: [String], _ ground: GridGround) throws
        -> [(RGBColor, RGBColor, String)]
    {
        XCTAssertFalse(b.isEmpty, "a pairwise metric needs b")
        var out: [(RGBColor, RGBColor, String)] = []
        for bName in b {
            if bName == "$coat" { throw ThemeVectorError.unknown("$coat as b") }
            for (y, yWhat) in try resolve(bName, ground) {
                for aName in a {
                    let xs: [(RGBColor, String)]
                    if aName == "$coat" {
                        let alpha = BoardMarkStyle.tint.teammateAlpha
                        xs = roster(ground).map { color, what in
                            (composite(color, over: y, opacity: alpha), "coat of \(what)")
                        }
                    } else {
                        xs = try resolve(aName, ground)
                    }
                    for (x, xWhat) in xs {
                        out.append((x, y, "\(xWhat) on \(yWhat)"))
                    }
                }
            }
        }
        return out
    }

    /// A name's values on a ground: a role from the theme, or an operand iOS supplies.
    private func resolve(_ name: String, _ ground: GridGround) throws -> [(RGBColor, String)] {
        switch name {
        case "$ink": return [(ground.tokens.ink, "ink")]
        case "$roster": return roster(ground)
        case "$primary": return [(AnalysisPalette.gold(ground), "analysis gold")]
        default:
            if name.hasPrefix("$") {
                XCTFail("unknown operand \(name) for native")
                throw ThemeVectorError.unknown(name)
            }
            let property = try nativeRoles().first { $0.role == name }?.property
            guard let property, let read = Self.properties[property] else {
                XCTFail("unknown role \(name) for native")
                throw ThemeVectorError.unknown(name)
            }
            return [(read(ground), name)]
        }
    }

    private func roster(_ ground: GridGround) -> [(RGBColor, String)] {
        IdentityRoster.colors.map { (ground.rosterColor($0), $0.name) }
    }

    // MARK: - WCAG 2.x

    private func linear(_ component: UInt8) -> Double {
        let c = Double(component) / 255
        return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
    }

    private func luminance(_ color: RGBColor) -> Double {
        0.2126 * linear(color.red) + 0.7152 * linear(color.green) + 0.0722 * linear(color.blue)
    }

    private func contrast(_ a: RGBColor, _ b: RGBColor) -> Double {
        let (la, lb) = (luminance(a), luminance(b))
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    private func composite(_ top: RGBColor, over base: RGBColor, opacity: Double) -> RGBColor {
        func mix(_ t: UInt8, _ b: UInt8) -> UInt8 {
            UInt8((Double(t) * opacity + Double(b) * (1 - opacity)).rounded())
        }
        return RGBColor(
            red: mix(top.red, base.red), green: mix(top.green, base.green),
            blue: mix(top.blue, base.blue))
    }

    // MARK: - OKLab and OKLCH

    private func oklab(_ color: RGBColor) -> (l: Double, a: Double, b: Double) {
        func lin(_ component: UInt8) -> Double {
            let c = Double(component) / 255
            return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        let (r, g, b) = (lin(color.red), lin(color.green), lin(color.blue))
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return (
            0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
        )
    }

    private func chroma(_ color: RGBColor) -> Double {
        let lab = oklab(color)
        return (lab.a * lab.a + lab.b * lab.b).squareRoot()
    }

    private func distance(_ x: RGBColor, _ y: RGBColor) -> Double {
        let (p, q) = (oklab(x), oklab(y))
        let (dl, da, db) = (p.l - q.l, p.a - q.a, p.b - q.b)
        return (dl * dl + da * da + db * db).squareRoot()
    }

    private func fmt(_ value: Double) -> String { String(format: "%.3f", value) }
}

private enum ThemeVectorError: Error {
    case unknown(String)
}
