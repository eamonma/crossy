import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// The paper under a message that passes (NoticePaper.swift): the words read at a glance in every theme,
// day and night, and the edge shows on a white square and on a black one.

final class NoticePaperTests: XCTestCase {
    func test_theWords_readAtSevenToOne_onEveryGround() {
        for ground in GridGround.allCases {
            XCTAssertGreaterThanOrEqual(
                ground.tokens.ink.contrast(with: ground.noticeFill), 7, ground.description)
        }
    }

    /// The paper is nearly the tone of a white square by day, so the hairline is what shows the edge.
    func test_theHairline_showsOnThePaper_andOnWhiteAndBlackSquares_onEveryGround() {
        for ground in GridGround.allCases {
            for (name, other) in [
                ("paper", ground.noticeFill), ("white square", ground.board.cell), ("black square", ground.board.block),
            ] {
                XCTAssertGreaterThanOrEqual(
                    ground.noticeEdge.contrast(with: other), 1.5, "\(ground), \(name)")
            }
        }
    }

    /// The board's own lines must not swallow the edge where the paper is the squares' tone.
    func test_byDay_theHairlineIsDarkerThanTheBoardsLines() {
        for ground in GridGround.allCases where !ground.isDark {
            XCTAssertLessThan(
                ground.noticeEdge.relativeLuminance, ground.board.gridLine.relativeLuminance, ground.description)
        }
    }

    func test_theQuietWordsOnThePaper_readAtFourAndAHalfToOne() {
        for ground in GridGround.allCases {
            XCTAssertGreaterThanOrEqual(
                ground.crewQuietTone.contrast(with: ground.noticeFill), 4.5, ground.description)
        }
    }

    #if os(macOS)
        @MainActor
        func test_aLongSentence_wrapsAndIsNotCut() {
            func size(_ text: String) -> CGSize {
                let view = NoticeCapsule(text: text, ground: .studio)
                return NSHostingController(rootView: view).sizeThatFits(in: CGSize(width: 180, height: 400))
            }
            let short = size("Copied")
            let long = size("The TV will show the room in a moment.")
            XCTAssertEqual(short.height, 40)
            XCTAssertLessThanOrEqual(long.width, 180)
            XCTAssertGreaterThan(long.height, 40)
        }
    #endif
}
