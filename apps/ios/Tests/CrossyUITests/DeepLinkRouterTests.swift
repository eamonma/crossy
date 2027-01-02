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

    // MARK: - A crew's link (PROTOCOL.md section 12d)

    private static let secret = "AbCdEfGhIjKlMnOpQrSt_-"

    func test_aCrewLinkCarriesItsToken_PROTOCOL12d() throws {
        let token = try XCTUnwrap(CrewToken(Self.secret))
        for link in [
            "crossy://crew/\(Self.secret)", "crossy://crew/\(Self.secret)/",
            "https://crossy.party/crew/\(Self.secret)", "https://crossy.party/crew/\(Self.secret)/",
            "https://crossy.party/crew/\(Self.secret)?from=chat",
        ] {
            XCTAssertEqual(route(link), .crew(token), link)
        }
    }

    /// The app has no screen for these, and the web has a page that says what is wrong.
    func test_aCrewLinkTheAppCannotUseGoesToTheWeb_PROTOCOL12d() throws {
        for link in [
            "https://crossy.party/crew", "https://crossy.party/crew/short", "https://crossy.party/crew/\(Self.secret)x",
            "https://crossy.party/crew/\(Self.secret)/more",
        ] {
            XCTAssertEqual(route(link), .web(try XCTUnwrap(URL(string: link))), link)
        }
    }

    func test_whatIsNotACrewLinkMeansWhatItDid() {
        for link in [
            "crossy://crew", "crossy://crew/", "crossy://crew/short",
            "crossy://crew/\(Self.secret)x", "crossy://crew/\(Self.secret)/more",
            // Another address is nothing of ours, and a room's host is not a crew's.
            "https://example.com/crew/\(Self.secret)", "crossy://room2/\(Self.secret)",
        ] {
            XCTAssertEqual(route(link), .ignore, link)
        }
        // A link that names a room by its code is still that room's.
        for link in ["crossy://crew/\(Self.secret)?code=AB23CD45", "https://crossy.party/crew/\(Self.secret)?code=AB23CD45"] {
            XCTAssertEqual(route(link), .invite(code: "AB23CD45"), link)
        }
    }

    /// The token is a secret (ANALYTICS.md, "Crews"): nothing that prints the route prints it.
    func test_theCrewTokenIsNeverPrintedWithItsRoute() {
        let route = route("crossy://crew/\(Self.secret)")
        var printed = "\(route) \(String(reflecting: route)) \([route])"
        dump(route, to: &printed)
        XCTAssertFalse(printed.contains(Self.secret), printed)
    }

    // MARK: - A waiting room's link (PROTOCOL.md section 12e)

    func test_aWaitingRoomsLinkCarriesItsToken_PROTOCOL12e() throws {
        let token = try XCTUnwrap(SlopToken(Self.secret))
        for link in [
            "https://crossy.party/slop/\(Self.secret)", "https://crossy.party/slop/\(Self.secret)/",
            "https://crossy.party/slop/\(Self.secret)?from=chat", "crossy://slop/\(Self.secret)",
        ] {
            XCTAssertEqual(route(link), .slop(token), link)
        }
    }

    /// The app has no screen for these, and the web has a page that says what is wrong.
    func test_aWaitingRoomsLinkTheAppCannotUseGoesToTheWeb() throws {
        for link in [
            "https://crossy.party/slop", "https://crossy.party/slop/short", "https://crossy.party/slop/\(Self.secret)x",
            "https://crossy.party/slop/\(Self.secret)/more",
        ] {
            XCTAssertEqual(route(link), .web(try XCTUnwrap(URL(string: link))), link)
        }
        // Opening one of the app's own again would lead back here.
        for link in ["crossy://slop", "crossy://slop/short"] { XCTAssertEqual(route(link), .ignore, link) }
        // Another address is nothing of ours.
        XCTAssertEqual(route("https://example.com/slop/\(Self.secret)"), .ignore)
    }

    func test_theWaitingRoomsTokenIsNeverPrintedWithItsRoute_INVS11() {
        let route = route("https://crossy.party/slop/\(Self.secret)")
        var printed = "\(route) \(String(reflecting: route)) \([route])"
        dump(route, to: &printed)
        XCTAssertFalse(printed.contains(Self.secret), printed)
    }

    private func appSources() throws -> [(name: String, text: String)] {
        let app = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()  // CrossyUITests
            .deletingLastPathComponent()  // Tests
            .deletingLastPathComponent()  // apps/ios
            .appendingPathComponent("Crossy/Crossy", isDirectory: true)
        let files = FileManager.default.enumerator(at: app, includingPropertiesForKeys: nil)
        let swift = (files?.allObjects as? [URL] ?? []).filter { $0.pathExtension == "swift" }
        XCTAssertFalse(swift.isEmpty, "no app sources at \(app.path)")
        return try swift.map { ($0.lastPathComponent, try String(contentsOf: $0, encoding: .utf8)) }
    }

    /// A crew's link waits for its sheet as the token it is, never as text.
    func test_theAppHandsACrewLinkToItsSheet() throws {
        let app = try XCTUnwrap(appSources().first { $0.name == "CrossyApp.swift" }).text
        let handled = try XCTUnwrap(app.range(of: "case .crew(let token):")).upperBound
        let body = app[handled...].split(separator: "\n").first
        XCTAssertEqual(body?.trimmingCharacters(in: .whitespaces), "pendingCrew.token = token")
    }

    /// The analytics library can send the address of a link that opened the app, whole. It is never
    /// asked to, and no address is printed.
    func test_noOpenedAddressReachesAnalyticsOrALog() throws {
        for (name, text) in try appSources() {
            XCTAssertFalse(text.contains("captureDeepLink"), name)
            for line in text.split(separator: "\n") {
                let logs = ["print(", "NSLog(", "os_log(", "logger.", "Logger("].contains {
                    line.contains($0)
                }
                let sends = line.contains("capture(")
                guard logs || sends else { continue }
                XCTAssertFalse(line.localizedStandardContains("url"), "\(name): \(line)")
            }
        }
    }

    /// A room's address copied from a browser: a member goes back to the room, and the room itself says
    /// to anybody else that an invite link is needed.
    func test_aRoomsAddressWithNoCodeReturnsToTheRoom() {
        XCTAssertEqual(route("https://crossy.party/game/g-1"), .room(gameId: "g-1"))
        XCTAssertEqual(route("https://crossy.party/game/g-1/"), .room(gameId: "g-1"))
        XCTAssertEqual(route("https://crossy.party/game/g-1?party=1"), .room(gameId: "g-1"))
        // A code that is no code is no invite.
        XCTAssertEqual(route("https://crossy.party/game/g-1?code=nope"), .room(gameId: "g-1"))
        // With one, the link is the invite it always was.
        XCTAssertEqual(route("https://crossy.party/game/g-1?code=AB23CD45"), .invite(code: "AB23CD45"))
        XCTAssertEqual(route("https://crossy.party/game"), .ignore)
        XCTAssertEqual(route("https://crossy.party/game/g-1/more"), .ignore)
        XCTAssertEqual(route("https://example.com/game/g-1"), .ignore)
    }

    func test_anythingElseIsIgnored() {
        XCTAssertEqual(route("https://crossy.party/"), .ignore)
        XCTAssertEqual(route("https://crossy.party/puzzles"), .ignore)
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

    /// Whatever its name: a file called like a link is a file.
    func test_aFileIsAFile() {
        for name in ["friday.puz", "game/abc?code=BQ7XKM2A.ipuz"] {
            let url = URL(filePath: "/private/var/mobile").appending(path: name)
            XCTAssertEqual(DeepLinkRouter.route(url), .file(url))
        }
    }
}
