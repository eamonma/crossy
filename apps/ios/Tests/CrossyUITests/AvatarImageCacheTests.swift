import Foundation
import Observation
import XCTest

@testable import CrossyUI

final class AvatarImageCacheTests: XCTestCase {
    @MainActor
    func testDecodesOnlySuccessfulHTTPImages() async throws {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [AvatarURLProtocol.self]
        let cache = AvatarImageCache(session: URLSession(configuration: configuration))

        for status in [200, 404] {
            let url = "https://example.test/avatar/\(status)"
            let updated = XCTestExpectation(description: "Avatar \(status) resolved")
            withObservationTracking {
                _ = cache.resolvedPlatformImage(for: url)
            } onChange: {
                updated.fulfill()
            }
            cache.load(url)
            let result = await XCTWaiter.fulfillment(of: [updated], timeout: 2)
            XCTAssertEqual(result, .completed)
            XCTAssertEqual(cache.resolvedPlatformImage(for: url) != nil, status == 200)
        }
    }
}

private final class AvatarURLProtocol: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let url = request.url!
        let status = Int(url.lastPathComponent)!
        let response = HTTPURLResponse(
            url: url, statusCode: status, httpVersion: nil,
            headerFields: ["Content-Type": "image/gif"]
        )!
        let gif = Data(base64Encoded: "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: gif)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}
