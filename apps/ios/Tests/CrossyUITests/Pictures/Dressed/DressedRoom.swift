import CrossyDesign
import CrossyProtocol
import CrossyStore
import Foundation
import SwiftUI

@testable import CrossyUI

#if canImport(AppKit)
    import AppKit
#endif

/// A room on one of the lab's dressed puzzles, with everything in but a few squares, some of it in pencil.
@MainActor
struct DressedRoom {
    let sample: DressedSample
    let store = GameStore()
    let puzzle: GridPuzzle
    /// Open squares with nothing in them.
    let empty: Set<Int>

    init(_ sample: DressedSample, completed: Bool = false, pencil: Set<Int> = []) {
        self.sample = sample
        let plain = sample.puzzle
        var number = 0
        let numbers = (0..<plain.cellCount).reduce(into: [Int: Int]()) { found, cell in
            func isOpen(_ cell: Int, _ inside: Bool) -> Bool { inside && !plain.blocks.contains(cell) }
            guard !plain.blocks.contains(cell) else { return }
            let across = !isOpen(cell - 1, cell % plain.cols > 0) && isOpen(cell + 1, cell % plain.cols < plain.cols - 1)
            let down = !isOpen(cell - plain.cols, cell >= plain.cols)
                && isOpen(cell + plain.cols, cell + plain.cols < plain.cellCount)
            guard across || down else { return }
            number += 1
            found[cell] = number
        }
        puzzle = GridPuzzle(rows: plain.rows, cols: plain.cols, blocks: plain.blocks, numbers: numbers)
        let solution = sample.solution
        let empty = completed ? [] : Set(solution.keys.filter { $0 % 5 == 3 })
        self.empty = empty
        store.receive(
            .welcome(
                .init(
                    protocolVersion: 1, selfIdentity: .init(userId: "you", role: .host),
                    board: .init(
                        seq: 400, status: completed ? .completed : .ongoing, firstFillAt: "2026-07-07T19:02:11Z",
                        completedAt: completed ? "2026-07-07T19:32:11Z" : nil, abandonedAt: nil,
                        cells: (0..<puzzle.cellCount).map { cell in
                            let letter = empty.contains(cell) ? nil : solution[cell]
                            return .init(
                                v: letter, by: letter == nil ? nil : "you", p: pencil.contains(cell))
                        },
                        participants: [
                            .init(userId: "you", displayName: "You", color: "#7F77DD", role: .host, connected: true),
                            .init(userId: "bee", displayName: "Bee", color: "#2B9C8F", role: .solver, connected: true),
                        ],
                        cursors: [.init(userId: "bee", cell: 94, direction: .across)], recentCommandIds: [],
                        stats: nil))))
    }

    /// As the room's own pictures, drawn and ready on this ground.
    func pictures(on ground: GridGround) async -> BoardPictures {
        let pictures = BoardPictures { sample.picture($0) }
        pictures.lay(sample.art, on: puzzle)
        await pictures.prepare(on: ground, isPlain: false, displayScale: 3)
        return pictures
    }

    func board(
        _ pictures: BoardPictures?, _ ground: GridGround, selection: GridSelection? = nil, camera: GridCamera? = nil
    ) -> CrossyGridView {
        CrossyGridView(
            store: store, puzzle: puzzle, ground: ground, selection: selection, initialCamera: camera
        ) { _ in }
        .pictured(pictures?.art(on: ground), words: nil, reach: pictures?.reach ?? .none)
    }
}

#if canImport(AppKit)
    /// A view drawn to pixels, `scale` to a point.
    @MainActor
    struct Pixels {
        let image: NSBitmapImageRep
        let scale: CGFloat

        init(_ view: some View, _ size: CGSize, scale: CGFloat = 3, dark: Bool = false) {
            let host = NSHostingView(rootView: view.environment(\.displayScale, scale))
            host.frame = CGRect(origin: .zero, size: size)
            host.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
            let made = NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(size.width * scale), pixelsHigh: Int(size.height * scale),
                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                bytesPerRow: 0, bitsPerPixel: 0)!
            image = made.retagging(with: .sRGB)!
            image.size = size
            host.layoutSubtreeIfNeeded()
            host.cacheDisplay(in: host.bounds, to: image)
            self.scale = scale
        }

        /// The color at a place, in points.
        func at(_ x: CGFloat, _ y: CGFloat) -> CrossyDesign.RGBColor {
            let at = Int(y * scale) * image.bytesPerRow + Int(x * scale) * 4
            let bytes = image.bitmapData!
            return CrossyDesign.RGBColor(red: bytes[at], green: bytes[at + 1], blue: bytes[at + 2])
        }

        /// Where somebody looks at them: stills are written when `DRESSED_STILLS` names a folder.
        static var stills: URL? {
            ProcessInfo.processInfo.environment["DRESSED_STILLS"].map { URL(fileURLWithPath: $0, isDirectory: true) }
        }
        func write(_ name: String) throws {
            guard let folder = Self.stills else { return }
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try image.representation(using: .png, properties: [:])?.write(
                to: folder.appendingPathComponent("\(name).png"))
        }
    }
#endif
