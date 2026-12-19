import XCTest

@testable import CrossyDesign

// The themes iOS carries (Themes.swift; vectors/themes pins their values from CrossyUITests,
// ThemeVectorTests). These hold what the vector does not: Studio is exactly the app's paper
// before themes, a theme never moves ink, and the iOS-only tokens a theme derives follow the
// same recipe as Studio's (ID-6: one identity; a theme tints only the paper).

final class ThemesTests: XCTestCase {
    func test_studioIsTodaysPaper_aliasedFromGround_ID6() {
        let studio = Theme.studio
        XCTAssertEqual(studio.light.ground, Ground.studio)
        XCTAssertEqual(studio.dark.ground, Ground.observatory)
        XCTAssertEqual(studio.light.board, Ground.studioBoard)
        XCTAssertEqual(studio.dark.board, Ground.observatoryBoard)
        XCTAssertEqual(studio.light.silhouette, Ground.studioSilhouette)
        XCTAssertEqual(studio.dark.silhouette, Ground.observatorySilhouette)
        XCTAssertEqual(studio.light.numberIncreased, Ground.studioNumberIncreased)
        XCTAssertEqual(studio.dark.numberIncreased, Ground.observatoryNumberIncreased)
        XCTAssertEqual(studio.light.boardNumberIncreased, Ground.studioBoardNumberIncreased)
        XCTAssertEqual(studio.dark.boardNumberIncreased, Ground.observatoryBoardNumberIncreased)
        XCTAssertEqual(studio.light.keyPaper, Ground.studioKeyPaper)
        XCTAssertEqual(studio.dark.keyPaper, Ground.observatoryKeyPaper)
        XCTAssertEqual(studio.light.featureCard.rgb24, 0xFAF8F0)
        XCTAssertEqual(studio.dark.featureCard.rgb24, 0x1A1915)
    }

    func test_noThemeMovesTheInk_ID6() {
        for theme in Theme.all {
            XCTAssertEqual(theme.light.ground.ink, Ground.studio.ink, "\(theme.id) light")
            XCTAssertEqual(theme.dark.ground.ink, Ground.observatory.ink, "\(theme.id) dark")
        }
    }

    func test_studioComesFirst_idsAreUnique_andUnknownReadsAsStudio() {
        XCTAssertEqual(Theme.all.first, .studio)
        XCTAssertEqual(Set(Theme.all.map(\.id)).count, Theme.all.count)
        XCTAssertEqual(Theme.resolve(id: nil), .studio)
        XCTAssertEqual(Theme.resolve(id: "neon"), .studio)
        XCTAssertEqual(Theme.resolve(id: ""), .studio)
        for theme in Theme.all {
            XCTAssertEqual(Theme.resolve(id: theme.id), theme)
        }
        XCTAssertEqual(Theme.studio.paper(dark: false), Theme.studio.light)
        XCTAssertEqual(Theme.studio.paper(dark: true), Theme.studio.dark)
    }

    // Pencil (D33): graphite is the mode's ink mixed toward its own square, Studio's step by
    // day (40%) and Moonlight's by night (45%), in every theme.
    func test_graphite_isInkMixedTowardTheSquare_inEveryTheme_D33() {
        for theme in Theme.all {
            XCTAssertEqual(
                theme.light.board.graphite,
                theme.light.ground.ink.mixed(toward: theme.light.board.cell, amount: 0.40),
                "\(theme.id) light")
            XCTAssertEqual(
                theme.dark.board.graphite,
                theme.dark.ground.ink.mixed(toward: theme.dark.board.cell, amount: 0.45),
                "\(theme.id) dark")
        }
    }

    // Paper keys (A5) are the board's own squares in every theme; the rims and the lifted
    // numbers are held to their floors in CrossyUI (ContrastFloorTests), over every ground.
    func test_paperKeys_areTheBoardsSquare_inEveryTheme_A5() {
        for theme in Theme.all {
            for (mode, paper) in [("light", theme.light), ("dark", theme.dark)] {
                XCTAssertEqual(paper.keyPaper.fill, paper.board.cell, "\(theme.id) \(mode)")
                XCTAssertEqual(
                    paper.keyPaper.pressedInk, Ground.studioKeyPaper.pressedInk,
                    "\(theme.id) \(mode)")
            }
        }
    }

    // The Increase Contrast inks lift the quiet number in every theme: darker than the rest
    // ink by day, lighter by night, and clear of 4.5:1 on every paper they meet (A5).
    func test_increasedContrastNumbers_liftPast4_5To1_inEveryTheme_A5() {
        for theme in Theme.all {
            for (mode, paper) in [("light", theme.light), ("dark", theme.dark)] {
                for (where_, surface) in [
                    ("canvas", paper.ground.canvas), ("card", paper.ground.cell),
                    ("square", paper.board.cell),
                ] {
                    XCTAssertGreaterThanOrEqual(
                        paper.numberIncreased.contrast(with: surface), 4.5,
                        "\(theme.id) \(mode): number on the \(where_)")
                }
                XCTAssertGreaterThanOrEqual(
                    paper.boardNumberIncreased.contrast(with: paper.board.cell), 4.5,
                    "\(theme.id) \(mode): clue number on the square")
                XCTAssertGreaterThan(
                    paper.numberIncreased.contrast(with: paper.ground.canvas),
                    paper.ground.number.contrast(with: paper.ground.canvas),
                    "\(theme.id) \(mode): lifted past the rest ink")
            }
        }
    }

    // The key rim and the feature card stand where Studio's do: the rim at Studio's ratio on
    // the canvas (5.0:1 by day, 4.05:1 by night, within 0.1), the feature card a quiet step
    // off the canvas, never a slab.
    func test_paperKeyRims_matchStudiosRatioOnTheCanvas_A5() {
        for theme in Theme.all {
            XCTAssertEqual(
                theme.light.keyPaper.rim.contrast(with: theme.light.ground.canvas),
                Ground.studioKeyPaper.rim.contrast(with: Ground.studio.canvas), accuracy: 0.1,
                "\(theme.id) light")
            XCTAssertEqual(
                theme.dark.keyPaper.rim.contrast(with: theme.dark.ground.canvas),
                Ground.observatoryKeyPaper.rim.contrast(with: Ground.observatory.canvas),
                accuracy: 0.1, "\(theme.id) dark")
            for (mode, paper) in [("light", theme.light), ("dark", theme.dark)] {
                XCTAssertLessThan(
                    paper.featureCard.contrast(with: paper.ground.canvas), 1.5,
                    "\(theme.id) \(mode): the feature card is a step, not a slab")
            }
        }
    }
}
