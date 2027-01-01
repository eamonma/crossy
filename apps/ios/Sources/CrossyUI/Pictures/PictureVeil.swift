// How much of a picture is held back under the letters (PROTOCOL.md section 12, "A picture on the board").
// The open squares get one veil of their own plain colour over it, only as strong as the letters need: none over
// a pale tint by day, and none ever on the black squares, which hold no letter. A number and a pencilled letter
// are fainter than ink by design, and would ask for so much that no picture was left. They stand on a rim of
// the square's own colour (PictureRims). The twin of apps/web/src/art/veil.ts.

import CoreGraphics
import CrossyDesign
import CrossyProtocol

enum PictureVeil {
    /// The contrast a letter keeps over any picture (WCAG 1.4.3).
    static let letterFloor = 4.5
    /// Before a picture is measured, or where it cannot be: enough over any picture, by day and by night.
    static let full = 0.76
    /// How much of the open squares a colour, with every rarer one, must cover to count. The stars of a night
    /// sky are no reason to hide the sky: a letter that meets one has its rim.
    private static let rare = 0.02

    /// The least veil of `square` under which a letter keeps its contrast on every one of these colours.
    static func strength(over colours: [RGBColor], square: RGBColor, letter: RGBColor) -> Double {
        for step in 0..<50 {
            let veil = Double(step) / 50
            let reads = colours.allSatisfy {
                $0.mixed(toward: square, amount: veil).contrast(with: letter) >= letterFloor
            }
            if reads { return veil }
        }
        return 1
    }

    /// The same for a picture that lies on this board.
    static func strength(of image: CGImage, at frame: ArtFrame, on puzzle: GridPuzzle, _ ground: GridGround) -> Double {
        // The points at a square's very edge are left out: they hold its line.
        let (points, grid) = (12, GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
        guard let canvas = DrawnCanvas.make(CGRect(origin: .zero, size: grid), points: points), let data = canvas.data
        else { return full }
        canvas.setFillColor(ground.board.cell.solid())
        canvas.fill(CGRect(origin: .zero, size: grid))
        canvas.lay(image, in: frame.rect)
        let (width, line) = (canvas.width, canvas.bytesPerRow)
        let pixels = [UInt8](UnsafeRawBufferPointer(start: data, count: line * canvas.height))
        let colours = colours(of: pixels) { at in
            let (x, y) = (at % width, at / width)
            return (1..<(points - 1)).contains(x % points) && (1..<(points - 1)).contains(y % points)
                && !puzzle.blocks.contains(y / points * puzzle.cols + x / points)
        }
        return strength(over: colours, square: ground.board.cell, letter: ground.tokens.ink)
    }

    /// Each colour of these RGBA pixels once, near ones as one, so that a photograph is as quick as a flat tint.
    static func colours(of pixels: [UInt8], where isWanted: (Int) -> Bool) -> [RGBColor] {
        var found: [Int: Int] = [:]
        var seen: [(colour: RGBColor, times: Int)] = []
        var points = 0
        for at in 0..<(pixels.count / 4) where isWanted(at) {
            points += 1
            let colour = RGBColor(red: pixels[at * 4], green: pixels[at * 4 + 1], blue: pixels[at * 4 + 2])
            let key = Int(colour.red >> 3) << 10 | Int(colour.green >> 3) << 5 | Int(colour.blue >> 3)
            if let index = found[key] {
                seen[index].times += 1
            } else {
                found[key] = seen.count
                seen.append((colour, 1))
            }
        }
        var covered = 0
        return seen.sorted { $0.times < $1.times }.filter {
            covered += $0.times
            return Double(covered) > Double(points) * rare
        }.map(\.colour)
    }
}
