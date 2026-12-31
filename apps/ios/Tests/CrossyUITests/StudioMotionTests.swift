// The Studio's moving grid. What must hold: a letter that changes its mind halfway
// does not jump, every step of a fill's story is played once and in order, the time at the end
// goes to the letters that lasted, and the card and the keys keep their places on every phone.

import CoreGraphics
import Testing

@testable import CrossyUI

@Suite struct StudioMotionTests {
    // MARK: The scene

    @Test func aLetterComesInAndComesToRest() {
        var scene = StudioScene(count: 9)
        scene.write(4, "A", own: true)
        #expect(!scene.still)
        scene.step(16)
        let early = scene.squares[4].ink
        #expect(early > 0 && early < 1)
        for _ in 0..<120 { scene.step(16) }
        #expect(scene.squares[4].ink == 1 && scene.squares[4].fresh == 0)
        #expect(scene.still)
    }

    @Test func aLetterTakenOutHalfwayFadesFromWhereItWas() {
        var scene = StudioScene(count: 9)
        scene.write(4, "A", own: false)
        scene.step(40)
        let was = scene.squares[4].ink
        scene.write(4, "", own: false)
        scene.step(1)
        #expect(scene.squares[4].letter == "A")
        #expect(abs(scene.squares[4].ink - was) < 0.05)
        for _ in 0..<120 { scene.step(16) }
        #expect(scene.squares[4].letter.isEmpty && scene.still)
    }

    @Test func aSuggestedBlackSquareIsLooseAndGrowsIntoItsSquareWhenItIsTheMakers() {
        var scene = StudioScene(count: 9)
        scene.blacken(4, true, loose: true)
        for _ in 0..<120 { scene.step(16) }
        #expect(scene.isLoose(4) && scene.still)
        #expect(abs(scene.squares[4].side - 13 / 18) < 0.001)
        scene.blacken(4, true)
        scene.step(16)
        let side = scene.squares[4].side
        #expect(side > 13 / 18 && side < 1, "it goes from where it was")
        for _ in 0..<120 { scene.step(16) }
        #expect(scene.squares[4].side == 1 && scene.still && !scene.isLoose(4))
    }

    @Test func aLooseBlackSquareLeavesAsItWasAndReduceMotionMovesNone() {
        var scene = StudioScene(count: 9)
        scene.set(letters: [], suggested: [], blocks: [2, 4], loose: [4])
        scene.blacken(4, false)
        scene.step(16)
        #expect(scene.squares[4].loose == 1)
        scene.blacken(2, true, loose: true)
        scene.settle()
        #expect(scene.still && scene.squares[4].side == 0)
        #expect(abs(scene.squares[2].side - 13 / 18) < 0.001)
    }

    @Test func aLaterWriteWaitsItsTurnAndTheLastWordWins() {
        var scene = StudioScene(count: 9)
        scene.write(2, "B", own: false, delay: 100)
        #expect(scene.squares[2].ink == 0 && scene.letter(2) == "B")
        scene.step(50)
        #expect(scene.squares[2].letter.isEmpty)
        scene.write(2, "C", own: false)
        scene.step(60)
        #expect(scene.squares[2].letter == "C")
    }

    @Test func settleLeavesEverythingAtItsEnd() {
        var scene = StudioScene(count: 9)
        scene.write(1, "A", own: false, delay: 300)
        scene.blacken(3, true, delay: 70)
        scene.keep(1, own: true, delay: 400)
        scene.settle()
        #expect(scene.still)
        #expect(scene.squares[1].letter == "A" && scene.squares[1].ink == 1 && scene.squares[1].own == 1)
        #expect(scene.squares[3].black == 1)
    }

    // MARK: The story

    /// Three steps on a 3 by 3: CAT goes in across the top, comes out, and COT goes in to stay.
    private func story() -> StudioFillStory {
        var s = StudioFillStory()
        s.slots = [[0, 1, 2], [1, 4, 7]]
        s.feed([0, 0, 3, 0, 67, 1, 65, 2, 84, 0])
        s.feed([1, 1, 0, 3, 65, 80, 69, 0, 0, 3, 0, 0, 1, 0, 2, 0, 0])
        s.feed([0, 0, 3, 0, 67, 1, 79, 2, 84, 0])
        s.settled = [3, 3, 3, -1, -1, -1, -1, -1, -1]
        return s
    }

    @Test func theEngineTellsAStoryInNumbers() {
        let s = story()
        #expect(s.steps.count == 4)
        #expect(s.steps[0].changes.map(\.letter) == ["C", "A", "T"])
        #expect(s.steps[1].dead && s.steps[1].word == "APE" && s.steps[1].changes.isEmpty)
        #expect(s.steps[2].changes.map(\.letter) == ["", "", ""])
    }

    @Test func theTimeAtTheEndGoesToTheLettersThatLasted() {
        let at = story().schedule(from: 0, ms: 1000)
        #expect(at.count == 4)
        #expect(at == at.sorted())
        #expect(abs(at[3] - 1000) < 0.001)
        // Three steps that did not last share less time than the one that did.
        #expect(at[2] < at[3] - at[2])
    }

