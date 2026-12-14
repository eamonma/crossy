import CrossyProtocol
import XCTest

@testable import CrossyUI

// The one URL router both app handlers call (CrossyApp .onOpenURL and
// .onContinueUserActivity). Under the SwiftUI lifecycle a tapped Universal Link can reach
// either handler, so the classification must not depend on which one fired: a magic link is
// a magic link whether it arrives as a browsing activity or as an opened URL. Android's
// DeepLinkRouter is the model.

final class DeepLinkRouterTests: XCTestCase {
    private func route(_ string: String) -> DeepLinkRoute {
        DeepLinkRouter.route(URL(string: string)!)
    }

    func test_theHttpsEmailLinkIsAMagicLink_I3b() {
        XCTAssertEqual(
            route("https://crossy.party/auth/confirm?token_hash=abc123&type=email"),
            .magicLink(AuthConfirmLink(tokenHash: "abc123", type: "email")))
    }

    func test_theCustomSchemeConfirmShapeIsAMagicLink_I3b() {
        // The web confirm page's "Open in the Crossy app" button (host `auth`, path
        // `/confirm`), the shape Android already registers.
        XCTAssertEqual(
            route("crossy://auth/confirm?token_hash=abc123&type=email"),
            .magicLink(AuthConfirmLink(tokenHash: "abc123", type: "email")))
    }

    func test_aHalfFormedConfirmLinkIsIgnored_neverAnInvite_I3b() {
        XCTAssertEqual(route("https://crossy.party/auth/confirm?token_hash=abc123"), .ignore)
        XCTAssertEqual(route("https://crossy.party/auth/confirm?type=email"), .ignore)
        XCTAssertEqual(route("https://crossy.party/auth/confirm?token_hash=&type=email"), .ignore)
        XCTAssertEqual(route("https://crossy.party/auth/confirm?token_hash=abc&type="), .ignore)
        XCTAssertEqual(route("crossy://auth/confirm?token_hash=abc123"), .ignore)
        XCTAssertEqual(route("crossy://auth/confirm"), .ignore)
    }

    func test_theOAuthCallbackIsIgnored_ASWebAuthenticationSessionOwnsIt_I3a() {
        XCTAssertEqual(route("crossy://auth/callback?code=AB23CD45"), .ignore)
        XCTAssertEqual(route("crossy://auth/callback#access_token=x&type=email"), .ignore)
    }

    func test_thePlayHandOffCarriesThePuzzleId() {
        XCTAssertEqual(route("crossy://play/p-123"), .play(puzzleId: "p-123"))
        // A play link naming no puzzle is terminal, never an invite.
        XCTAssertEqual(route("crossy://play"), .ignore)
        XCTAssertEqual(route("crossy://play/"), .ignore)
    }

    func test_theLiveActivityLinkReturnsToItsRoom() throws {
        let url = try XCTUnwrap(SolveActivityLink.url(gameId: "g-1"))
        XCTAssertEqual(DeepLinkRouter.route(url), .room(gameId: "g-1"))
        // A room link naming no room is terminal, never an invite.
        XCTAssertEqual(route("crossy://room"), .ignore)
        XCTAssertEqual(route("crossy://room/"), .ignore)
    }

    func test_invitesDigestToTheCodeExactlyAsInviteScan_PROTOCOL12() {
        XCTAssertEqual(route("https://crossy.party/g/AB23CD45"), .invite(code: "AB23CD45"))
        XCTAssertEqual(
            route("https://crossy.party/game/g-1?code=AB23CD45"), .invite(code: "AB23CD45"))
        XCTAssertEqual(route("https://crossy.ing/ab23cd45"), .invite(code: "AB23CD45"))
        XCTAssertEqual(route("crossy://game/g-1?code=AB23CD45"), .invite(code: "AB23CD45"))
    }

    func test_anythingElseIsIgnored() {
        XCTAssertEqual(route("https://crossy.party/"), .ignore)
        XCTAssertEqual(route("https://crossy.party/puzzles"), .ignore)
        XCTAssertEqual(route("https://crossy.party/game/g-1"), .ignore)
        XCTAssertEqual(route("crossy://game/g-1"), .ignore)
        XCTAssertEqual(route("https://example.com/about"), .ignore)
    }
}

// Double delivery: if iOS hands one tap to both handlers, the link must be completed once.
// A second verify of a spent token would flip a fresh success to failed. The gate is a short
// window, not forever: a person who taps the same link again later (after a network failure)
// gets a real retry; after a success the auth machine already refuses a second sign-in.

final class MagicLinkGateTests: XCTestCase {
    private let link = AuthConfirmLink(tokenHash: "abc123", type: "email")
    private let t0 = Date(timeIntervalSince1970: 1_000_000)

    func test_aRepeatWithinTheWindowIsRefused_I3b() {
        var gate = MagicLinkGate()
        XCTAssertTrue(gate.admit(link, now: t0))
        XCTAssertFalse(gate.admit(link, now: t0))
        XCTAssertFalse(
            gate.admit(
                AuthConfirmLink(tokenHash: "abc123", type: "email"),
                now: t0.addingTimeInterval(MagicLinkGate.window - 0.1)))
    }

    func test_aDeliberateRetapAfterTheWindowIsAdmitted_I3b() {
        var gate = MagicLinkGate()
        XCTAssertTrue(gate.admit(link, now: t0))
        XCTAssertTrue(gate.admit(link, now: t0.addingTimeInterval(MagicLinkGate.window)))
    }

    func test_aDifferentLinkIsAdmitted_aFreshEmailStillWorks_I3b() {
        var gate = MagicLinkGate()
        XCTAssertTrue(gate.admit(link, now: t0))
        XCTAssertTrue(
            gate.admit(AuthConfirmLink(tokenHash: "def456", type: "email"), now: t0))
    }
}
