// ShareInvite.url emits the canonical short invite link the web app emits;
// these vectors pin the shareable link's shape byte for byte so the two clients
// agree on `https://crossy.ing/{CODE}`.

import CrossyCopy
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

// Which link the share menu passes on: Copy link writes it, Share… sends it, the QR holds it. The
// invite link's preview is fixed generic copy ("You're invited") that never reads board state
// (PROTOCOL.md §12), so a solved room passes on the solve's share link (`/s/{token}`) instead, and
// falls back to the invite only when it can't be minted.
@MainActor
final class SolvedShareLinkTests: XCTestCase {
    private let room = URL(string: "https://crossy.ing/ABCD2345")!
    private static let solved = URL(
        string: "https://crossy.ing/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")!

    /// The mint's stand-in: counts requests and answers the share link, or nil while failing.
    @MainActor
    private final class Mint {
        var calls = 0
        var failing = false
        func callAsFunction() async -> URL? {
            calls += 1
            return failing ? nil : SolvedShareLinkTests.solved
        }
    }

    func test_aRoomStillSolving_sendsTheInvite_andMintsNothing() async {
        let mint = Mint()
        let link = SolvedShareLink { await mint() }
        let sent = await link.link(status: .ongoing, room: room)
        XCTAssertEqual(sent, room)
        XCTAssertEqual(mint.calls, 0)
    }

    func test_anEndedRoom_sendsTheInvite_andMintsNothing() async {
        let mint = Mint()
        let link = SolvedShareLink { await mint() }
        let sent = await link.link(status: .abandoned, room: room)
        XCTAssertEqual(sent, room)
        XCTAssertEqual(mint.calls, 0)
    }

    func test_aSolvedRoom_sendsTheSolvesShareLink() async {
        let mint = Mint()
        let link = SolvedShareLink { await mint() }
        let sent = await link.link(status: .completed, room: room)
        XCTAssertEqual(sent, Self.solved)
    }

    func test_aSolvedRoom_mintsOnce() async {
        let mint = Mint()
        let link = SolvedShareLink { await mint() }
        _ = await link.link(status: .completed, room: room)
        let again = await link.link(status: .completed, room: room)
        XCTAssertEqual(again, Self.solved)
        XCTAssertEqual(mint.calls, 1)
    }

    func test_aFailedMint_sendsTheInvite_andTheNextTapTriesAgain() async {
        let mint = Mint()
        mint.failing = true
        let link = SolvedShareLink { await mint() }
        let first = await link.link(status: .completed, room: room)
        XCTAssertEqual(first, room)
        mint.failing = false
        let second = await link.link(status: .completed, room: room)
        XCTAssertEqual(second, Self.solved)
        XCTAssertEqual(mint.calls, 2)
    }

    // Copy link, Share… and the QR can all ask while the first mint is still out: they share it.
    func test_rowsAskingAtOnce_shareOneMint() async {
        var calls = 0
        let link = SolvedShareLink {
            calls += 1
            await Task.yield()
            await Task.yield()
            return Self.solved
        }
        let room = room
        async let first = link.link(status: .completed, room: room)
        async let second = link.link(status: .completed, room: room)
        let both = await [first, second]
        XCTAssertEqual(both, [Self.solved, Self.solved])
        XCTAssertEqual(calls, 1)
    }
}

// The share menu's one link (ShareMenuLink): Copy link writes it, Share… sends it, the QR code
// holds it. A solved room passes on the solve's share link, an unsolved room the invite, and a
// failed mint falls back to the invite, for every row alike.
@MainActor
final class ShareMenuLinkTests: XCTestCase {
    private let invite = URL(string: "https://crossy.ing/ABCD2345")!
    private static let solved = URL(
        string: "https://crossy.ing/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")!

    private func qrPayload(_ link: ShareMenuLink) async -> String {
        await ShareQRSheet.payload(link: link, fallback: invite.absoluteString)
    }

    func test_aSolvedRoom_copyLinkShareAndTheQR_passOnTheSolvesShareLink() async {
        var calls = 0
        let solvedLink = SolvedShareLink {
            calls += 1
            return Self.solved
        }
        let link = ShareMenuLink(invite: invite, status: .completed, solvedLink: solvedLink)
        let copied = await link.url()
        let sent = await link.url()
        let scanned = await qrPayload(link)
        XCTAssertEqual(copied, Self.solved)
        XCTAssertEqual(sent, Self.solved)
        XCTAssertEqual(scanned, Self.solved.absoluteString)
        XCTAssertEqual(calls, 1)
    }

