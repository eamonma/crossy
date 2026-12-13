// ShareInvite.url emits the canonical short invite link the web app emits;
// these vectors pin the shareable link's shape byte for byte so the two clients
// agree on `https://crossy.ing/{CODE}`.

import XCTest

@testable import CrossyUI

final class ShareInviteTests: XCTestCase {
    func test_buildsTheCanonicalShortLink() {
        XCTAssertEqual(
            ShareInvite.url(gameId: "g-1", code: "ABCD2345")?.absoluteString,
            "https://crossy.ing/ABCD2345")
    }

    // The short link is the origin plus the code: no gameId, no query, no name.
    // The room name is API-served (GET /games/{id}), so the link never carries it.
    func test_carriesOnlyTheCode() throws {
        let url = try XCTUnwrap(ShareInvite.url(gameId: "g-1", code: "ABCD2345"))
        let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        XCTAssertNil(components?.queryItems)
        XCTAssertEqual(components?.path, "/ABCD2345")
    }

    func test_noCodeMeansNoLink() {
        XCTAssertNil(ShareInvite.url(gameId: "g-1", code: nil))
    }

    // An empty code, same rule as the copy row: nothing to share.
    func test_emptyCodeMeansNoLink() {
        XCTAssertNil(ShareInvite.url(gameId: "g-1", code: ""))
    }
}

// What the Share… row sends besides the link. A room still solving sends the invite link
// alone; a solved room's share describes the solve, in the sealed pill's own words, instead of
// inviting anyone to join.
final class ShareInviteMessageTests: XCTestCase {
    func test_aSolvedRoom_sharesTheSolve() {
        XCTAssertEqual(
            ShareInvite.message(status: .completed, company: .together, time: "20:37"),
            "Solved together in 20:37")
        XCTAssertEqual(
            ShareInvite.message(status: .completed, company: .solo, time: "8:02"),
            "Solved in 8:02")
    }

    // The words are the sealed pill's, so the share and the pill never disagree.
    func test_aSolvedRoom_sharesThePillsWords() {
        for company in CopyCompany.allCases {
            XCTAssertEqual(
                ShareInvite.message(status: .completed, company: company, time: "1:02:03"),
                TimePillRegister.sealed.accessibilityLabel(
                    connection: .live, time: "1:02:03", company: company))
        }
    }

    func test_aRoomStillSolving_sendsTheLinkAlone() {
        XCTAssertNil(ShareInvite.message(status: .ongoing, company: .together, time: "4:00"))
    }

    func test_anEndedRoom_sendsTheLinkAlone() {
        XCTAssertNil(ShareInvite.message(status: .abandoned, company: .together, time: "4:00"))
    }
}
