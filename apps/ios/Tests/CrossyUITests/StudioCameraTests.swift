// The Studio's grid camera. What must hold: a square's size changes only under a
// pinch, a pinch starts and stays at the point between the fingers, and the grid does not jump
// when a keyboard covers part of it.

import CoreGraphics
import Testing

@testable import CrossyUI

@Suite struct StudioCameraTests {
    static let rooms = [
        StudioRoom(cols: 15, rows: 15, size: CGSize(width: 390, height: 390)),
        StudioRoom(cols: 21, rows: 21, size: CGSize(width: 440, height: 440)),
        StudioRoom(cols: 5, rows: 5, size: CGSize(width: 390, height: 390)),
        StudioRoom(cols: 25, rows: 25, size: CGSize(width: 390, height: 390)),
        StudioRoom(cols: 15, rows: 13, size: CGSize(width: 390, height: 338)),
    ]
    private func near(_ a: CGFloat, _ b: CGFloat, _ by: CGFloat = 0.001) -> Bool { abs(a - b) < by }
    private func near(_ a: StudioCamera, _ b: StudioCamera, _ by: CGFloat = 0.001) -> Bool {
        near(a.cell, b.cell, by) && near(a.x, b.x, by) && near(a.y, b.y, by)
    }
    private func across(_ row: Int, _ cols: ClosedRange<Int>, _ room: StudioRoom, at: Int = 0) -> StudioInHand {
        let list = cols.map { row * room.cols + $0 }
        return StudioInHand(squares: list, cursor: list[at])
    }
    /// The part of the grid under a point of the window, in squares.
    private func under(_ p: CGPoint, _ c: StudioCamera) -> CGPoint { CGPoint(x: (p.x - c.x) / c.cell, y: (p.y - c.y) / c.cell) }

    // MARK: Ends

    @Test(arguments: rooms) func theWholeGridFillsItsWindow(_ room: StudioRoom) {
        let c = StudioCamera.whole(in: room)
        #expect(near(c.cell * CGFloat(room.cols), room.size.width) || near(c.cell * CGFloat(room.rows), room.size.height))
        #expect(c.x >= -0.001 && c.y >= -0.001)
        #expect(room.most >= 72 && room.most >= room.whole * 1.5)
    }

    // MARK: A pinch

