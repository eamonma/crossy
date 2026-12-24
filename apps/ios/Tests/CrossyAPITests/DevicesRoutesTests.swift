import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyAPI

// `POST /devices` and `POST /devices/forget` (PROTOCOL.md section 12d, "Notifications").

@available(macOS 12.0, iOS 15.0, *)
final class DevicesRoutesTests: XCTestCase {
    private let token = PushToken(Data(repeating: 0xAB, count: 32))
    private var hex: String { String(repeating: "ab", count: 32) }

    func test_registering_isTheAccounts_andTheTokenIsInTheBody_PROTOCOL12d() async throws {
        StubURLProtocol.install { _ in (204, Data()) }
        let outcome = await makeStubbedClient().registerDevice(token, environment: .sandbox)
        XCTAssertEqual(outcome, .done)
        let request = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual("\(request.method) \(request.path)", "POST /devices")
        XCTAssertEqual(request.headers["Authorization"], "Bearer test-token")
        XCTAssertEqual(
            try jsonObject(XCTUnwrap(request.body)),
            ["token": hex, "environment": "sandbox"] as NSDictionary)
    }

    func test_forgetting_needsNoSession_andTheTokenIsNotInTheAddress_PROTOCOL12d() async throws {
        StubURLProtocol.install { _ in (204, Data()) }
        let client = makeStubbedClient(tokenProvider: NoSessionTokenProvider())
        let outcome = await client.forgetDevice(token)
        XCTAssertEqual(outcome, .done)
        let request = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual("\(request.method) \(request.url.absoluteString)",
            "POST https://api.crossy.test/devices/forget")
        XCTAssertNil(request.headers["Authorization"])
        XCTAssertEqual(
            try jsonObject(XCTUnwrap(request.body)), ["token": hex] as NSDictionary)
    }

    /// A refusal will be the same next time. Anything else may not be.
    func test_whatIsWorthSendingAgain() async {
        let cases: [(Int, String, DeviceOutcome)] = [
            (400, #"{"error":"VALIDATION","message":"m"}"#, .refused),
            (403, #"{"error":"FULL_ACCOUNT_REQUIRED","message":"m"}"#, .refused),
            (401, #"{"error":"UNAUTHORIZED","message":"m"}"#, .later),
            (429, #"{"error":"RATE_LIMITED","message":"m"}"#, .later),
            (500, #"{"error":"INTERNAL","message":"m"}"#, .later),
            (502, "<html>", .later),
            // An API from before this.
            (404, "404 Not Found", .later),
        ]
        for (status, body, expected) in cases {
            StubURLProtocol.install { _ in (status, Data(body.utf8)) }
            let outcome = await makeStubbedClient().registerDevice(token, environment: .production)
            XCTAssertEqual(outcome, expected, "\(status)")
        }
        StubURLProtocol.install { _ in throw URLError(.notConnectedToInternet) }
        let offline = await makeStubbedClient().forgetDevice(token)
        XCTAssertEqual(offline, .later)
        let signedOut = await makeStubbedClient(tokenProvider: NoSessionTokenProvider())
            .registerDevice(token, environment: .production)
        XCTAssertEqual(signedOut, .later)
    }
}
