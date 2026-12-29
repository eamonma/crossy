//
//  PostHogAnalytics.swift
//  Crossy
//
//  The one file in the repo that imports PostHog (supabaseAdapter.ts's posture: the
//  vendor lives here and nowhere else). The SDK is linked to the app target only —
//  never the widget, never the apps/ios/Sources packages — so the linker enforces
//  what this comment promises.
//

import Foundation
import PostHog

/// PostHog behind the Analytics port. Configuration stays minimal and INV-6 safe:
/// lifecycle events on, everything that could carry view content off.
final class PostHogAnalytics: Analytics {
    /// What the SDK adds by itself that says where somebody is.
    private static let placeKeys = ["$timezone", "$timezone_offset"]

    init(configuration: AnalyticsConfiguration) {
        let config = PostHogConfig(
            projectToken: configuration.projectToken,
            host: configuration.host ?? PostHogConfig.defaultHost)
        config.captureApplicationLifecycleEvents = true
        // Off by declaration, not by trust in defaults: screen views and surveys
        // default on in this SDK, and every knob here reads or draws view content
        // (screen names, tapped labels, rendered pixels), which INV-6 keeps out of
        // analytics. Session replay stays off, stated even though its default is off.
        config.captureScreenViews = false
        config.captureElementInteractions = false
        config.sessionReplay = false
        config.surveys = false
        // The SDK puts the name of the phone's time zone on every event, and a zone's name
        // is a place. The privacy page says that we never ask where anybody is.
        config.setBeforeSend { event in
            for key in Self.placeKeys { event.properties[key] = nil }
            return event
        }
        // Its request for feature flags carries the zone too, and is no event. Features come
        // from GET /me, so the request is never made. It is asked for at launch, which has a
        // switch, and at every sign in and sign out, which has none.
        config.preloadFeatureFlags = false
        let session = URLSessionConfiguration.default
        session.protocolClasses = [NoFlagsRequest.self] + (session.protocolClasses ?? [])
        config.urlSessionConfiguration = session
        PostHogSDK.shared.setup(config)
    }

    func capture(_ event: String, properties: [String: Any]?) {
        PostHogSDK.shared.capture(event, properties: properties)
    }

    func identify(userId: String) {
        PostHogSDK.shared.identify(userId)
    }

    func reset() {
        PostHogSDK.shared.reset()
    }
}

/// Answers the SDK's request for feature flags on the phone, with no flags, so that nothing
/// is sent. Every other request goes on as it was.
private final class NoFlagsRequest: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool {
        request.url?.lastPathComponent == "flags"
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let url = request.url,
            let response = HTTPURLResponse(
                url: url, statusCode: 200, httpVersion: nil,
                headerFields: ["Content-Type": "application/json"])
        else { return }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(#"{"flags":{}}"#.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}