    @Test(arguments: rooms) func aPinchBeginsWhereTheGridIs(_ room: StudioRoom) {
        let p = CGPoint(x: 91, y: 203)
        var covered = room
        covered.cover = 170
        // At rest, zoomed in, slid for a keyboard, and caught while past each end.
        let starts = [
            (StudioCamera.whole(in: room), room), (StudioCamera(cell: 50, x: -30, y: -20), room),
            (StudioCamera(cell: room.whole, x: 0, y: -120), covered),
            (StudioCamera(cell: room.whole * 0.9, x: 25, y: 14), room), (StudioCamera(cell: room.most * 1.1, x: 18, y: -9), room),
        ]
        for (c, r) in starts { #expect(near(c.pinched(by: 1, from: p, to: p, in: r), c)) }
    }

    @Test(arguments: rooms) func thePointBetweenTheFingersStaysBetweenThem(_ room: StudioRoom) {
        let from = CGPoint(x: 260, y: 110), start = StudioCamera.whole(in: room).pinched(by: 1.2, from: from, to: from, in: room)
        for (scale, to) in [(1.05, CGPoint(x: 262, y: 108)), (1.2, CGPoint(x: 255, y: 118))] {
            let c = start.pinched(by: scale, from: from, to: to, in: room)
            #expect(near(c.cell, start.cell * scale))
            #expect(near(under(to, c).x, under(from, start).x) && near(under(to, c).y, under(from, start).y))
        }
    }

    @Test(arguments: rooms) func aPinchResistsPastEachEnd(_ room: StudioRoom) {
        let p = CGPoint(x: 195, y: 160), whole = StudioCamera.whole(in: room)
        let out = whole.pinched(by: 0.5, from: p, to: p, in: room), further = whole.pinched(by: 0.3, from: p, to: p, in: room)
        #expect(out.cell < room.whole && out.cell > room.whole * 0.75 && further.cell < out.cell)
        let most = StudioCamera(cell: room.most, x: -40, y: -40)
        let past = most.pinched(by: 2, from: p, to: p, in: room)
        #expect(past.cell > room.most && past.cell < room.most * 1.3)
    }

    @Test func twoFingersPullTheGridPastItsEdgeWithResistance() {
        let room = Self.rooms[0], from = CGPoint(x: 100, y: 100)
        let c = StudioCamera(cell: 50).pinched(by: 1, from: from, to: CGPoint(x: 200, y: 60), in: room)
        #expect(c.x > 20 && c.x < 60)
        #expect(near(c.y, -40))
    }

    // MARK: Coming to rest

    @Test(arguments: rooms) func theGridSettlesInsideItsEnds(_ room: StudioRoom) {
        let p = CGPoint(x: 195, y: 160)
        for start in [
            StudioCamera.whole(in: room).pinched(by: 0.5, from: p, to: p, in: room),
            StudioCamera(cell: room.most, x: -40, y: -40).pinched(by: 2, from: p, to: p, in: room),
            StudioCamera(cell: min(48, room.most), x: 40, y: -20),
        ] {
            var g = StudioGlide(from: start, velocity: CGVector(dx: 1800, dy: -2400), about: p)
            var frames = 0, last = start
            while g.step(1 / 60, in: room), frames < 400 {
                // No frame moves the grid further than the fingers were moving it, with room for the settle.
                #expect(hypot(g.camera.x - last.x, g.camera.y - last.y) < 120)
                last = g.camera
                frames += 1
            }
            #expect(frames < 300)
            #expect(near(g.camera, g.camera.clamped(in: room)))
            #expect(g.camera.cell >= room.whole - 0.001 && g.camera.cell <= room.most + 0.001)
        }
    }

    @Test func aSlideReachesItsPlaceAndNeverPassesIt() {
        let room = Self.rooms[0], end = StudioCamera(cell: 26, x: 0, y: -120)
        var g = StudioGlide(from: .whole(in: room), to: end), last: CGFloat = 0, frames = 0
        while g.step(1 / 60, in: room), frames < 200 {
            #expect(g.camera.cell == 26)
            #expect(g.camera.y <= last && g.camera.y >= -120)
            last = g.camera.y
            frames += 1
        }
        #expect(g.camera == end && frames < 60)
    }

    // MARK: Something covers the grid

    @Test(arguments: rooms) func aCoverSlidesTheGridAndNeverResizesIt(_ room: StudioRoom) {
        let last = across(room.rows - 1, 0...2, room), first = across(0, 0...2, room)
        for own in [StudioCamera.whole(in: room), StudioCamera(cell: min(48, room.most), x: -31, y: -57).clamped(in: room)] {
            for hand in [first, last] {
                var place = StudioPlace(room: room, own: own)
                place.follow(hand)
                let before = place.rest
                // The keyboard rises, a suggestion line comes and goes, the clue takes a second line.
                for cover in [40, 120, 200, 180, 214] as [CGFloat] {
                    place.cover(cover, hand)
                    #expect(place.rest.cell == before.cell && place.rest.x == before.x)
                    #expect(place.rest.y <= before.y)
                }
                let bottom = place.rest.y + CGFloat(hand.cursor / room.cols + 1) * place.rest.cell
                #expect(bottom <= room.size.height - 214 + 0.001)
                place.cover(0, hand)
                #expect(place.rest == before)
            }
        }
    }

    /// The drawing and the cover move on one animation, so one fraction stands for both.
    @Test(arguments: rooms) func theEntryInHandIsNeverHiddenWhileTheKeyboardMoves(_ room: StudioRoom) {
        for own in [StudioCamera.whole(in: room), StudioCamera(cell: max(48, room.whole), x: -31, y: -57).clamped(in: room)] {
            for row in 0..<room.rows {
                let hand = across(row, 0...2, room)
                var place = StudioPlace(room: room, own: own)
                place.follow(hand)
                let home = place.rest
                var shown = home, lift: CGFloat = 0, was: CGFloat = 0
                for cover in [173, 212, 173, 0] as [CGFloat] {
                    let s = place.slide(under: cover, hand, from: shown, lift: lift)
                    #expect(near(s.drawn.y - s.from, shown.y) && s.drawn.x == shown.x && s.drawn.cell == shown.cell)
                    for k in stride(from: 0, through: 1, by: 0.05) as StrideThrough<CGFloat> {
                        let up = s.from + (s.to - s.from) * k, covered = was + (cover - was) * k, y = s.drawn.y - up
                        let top = y + CGFloat(row) * home.cell
                        #expect(top > -0.001 && top + home.cell <= room.size.height - covered + 0.001)
                        // The drawing reaches down to the cover, and has nothing missing above.
                        #expect(up > -0.001 && up <= covered + 0.001)
                    }
                    shown = s.drawn
                    shown.y -= s.to
                    lift = s.to
                    was = cover
                    #expect(near(shown, place.rest))
                }
                #expect(near(shown, home) && lift == 0)
            }
        }
    }

    @Test func aKeyboardThatRisesDrawsNothingAgain() {
        let room = Self.rooms[0], hand = across(12, 0...4, room)
        var place = StudioPlace(room: room)
        let s = place.slide(under: 173, hand, from: place.rest, lift: 0)
        #expect(s.drawn == .whole(in: room) && s.from == 0 && s.to > 0)
    }

    @Test func theDeckCoversTheGridByItsOwnHeightAndNoMore() {
        let deck = StudioDeck(full: 709, grid: 390, needs: 170)
        #expect(deck.top(free: 709) == 390)
        #expect(deck.top(free: 387) == 217)
        #expect(deck.top(free: 180) == 64)
        #expect(StudioDeck(full: 709, grid: 390, needs: 170, gives: false).top(free: 387) == 390)
    }

    @Test func aCoverMovesNothingWhenTheEntryIsInSight() {
        let room = Self.rooms[0]
        var place = StudioPlace(room: room)
        place.cover(200, across(3, 0...14, room))
        #expect(place.rest == .whole(in: room))
    }

    @Test func aCoverSlidesTheGridOnlyAsFarAsTheEntryNeeds() {
        let room = Self.rooms[0]
        var place = StudioPlace(room: room)
        place.cover(200, across(8, 0...14, room))
        // Row 9 ends at 234 of the 190 points in sight, with 8 to spare below it.
        #expect(near(place.rest.y, 190 - 8 - 234))
    }

    @Test func aPinchUnderACoverIsThePersonsOwnPlace() {
        let room = Self.rooms[0], hand = across(12, 0...4, room)
        var place = StudioPlace(room: room)
        place.cover(200, hand)
        let p = CGPoint(x: 80, y: 90)
        place.left(at: place.rest.pinched(by: 2, from: p, to: p, in: place.room))
        #expect(near(place.rest.cell, 52))
        place.cover(0, hand)
        #expect(near(place.rest.cell, 52) && place.rest == place.rest.clamped(in: room))
    }

    // MARK: The entry in hand

    @Test func theLeastMoveShowsTheWholeEntry() {
        let room = Self.rooms[0], c = StudioCamera(cell: 48, x: -100, y: -100)
        // In sight already.
        #expect(c.showing(across(4, 3...6, room), in: room) == c)
        // Two squares past the right edge.
        let right = c.showing(across(4, 7...11, room), in: room)
        #expect(near(right.x, 390 - 8 - 12 * 48) && right.y == c.y && right.cell == 48)
        // Too long to frame, so the cursor's square is shown.
        let long = c.showing(across(4, 0...14, room, at: 14), in: room)
        #expect(near(long.x, 390 - 15 * 48))
    }

    @Test func typingAcrossAnEntryInSightMovesNothing() {
        let room = Self.rooms[0]
        var place = StudioPlace(room: room, own: StudioCamera(cell: 48, x: -100, y: -100))
        for at in 0..<6 {
            place.follow(across(5, 3...8, room, at: at))
            #expect(place.rest == StudioCamera(cell: 48, x: -100, y: -100))
        }
    }

    // MARK: The window changes

    @Test func aWholeGridStaysWholeAndAZoomKeepsItsSquares() {
        let room = Self.rooms[0], wide = StudioRoom(cols: 15, rows: 15, size: CGSize(width: 440, height: 440)), hand = across(0, 0...3, room)
        var a = StudioPlace(room: room)
        a.resize(wide, hand)
        #expect(a.rest == .whole(in: wide))
        var b = StudioPlace(room: room, own: StudioCamera(cell: 48, x: -10, y: -10))
        b.resize(wide, hand)
        #expect(b.rest.cell == 48)
    }

    // MARK: The lens

    /// A 15 by 15 whole in a 440 point window, and a glass that may rise 58 points over it.
    private static let lensGrid = CGRect(x: 0, y: 0, width: 440, height: 440)
    private static let lensBounds = CGRect(x: 0, y: -58, width: 440, height: 498)
    private func lens(_ x: CGFloat, _ y: CGFloat) -> StudioLensPlace {
        StudioLensPlace(finger: CGPoint(x: x, y: y), grid: Self.lensGrid, cell: 440 / 15, bounds: Self.lensBounds)
    }
    /// Where a point of the grid is drawn in the glass, from the glass's own corner.
    private func drawn(_ p: CGPoint, _ l: StudioLensPlace) -> CGPoint {
        CGPoint(x: (p.x - l.middle.x) * l.scale + l.glass.width / 2, y: (p.y - l.middle.y) * l.scale + l.glass.height / 2)
    }

    @Test func theGlassFollowsTheFingerAndNotTheSquares() {
        // Across one square in quarter points: the glass and what it shows move as the finger does.
        var last = lens(200, 250)
        for step in 1...120 {
            let x = 200 + CGFloat(step) * 0.25, l = lens(x, 250)
            #expect(near(l.glass.midX - last.glass.midX, 0.25) && near(l.middle.x - last.middle.x, 0.25))
            #expect(near(l.middle.x, x) && near(l.glass.midX, x))
            last = l
        }
    }

    @Test func theFingerNeverHidesTheSquareItMeans() {
        for y in stride(from: CGFloat(1), through: 439, by: 3) {
            for x in stride(from: CGFloat(1), through: 439, by: 7) {
                let l = lens(x, y)
                // The square under the finger is whole in the glass.
                let col = floor(x / (440 / 15)), row = floor(y / (440 / 15)), cell = CGFloat(440) / 15
                let a = drawn(CGPoint(x: col * cell, y: row * cell), l), b = drawn(CGPoint(x: (col + 1) * cell, y: (row + 1) * cell), l)
                #expect(a.x >= -0.01 && b.x <= l.glass.width + 0.01, "x \(x) y \(y)")
                // The glass is over the finger, on the screen, under the status bar.
                #expect(l.glass.minX >= 6 && l.glass.maxX <= 434 && l.glass.minY >= -58)
                #expect(l.glass.maxY <= y - 4, "x \(x) y \(y)")
                // From the third row down the glass has its whole height and its air, and the
                // square is whole in it from top to bottom.
                guard row >= 2 else { continue }
                #expect(l.glass.maxY <= y - StudioLensPlace.liftLeast && l.glass.height == StudioLensPlace.height)
                #expect(a.y >= -0.01 && b.y <= l.glass.height + 0.01, "x \(x) y \(y)")
            }
        }
    }

    @Test func theGlassIsFullOfGridAtTheGridsEdges() {
        for p in [CGPoint(x: 2, y: 200), CGPoint(x: 438, y: 200), CGPoint(x: 200, y: 438), CGPoint(x: 200, y: 2)] {
            let l = lens(p.x, p.y)
            let a = drawn(CGPoint(x: 0, y: 0), l), b = drawn(CGPoint(x: 440, y: 440), l)
            // No more than a strip of ground past the grid's edge.
            #expect(a.x <= 10 && a.y <= 10 && b.x >= l.glass.width - 10 && b.y >= l.glass.height - 10)
        }
    }

    @Test func nearTheTopTheGlassGivesUpHeightAndNeverJumps() {
        #expect(lens(200, 300).glass.height == StudioLensPlace.height)
        #expect(lens(200, 10).glass.height == StudioLensPlace.least)
        var last = lens(200, 200)
        for y in stride(from: CGFloat(199), through: 0, by: -1) {
            let l = lens(200, y)
            #expect(abs(l.glass.minY - last.glass.minY) <= 1.01 && abs(l.glass.maxY - last.glass.maxY) <= 1.01)
            #expect(abs(drawn(CGPoint(x: 200, y: y), l).y - drawn(CGPoint(x: 200, y: y + 1), last).y) <= 2.5)
            last = l
        }
    }

    @Test func aSquareInTheGlassIsLargeEnoughToRead() {
        #expect(near(lens(200, 200).scale * 440 / 15, StudioLensPlace.square))
        // Squares nearly large enough to press are still made larger.
        let l = StudioLensPlace(finger: CGPoint(x: 200, y: 200), grid: Self.lensGrid, cell: 39, bounds: Self.lensBounds)
        #expect(l.scale >= 1.2)
    }
}
