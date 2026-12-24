import CrossyProtocol
import Foundation
import XCTest

// This phone as the server knows it (PROTOCOL.md section 12d, "Notifications"): its token, and which of
// Apple's hosts takes the token.

final class PushDeviceTests: XCTestCase {
    private let bytes = Data((0..<32).map { UInt8($0) })
    private let hex = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"

    func test_aTokenIsLowercaseHex_andGoesInABody_PROTOCOL12d() throws {
        let token = PushToken(bytes)
        XCTAssertEqual(token.hex, hex)
        let register = RegisterDeviceRequest(token: token, environment: .production)
        XCTAssertEqual(
            try jsonObject(JSONEncoder().encode(register)),
            ["token": hex, "environment": "production"] as NSDictionary)
        XCTAssertEqual(
            try jsonObject(JSONEncoder().encode(ForgetDeviceRequest(token: token))),
            ["token": hex] as NSDictionary)
    }

    func test_aTokenIsNeverPrinted() {
        let token = PushToken(bytes)
        let request = RegisterDeviceRequest(token: token, environment: .sandbox)
        for value in [token, request, ForgetDeviceRequest(token: token)] as [Any] {
            var printed = "\(value) \(String(reflecting: value))"
            dump(value, to: &printed)
            XCTAssertFalse(printed.contains("0405"), printed)
        }
    }

    // MARK: - Which host

    /// A provisioning profile as Xcode leaves it in an app: a property list inside a signed envelope of
    /// bytes that are not text.
    private func profile(_ entitlements: String) -> Data {
        let list = """
            <?xml version="1.0" encoding="UTF-8"?>
            <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
            <plist version="1.0"><dict><key>Name</key><string>Crossy</string>
            <key>Entitlements</key><dict>\(entitlements)</dict></dict></plist>
            """
        return Data([0x30, 0x82, 0xFF, 0x00, 0x80]) + Data(list.utf8) + Data([0xA0, 0x00, 0xFE])
    }
    private func signed(for host: String) -> Data {
        profile("<key>aps-environment</key><string>\(host)</string>")
    }

    func test_theHostIsWhatTheBuildWasSignedFor() {
        XCTAssertEqual(PushSigning.host(profile: signed(for: "development")), .sandbox)
        XCTAssertEqual(PushSigning.host(profile: signed(for: "production")), .production)
    }

    /// Apple signs a build from the App Store or TestFlight again and leaves no profile in it.
    func test_aBuildWithNoProfileIsApples_soProduction() {
        XCTAssertEqual(PushSigning.host(profile: nil), .production)
    }

    /// Guessing would send a live token to the host that never made it, and Apple would call it dead.
    func test_aProfileThatDoesNotSay_isNotGuessedAt() {
        XCTAssertNil(PushSigning.host(profile: profile("")))
        XCTAssertNil(PushSigning.host(profile: signed(for: "staging")))
        XCTAssertNil(PushSigning.host(profile: Data([1, 2, 3])))
        XCTAssertNil(PushSigning.host(profile: Data()))
    }
}
