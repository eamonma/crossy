// His plate sets, as bundled data: the web's own sets (apps/web/src/crosstopher/plates/), copied
// byte for byte into Resources/Crosstopher/ (CrosstopherPlatesTests holds the copies to the web's
// files). Each folder is one set: its renders and the manifest.json that carries the camera they
// were rendered with (CrosstopherCamera reads it to place his eyes). iOS ships only the sets and
// pictures it draws: Welcome's `scene-tall` (his portrait crop, him baked in) and the board's `tile`
// (his layer), light and dark; the other rooms and crops stay on the web.
//
// Decoded with ImageIO (WebP since iOS 14 and macOS 11), once, then cached.

import CoreGraphics
import Foundation
import ImageIO

/// A plate set's manifest.json, the fields iOS reads.
public struct PlateManifest: Decodable, Equatable, Sendable {
    public struct Files: Decodable, Equatable, Sendable {
        /// The room behind him, opaque. Absent: nothing behind him.
        public var plate: String?
        /// Him alone, straight alpha, drawn under his eyes. Absent: he is in `plate`.
        public var him: String?
    }
    public struct Themed: Decodable, Equatable, Sendable {
        public var light: Files
        public var dark: Files
    }
    public var name: String
    public var size: [Double]
    public var camera: PlateGeometry.Camera
    public var pose: PlateGeometry.Pose?
    public var eyes: PlateGeometry.Eyes?
    /// His layer's box on the plate in plate pixels: x, y, width, height.
    public var him: [Double]?
    /// Where the plate's box sits when the view is another shape (object-position, 0..1 each).
    public var align: [Double]?
    public var files: Themed

    public var geometry: PlateGeometry {
        PlateGeometry(size: size, camera: camera, pose: pose, eyes: eyes)
    }
}

/// A set, ready to draw: its manifest, its eyes' frames and its decoded pictures.
public struct PlateSet: @unchecked Sendable {
    public let manifest: PlateManifest
    public let frames: EyeFrames
    let plate: [CrosstopherTheme: CGImage]
    let him: [CrosstopherTheme: CGImage]

    public var aspect: Double { manifest.size[0] / manifest.size[1] }
    public var align: SIMD2<Double> {
        let a = manifest.align ?? [0.5, 0.5]
        return SIMD2(a[0], a[1])
    }

    /// Whether his body can be drawn in `theme`: his own layer where the set names one, else the
    /// room he is baked into. No body, no eyes: never eyes floating on nothing.
    public func hasBody(_ theme: CrosstopherTheme) -> Bool {
        let files = theme == .light ? manifest.files.light : manifest.files.dark
        return files.him != nil ? him[theme] != nil : plate[theme] != nil
    }
}

public enum CrosstopherTheme: String, Sendable {
    case light
    case dark
}

public enum CrosstopherPlates {
    /// The bundled sets' folder.
    static var root: URL? { Bundle.module.url(forResource: "Crosstopher", withExtension: nil) }

    private static let lock = NSLock()
    nonisolated(unsafe) private static var cache: [String: PlateSet] = [:]

    /// A bundled set's manifest alone, its pictures left undecoded; nil if it is not bundled.
    public static func manifest(_ name: String) -> PlateManifest? {
        guard let url = root?.appendingPathComponent(name).appendingPathComponent("manifest.json"),
            let data = try? Data(contentsOf: url)
        else { return nil }
        return try? JSONDecoder().decode(PlateManifest.self, from: data)
    }

    /// A bundled set by name (`scene-tall`, `tile`), decoded once; nil if it is not bundled or
    /// does not load, which the view draws as nothing rather than eyes floating on nothing.
    public static func set(_ name: String) -> PlateSet? {
        lock.lock()
        defer { lock.unlock() }
        if let hit = cache[name] { return hit }
        guard let dir = root?.appendingPathComponent(name), let manifest = manifest(name)
        else { return nil }
        var plate: [CrosstopherTheme: CGImage] = [:]
        var him: [CrosstopherTheme: CGImage] = [:]
        for theme in [CrosstopherTheme.light, .dark] {
            let files = theme == .light ? manifest.files.light : manifest.files.dark
            if let f = files.plate { plate[theme] = image(dir.appendingPathComponent(f)) }
            if let f = files.him { him[theme] = image(dir.appendingPathComponent(f)) }
        }
        let set = PlateSet(
            manifest: manifest, frames: CrosstopherCamera.frames(for: manifest.geometry),
            plate: plate, him: him)
        cache[name] = set
        return set
    }

    static func image(_ url: URL) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(
            source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
    }
}
