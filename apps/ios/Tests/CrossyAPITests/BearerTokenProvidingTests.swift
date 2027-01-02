import CrossyAPI
import XCTest

/// What the socket is told of who is signed in: nobody is nil, and a failure is a failure (INV-11).
@available(iOS 17.0, macOS 14.0, *)
final class BearerTokenProvidingTests: XCTestCase {
    private struct Answering: BearerTokenProviding {
        let answer: @Sendable () throws -> String
        func currentToken() async throws -> String { try answer() }
    }

    func test_whoeverIsSignedInHasAToken() async throws {
        let token = try await Answering { "jwt" }.tokenIfSignedIn()
        XCTAssertEqual(token, "jwt")
    }

    func test_nobodySignedInIsNil() async throws {
        let token = try await Answering { throw SignedOutError() }.tokenIfSignedIn()
        XCTAssertNil(token)
    }

    func test_aTokenThatCouldNotBeReadIsNotASignOut_INV11() async {
        do {
            _ = try await Answering { throw URLError(.notConnectedToInternet) }.tokenIfSignedIn()
            XCTFail("the failure is thrown on")
        } catch {
            XCTAssertEqual((error as? URLError)?.code, .notConnectedToInternet)
        }
    }
}
