// The word a held square lifts off the board (design/solve/ASKING.md A1), drawn by the board's own draw pass
// through the board's own camera, so what lifts is what stood there.

import CoreGraphics
import SwiftUI

@MainActor
struct LiftedWord {
    static let corner: CGFloat = 5

    /// Where the word stands, in the board's view.
    let frame: CGRect
    let picture: AnyView

    func moved(by x: CGFloat) -> LiftedWord {
        LiftedWord(frame: frame.offsetBy(dx: x, dy: 0), picture: picture)
    }

    func image(scale: CGFloat) -> CGImage? {
        let renderer = ImageRenderer(content: picture.frame(width: frame.width, height: frame.height))
        renderer.scale = scale
        return renderer.cgImage
    }

    /// The part of a word that is on the screen: all of one the board shows whole, and as much of a longer
    /// one as the zoomed board has room for. Nil for a word that is off it.
    static func frame(
        of cells: [Int], camera: GridCamera, cols: Int, viewport: CGSize, occlusion: GridOcclusion
    ) -> CGRect? {
        let word = cells.map { GridModule.cellRect($0, cols: cols) }.reduce(CGRect.null) { $0.union($1) }
        guard !word.isNull else { return nil }
        let placed = CGRect(
            x: word.minX * camera.scale + camera.offset.x, y: word.minY * camera.scale + camera.offset.y,
            width: word.width * camera.scale, height: word.height * camera.scale)
        let window = CGRect(
            x: 0, y: occlusion.top, width: viewport.width, height: occlusion.windowHeight(of: viewport))
        let shown = placed.intersection(window)
        return shown.isNull || shown.isEmpty ? nil : shown
    }
}
