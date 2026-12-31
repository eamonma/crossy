// The grid's letters and black squares on their way: a scene the drawing reads, moved a frame at
// a time while anything in it is not yet where it should be, and the play of autofill's story
// into it. The arithmetic is StudioScene and StudioFillPlay, in CrossyUI, where its tests are.

#if os(iOS)
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

@MainActor @Observable
final class StudioInk {
    /// What is drawn this frame. Only the drawing reads it, so a letter on its way redraws the
    /// grid and no more.
    private(set) var scene = StudioScene(count: 0)
    /// Autofill's letters are arriving.
    private(set) var playing = false
    /// Reduce Motion: letters and black squares fade where they are, with none after another.
    @ObservationIgnored var still = false {
        didSet { if still, still != oldValue { scene.settle() } }
    }
    @ObservationIgnored private var play: StudioFillPlay?
    @ObservationIgnored private var searching = false
    @ObservationIgnored private var after: (() -> Void)?
    @ObservationIgnored private var link: CADisplayLink?
    @ObservationIgnored private var last: CFTimeInterval = 0

    /// A puzzle as it is, with no movement.
    func open(_ view: StudioView) {
        scene = StudioScene(count: view.cols * view.rows)
        scene.set(letters: view.letters, suggested: view.suggested, blocks: view.blocks, loose: view.suggestedBlocks)
    }

    /// The puzzle changed. Whatever is not yet as the puzzle has it goes there: an entry's letters
    /// one after another from its first square, anything wider outward from the cursor, and a
    /// black square's matching squares a moment after the square that was pressed.
    func took(_ view: StudioView, cursor: Int, entry: [Int], touched: Set<Int>) {
        guard scene.squares.count == view.cols * view.rows else { return open(view) }
        guard play == nil else { return }
        var letters: [Int] = [], blocks: [Int] = []
        for q in scene.squares.indices {
            let on = view.blocks.contains(q)
            if scene.isBlack(q) != on || on && scene.isLoose(q) != view.suggestedBlocks.contains(q) { blocks.append(q) }
            if scene.letter(q) != view.letters[q] || (!view.letters[q].isEmpty && (scene.squares[q].ownTo == 0) != view.suggested.contains(q)) {
                letters.append(q)
            }
        }
        guard !letters.isEmpty || !blocks.isEmpty else { return }
        let cols = view.cols
        func away(_ q: Int, _ from: Int) -> Double { Double(abs(q % cols - from % cols) + abs(q / cols - from / cols)) }
        let along = Set(letters).isSubset(of: entry) && letters.count > 1
        for q in letters {
            let delay = still || letters.count == 1 ? 0 : along ? Double(entry.firstIndex(of: q) ?? 0) * 22 : min(380, away(q, cursor) * 16)
            let own = !view.suggested.contains(q)
            if scene.letter(q) != view.letters[q] {
                scene.write(q, view.letters[q], own: own, delay: delay, from: letters.count == 1 && own ? 0.72 : 0)
            } else {
                scene.keep(q, own: own, delay: delay)
            }
        }
        let centre = blocks.count > 8 ? (view.rows / 2) * cols + cols / 2 : cursor
        for q in blocks {
            let on = view.blocks.contains(q)
            let delay = still ? 0 : blocks.count > 8 ? min(420, away(q, centre) * 18) : touched.contains(q) || touched.isEmpty ? 0 : 70
            scene.blacken(q, on, loose: view.suggestedBlocks.contains(q), delay: delay, pops: !still)
        }
        wake()
    }

    // MARK: Autofill

    /// A search began. `own`: squares whose letters are the maker's. `again`: letters an earlier
    /// fill suggested there, which leave as this one begins. `goesOn`: it is an earlier search, going on
    /// from what the grid has.
    func begin(cols: Int, own: Set<Int>, again: Set<Int>, _ story: DeskStory?, goesOn: Bool) {
        play = StudioFillPlay(cols: cols, skip: own)
        searching = true
        playing = true
        if let story { tell(story) }
        if goesOn {
            play?.passOver()
        } else {
            for q in again where q < scene.squares.count { scene.write(q, "", own: false) }
        }
        wake()
    }
    /// What the search did since it last said.
    func tell(_ story: DeskStory) {
        guard play != nil else { return }
        if let slots = story.entries { play?.story.slots = slots }
        play?.story.feed(story.steps)
        if let settled = story.settled { play?.story.settled = settled }
        wake()
    }
    /// The search is over. `then` runs once its last letter is in the grid.
    func end(then: @escaping () -> Void) {
        guard var p = play, searching else { return then() }
        searching = false
        after = then
        if still {
            p.jump(into: &scene)
        } else {
            p.finish(StudioFillPlay.finishTime(letters: p.left))
        }
        play = p
        wake()
    }
    /// No more of it: what the puzzle has is drawn next.
    func drop() {
        play = nil
        searching = false
        after = nil
        playing = false
    }
    var isSearching: Bool { searching }

    // MARK: Time

    private func wake() {
        guard link == nil else { return }
        let l = CADisplayLink(target: StudioInkTick { [weak self] in self?.tick($0) }, selector: #selector(StudioInkTick.tick))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
        l.add(to: .main, forMode: .common)
        link = l
        last = 0
    }
    private func tick(_ l: CADisplayLink) {
        let dt = min(1000 * (last == 0 ? l.targetTimestamp - l.timestamp : l.targetTimestamp - last), 50)
        last = l.targetTimestamp
        var next = scene
        if var p = play {
            if searching { p.follow(dt, into: &next) } else { p.tick(dt, into: &next) }
            play = p
        }
        next.step(dt)
        scene = next
        if let p = play, p.done, !searching {
            play = nil
            playing = false
            let then = after
            after = nil
            then?()
        }
        if scene.still, play == nil {
            link?.invalidate()
            link = nil
        }
    }
}

/// A display link holds on to its target, so the target is this.
@MainActor private final class StudioInkTick: NSObject {
    let act: (CADisplayLink) -> Void
    init(_ act: @escaping (CADisplayLink) -> Void) { self.act = act }
    @objc func tick(_ l: CADisplayLink) { act(l) }
}
#endif