    func test_anUnsolvedRoom_copyLinkShareAndTheQR_passOnTheInvite_andMintNothing() async {
        var calls = 0
        let solvedLink = SolvedShareLink {
            calls += 1
            return Self.solved
        }
        let link = ShareMenuLink(invite: invite, status: .ongoing, solvedLink: solvedLink)
        let copied = await link.url()
        let scanned = await qrPayload(link)
        XCTAssertEqual(copied, invite)
        XCTAssertEqual(scanned, invite.absoluteString)
        XCTAssertEqual(calls, 0)
    }

    func test_aFailedMint_fallsBackToTheInvite_forCopyLinkAndTheQR() async {
        let link = ShareMenuLink(
            invite: invite, status: .completed, solvedLink: SolvedShareLink { nil })
        let copied = await link.url()
        let scanned = await qrPayload(link)
        XCTAssertEqual(copied, invite)
        XCTAssertEqual(scanned, invite.absoluteString)
    }

    func test_aRoomWithNoMint_passesOnTheInvite() async {
        let link = ShareMenuLink(invite: invite, status: .completed, solvedLink: nil)
        let copied = await link.url()
        XCTAssertEqual(copied, invite)
    }

    func test_noLink_theQRHoldsTheMenusURL() async {
        let scanned = await ShareQRSheet.payload(link: nil, fallback: invite.absoluteString)
        XCTAssertEqual(scanned, invite.absoluteString)
    }

    // The words follow the room: a solved room's QR is for the finished puzzle, never to join.
    func test_theQRsSpokenLabel_followsTheRoom() {
        let solved = ShareMenuLink(invite: invite, status: .completed, solvedLink: nil)
        let playing = ShareMenuLink(invite: invite, status: .ongoing, solvedLink: nil)
        XCTAssertEqual(ShareMenuList.qrLabel(solved), Copy.room.share.solved.qr)
        XCTAssertEqual(ShareMenuList.qrLabel(playing), Copy.room.share.qr)
        XCTAssertEqual(ShareMenuList.qrLabel(nil), Copy.room.share.qr)
        XCTAssertFalse(Copy.room.share.solved.qr.lowercased().contains("join"))
    }
}


// The preview the share sheet is handed with the link (ShareSheet.swift). Supplied whole, the
// sheet's header draws at once and Messages sends it as it is, with no fetch of the page. An
// invite carries the words and picture its own page serves (join.link.title, og-invite.jpg); a
// solved room's share carries the solve's words and, where the link is a share link, its card.
final class ShareLinkPreviewTests: XCTestCase {
    private let invite = URL(string: "https://crossy.ing/ABCD2345")!
    private let solved = URL(string: "https://crossy.ing/s/tok-123")!

    func test_anInvite_carriesTheInvitePagesTitleAndPicture() {
        let preview = ShareInvite.preview(url: invite, message: nil)
        XCTAssertEqual(preview.title, Copy.join.link.title)
        XCTAssertEqual(preview.title, "Saved you a seat")
        XCTAssertEqual(preview.picture, .invite)
    }

    func test_aSolvedRoomsShareLink_carriesTheSolveAndItsCard() {
        let preview = ShareInvite.preview(url: solved, message: "Solved together in 20:37")
        XCTAssertEqual(preview.title, "Solved together in 20:37")
        XCTAssertEqual(
            preview.picture, .card(URL(string: "https://crossy.ing/s/tok-123/card.png")!))
    }

    // A failed mint passes on the invite link with the solve's words: no card to show, and not
    // the invite's seat either, which would invite someone to a puzzle that is over.
    func test_aSolvedRoomOnItsInviteLink_carriesTheSolveAndNoPicture() {
        let preview = ShareInvite.preview(url: invite, message: "Solved together in 20:37")
        XCTAssertEqual(preview.title, "Solved together in 20:37")
        XCTAssertEqual(preview.picture, .none)
    }

    // The bundled picture is the web's own file, byte for byte, so the sheet and the page it
    // previews never drift apart.
    func test_theBundledInvitePicture_isTheWebsOwn() throws {
        let repo = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        let web = try Data(contentsOf: repo.appendingPathComponent("apps/web/public/og-invite.jpg"))
        let app = try Data(
            contentsOf: repo.appendingPathComponent(
                "apps/ios/Crossy/Crossy/Assets.xcassets/\(ShareLinkPreview.invitePicture).imageset/og-invite.jpg"
            ))
        XCTAssertEqual(app, web)
    }
}