    @Test func everyStepIsPlayedOnceAndTheLastLettersStay() {
        var play = StudioFillPlay(cols: 3, skip: [])
        play.story = story()
        var scene = StudioScene(count: 9)
        play.finish(600)
        var ticks = 0
        while !play.done, ticks < 200 {
            play.tick(16, into: &scene)
            scene.step(16)
            ticks += 1
        }
        #expect(play.done && play.at == 4)
        for _ in 0..<120 { scene.step(16) }
        #expect([0, 1, 2].map { scene.squares[$0].letter } == ["C", "O", "T"])
        #expect(scene.squares[0].own == 0)
    }

    @Test func theMakersLettersAreNotAutofillsToDraw() {
        var play = StudioFillPlay(cols: 3, skip: [0])
        play.story = story()
        var scene = StudioScene(count: 9)
        scene.write(0, "C", own: true)
        play.jump(into: &scene)
        #expect(play.done)
        scene.settle()
        #expect(scene.squares[0].own == 1 && scene.squares[1].letter == "O")
    }

    @Test func followingARunningSearchCatchesUp() {
        var play = StudioFillPlay(cols: 3, skip: [])
        play.story = story()
        var scene = StudioScene(count: 9)
        for _ in 0..<400 { play.follow(16, into: &scene) }
        #expect(play.at == 4 && !play.done)
    }

    // MARK: The frame

    @Test(arguments: [CGSize(width: 390, height: 709), CGSize(width: 402, height: 724), CGSize(width: 440, height: 806), CGSize(width: 375, height: 603)])
    func theBandsTileTheScreenAndTheCardHasRoom(size: CGSize) {
        for (cols, rows) in [(15, 15), (21, 21), (5, 5), (15, 13)] {
            let l = StudioLayout(size: size, cols: cols, rows: rows)
            #expect(l.grid.minY >= 0 && l.grid.maxY <= l.card.minY)
            #expect(l.card.height >= 64 && l.card.maxY <= l.letters.minY)
            #expect(l.letters.maxY <= l.bottomRow.minY && l.bottomRow.maxY <= size.height)
            #expect(l.grid.height >= 200)
            let k = l.bottomKeys
            #expect(abs(k.autofill.maxX - l.bottomRow.maxX) < 0.01 && k.direction.width > 60)
        }
    }

    @Test func oneScaleUnderTheGridOnAProMax() {
        let l = StudioLayout(size: CGSize(width: 440, height: 806), cols: 15, rows: 15, cardLeast: 62)
        #expect(l.card.minY - l.grid.maxY == 10 && l.letters.minY - l.card.maxY == 10)
        #expect(l.rowGap == 8 && l.lettersToBottomRow == 16 && l.underBottomRow == 20)
        #expect(l.card.height == 76)
        #expect(l.grid.height == 440)
    }

    @Test func theLetterRowsStandWhereTheRoomHasThem() {
        // The room's rows on these phones, over a 34 point home indicator.
        for (size, screen) in [(CGSize(width: 440, height: 806), CGSize(width: 440, height: 956)), (CGSize(width: 402, height: 740), CGSize(width: 402, height: 874))] {
            let room = SolveLayout.make(screen: screen, safeArea: SolveSafeArea(top: screen.height - size.height - 34, bottom: 34))
            let l = StudioLayout(size: size, cols: 5, rows: 5, cardLeast: 62)
            #expect(abs(l.letters.minY - (room.letterRows[0].minY - room.deckDrop - (screen.height - size.height - 34))) < 0.01)
        }
    }

    @Test func aSmallPhoneGivesUpAirBeforeTheGridOrTheCard() {
        let l = StudioLayout(size: CGSize(width: 390, height: 709), cols: 15, rows: 15, cardLeast: 62)
        #expect(l.grid.height == 390 && l.card.height == 62)
        #expect(l.underBottomRow == 12 && l.lettersToBottomRow > l.rowGap)
    }

    @Test func theBottomRowsEdgesAreTheLetterRowsEdges() {
        let l = StudioLayout(size: CGSize(width: 440, height: 806), cols: 15, rows: 15)
        let k = l.bottomKeys, w = l.bottomRow.width
        let unit = DeckLayout.keyWidth(deckWidth: w), end = DeckLayout.specialKeyWidth(deckWidth: w), gap = DeckLayout.keySpacing
        #expect(abs(k.black.width - end) < 0.01)
        #expect(abs(k.previous.minX - (l.bottomRow.minX + end + gap)) < 0.01)
        #expect(abs(k.direction.minX - (k.previous.minX + (unit + gap) * 2)) < 0.01)
        #expect(abs(k.autofill.width - (unit + gap + end)) < 0.01)
    }

    @Test func aListReachesTheGridsEdgeBehindTheWholeCard() {
        for size in [CGSize(width: 440, height: 806), CGSize(width: 390, height: 709)] {
            let l = StudioLayout(size: size, cols: 15, rows: 15, cardLeast: 62)
            // From where the keys start up to the grid's lower edge, and no further.
            #expect(l.card.maxY - l.listReach == l.grid.maxY)
            #expect(l.listReach == l.card.height + l.gridToCard)
        }
    }

    @Test func theCardKeepsItsPlaceWhateverTheGrid() {
        let size = CGSize(width: 440, height: 806)
        #expect(StudioLayout(size: size, cols: 15, rows: 15).card == StudioLayout(size: size, cols: 21, rows: 21).card)
    }
}
