// Four made-up pictures, drawn here, so that a board with a picture on it can be looked at with no server
// (debug builds only). Open the list on a phone with the link crossy://debug?boardPictures=1 (paste it in Notes and
// tap it); =0, or Close the lab, goes back to the app. `-demoBoard 15 -demoPicture night` opens one room.

#if DEBUG
    import CoreGraphics
    import CrossyProtocol
    import Foundation
    import ImageIO
    import UniformTypeIdentifiers

    public enum PictureLab: String, CaseIterable, Identifiable, Sendable {
        /// Paints the black squares alone, and has words for it.
        case rings
        /// Tints open squares, half clear, and its maker did not describe it.
        case leaves
        /// Dark over everything, and a little past the grid's edge.
        case night
        /// Four squares and more past the grid, more on some sides than on others, with something at every edge.
        case border

        public var id: String { rawValue }

        /// The UserDefaults key the link sets.
        public static let key = "debug.boardPictures"
        private static let parameter = "boardPictures"

        /// `crossy://debug?boardPictures=1` turns the lab on, `=0` off. Other links pass by.
        public static func apply(_ url: URL, to defaults: UserDefaults = .standard) {
            guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems else { return }
            switch items.last(where: { $0.name == parameter })?.value {
            case "1": defaults.set(true, forKey: key)
            case "0": defaults.removeObject(forKey: key)
            default: break
            }
        }

        /// The launch line the room opens with: a busy room of four.
        public var arguments: [String] {
            ["-demoRoom", "-demoBoard", "15", "-demoSalience", "plain", "-demoPicture", rawValue]
        }

        /// The picture a launch line names.
        public static func requested(_ arguments: [String]) -> PictureLab? {
            guard let index = arguments.firstIndex(of: "-demoPicture"), arguments.indices.contains(index + 1)
            else { return nil }
            return PictureLab(rawValue: arguments[index + 1])
        }

        /// As a room's pictures: the layer the puzzle would carry, and the bytes the server would send.
        @MainActor
        public func pictures(on puzzle: GridPuzzle) -> BoardPictures {
            let pictures = BoardPictures { _ in self.file(for: puzzle) }
            pictures.lay([layer(on: puzzle)], on: puzzle)
            return pictures
        }

        /// How far it passes the grid's edge, in squares.
        private var past: (left: Double, top: Double, right: Double, bottom: Double) {
            switch self {
            case .rings, .leaves: (0, 0, 0, 0)
            case .night: (0.35, 0.35, 0.35, 0.35)
            case .border: (4, 5, 4.5, 4.25)
            }
        }

        func layer(on puzzle: GridPuzzle) -> ArtLayer {
            let words: String? =
                switch self {
                case .rings: "Rings of orange, pink and plum run across the black squares."
                case .leaves: nil
                case .night: "A night sky with a moon and stars over dark hills."
                case .border: "A wide border of coloured bands with a lamp in the middle of each side."
                }
            return ArtLayer(
                picture: String(repeating: "\(Self.allCases.firstIndex(of: self)!)", count: 64), alt: words,
                frame: ArtFrame(
                    x: -past.left, y: -past.top, w: Double(puzzle.cols) + past.left + past.right,
                    h: Double(puzzle.rows) + past.top + past.bottom))
        }

        /// The bytes of its file.
        func file(for puzzle: GridPuzzle) -> Data? {
            // As sharp as the pictures that come with puzzles, which have about a hundred pixels to a square.
            let side = 100.0
            let width = Int((Double(puzzle.cols) + past.left + past.right) * side)
            let height = Int((Double(puzzle.rows) + past.top + past.bottom) * side)
            let drawn = PictureFile.drawn(width: width, height: height) { context in
                // Squares, from the grid's top left corner.
                context.translateBy(x: 0, y: CGFloat(height))
                context.scaleBy(x: side, y: -side)
                context.translateBy(x: past.left, y: past.top)
                draw(puzzle, context)
            }
            let data = NSMutableData()
            guard let image = drawn?.makeImage(),
                let file = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil)
            else { return nil }
            CGImageDestinationAddImage(file, image, nil)
            return CGImageDestinationFinalize(file) ? data as Data : nil
        }

        private func draw(_ puzzle: GridPuzzle, _ context: CGContext) {
            let (cols, rows) = (Double(puzzle.cols), Double(puzzle.rows))
            func colour(_ hex: UInt32, _ alpha: Double = 1) -> CGColor {
                CGColor(
                    srgbRed: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255,
                    blue: Double(hex & 255) / 255, alpha: alpha)
            }
            func disc(_ x: Double, _ y: Double, _ radius: Double, _ fill: CGColor) {
                context.setFillColor(fill)
                context.fillEllipse(in: CGRect(x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius))
            }
            func clip(black: Bool) {
                context.addRects(
                    (0..<puzzle.cellCount).filter { puzzle.blocks.contains($0) == black }.map {
                        CGRect(x: $0 % puzzle.cols, y: $0 / puzzle.cols, width: 1, height: 1)
                    })
                context.clip()
            }
            switch self {
            case .rings:
                clip(black: true)
                let bands: [UInt32] = [0xF2541B, 0xF78A1D, 0xE8306A, 0x8E1F5C, 0xD81E3A]
                for ring in stride(from: 40, through: 0, by: -1) {
                    disc(cols * 0.3, rows * 0.62, 0.35 + Double(ring) * 0.55, colour(bands[ring % bands.count]))
                }
            case .leaves:
                clip(black: false)
                let tints: [UInt32] = [0x2FA35B, 0xE0A712, 0xD8412F, 0x1F8FA6]
                for (index, at) in [(0.2, 0.22), (0.78, 0.3), (0.3, 0.8), (0.82, 0.84)].enumerated() {
                    for petal in 0..<6 {
                        context.saveGState()
                        context.translateBy(x: cols * at.0, y: rows * at.1)
                        context.rotate(by: Double(petal) * .pi / 3 + Double(index) * 0.4)
                        context.setFillColor(colour(tints[index], 0.42))
                        context.fillEllipse(in: CGRect(x: 0.5, y: -0.85, width: cols * 0.23, height: 1.7))
                        context.restoreGState()
                    }
                }
            case .night:
                context.setFillColor(colour(0x0B1030))
                context.fill(CGRect(x: -1, y: -1, width: cols + 2, height: rows + 2))
                for ring in stride(from: 7, through: 0, by: -1) {
                    disc(cols * 0.72, rows * 0.28, 2.1 + Double(ring) * 1.15, colour(0x3B3F8F, 0.16))
                }
                disc(cols * 0.72, rows * 0.28, 1.9, colour(0xF6E7B8))
                disc(cols * 0.72 - 0.75, rows * 0.28 - 0.4, 1.6, colour(0x141A45))
                for star in 0..<46 {
                    let x = Double((star * 37 + 11) % 100) / 100 * cols
                    let y = Double((star * 53 + 29) % 100) / 100 * rows * 0.62
                    disc(x, y, star % 5 == 0 ? 0.09 : 0.045, colour(0xFFF6D8))
                }
                for (index, hill) in [(0.25, 0x1B2A5E), (0.8, 0x14204A), (0.45, 0x0A1230)].enumerated() {
                    let rise = rows * (0.7 + Double(index) * 0.09)
                    context.setFillColor(colour(UInt32(hill.1)))
                    context.fillEllipse(
                        in: CGRect(x: cols * hill.0 - cols * 0.75, y: rise, width: cols * 1.5, height: rows))
                }
            case .border:
                let all = CGRect(
                    x: -past.left, y: -past.top, width: cols + past.left + past.right,
                    height: rows + past.top + past.bottom)
                // Bands from the edge in, each a square wide, and the outermost another colour again on each side.
                for (index, band) in ([0x2B1B4D, 0xF2541B, 0xF7B21D, 0x1C8C82] as [UInt32]).enumerated() {
                    context.setFillColor(colour(band))
                    context.fill(all.insetBy(dx: Double(index), dy: Double(index)))
                }
                context.setFillColor(colour(0xFFFFFF))
                context.fill(CGRect(x: 0, y: 0, width: cols, height: rows))
                context.setFillColor(colour(0xF7B21D, 0.18))
                context.fill(CGRect(x: 0, y: 0, width: cols, height: rows))
                let lamps: [(x: Double, y: Double, fill: UInt32)] = [
                    (all.minX + 1.4, all.midY, 0xE8306A), (all.maxX - 1.4, all.midY, 0x5AB0F0),
                    (all.midX, all.minY + 1.4, 0x7BD66A), (all.midX, all.maxY - 1.4, 0xFFFFFF),
                ]
                for lamp in lamps {
                    disc(lamp.x, lamp.y, 1.4, colour(0x2B1B4D))
                    disc(lamp.x, lamp.y, 1.1, colour(lamp.fill))
                }
            }
        }
    }
#endif
