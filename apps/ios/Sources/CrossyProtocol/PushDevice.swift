// This phone as the server knows it (PROTOCOL.md section 12d, "Notifications"): the bodies of
// `POST /devices` and `POST /devices/forget`, and which of Apple's hosts takes this build's tokens.

import Foundation

/// What Apple gave this app for this phone, as lowercase hex. Whoever has it can make the phone go quiet, so
/// it is sent in a body and nothing prints it.
public struct PushToken: Sendable, Hashable, Codable, Unprinted {
    public let hex: String

    public init(_ bytes: Data) {
        hex = LiveActivityTokenRegistrar.hexEncode(bytes)
    }
}

/// `POST /devices`: send this account's notifications to this phone.
public struct RegisterDeviceRequest: Sendable, Equatable, Encodable {
    public let token: PushToken
    public let environment: LiveActivityEnvironment

    public init(token: PushToken, environment: LiveActivityEnvironment) {
        self.token = token
        self.environment = environment
    }

    private enum CodingKeys: String, CodingKey {
        case token, environment
    }

    public func encode(to encoder: any Encoder) throws {
        var o = encoder.container(keyedBy: CodingKeys.self)
        try o.encode(token.hex, forKey: .token)
        try o.encode(environment, forKey: .environment)
    }
}

/// `POST /devices/forget`: send this phone nothing.
public struct ForgetDeviceRequest: Sendable, Equatable, Encodable {
    public let token: PushToken

    public init(token: PushToken) {
        self.token = token
    }

    private enum CodingKeys: String, CodingKey {
        case token
    }

    public func encode(to encoder: any Encoder) throws {
        var o = encoder.container(keyedBy: CodingKeys.self)
        try o.encode(token.hex, forKey: .token)
    }
}

/// Which host this build's tokens belong to, read from how the build was signed. Debug or Release does not
/// say: a Release build installed from a Mac is signed for development too.
public enum PushSigning {
    /// `profile` is the app's `embedded.mobileprovision`, nil when it has none. Xcode leaves the profile it
    /// signed with in the app, and the `aps-environment` in it is what Apple goes by. Apple signs a build
    /// from the App Store or TestFlight again, for production, and leaves no profile.
    ///
    /// Nil when there is a profile and it does not say. That is not guessed at: a token sent to the wrong
    /// host is answered as if the phone had gone.
    public static func host(profile: Data?) -> LiveActivityEnvironment? {
        guard let profile else { return .production }
        // A property list inside a signed envelope.
        guard let start = profile.range(of: Data("<?xml".utf8)),
            let end = profile.range(of: Data("</plist>".utf8)), start.lowerBound < end.upperBound
        else { return nil }
        let list = profile.subdata(in: start.lowerBound..<end.upperBound)
        let read = try? PropertyListSerialization.propertyList(from: list, format: nil)
        let entitlements = (read as? [String: Any])?["Entitlements"] as? [String: Any]
        switch entitlements?["aps-environment"] as? String {
        case "development": return .sandbox
        case "production": return .production
        default: return nil
        }
    }
}
