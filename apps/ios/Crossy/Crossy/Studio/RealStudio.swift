//
//  RealStudio.swift
//  Crossy
//
//  What the app gives the Studio (CrossyStudioUI): a maker's account over the core API, a folder on this
//  phone, the files the build put in the app, and time to finish in the background.
//

import CrossyAPI
import CrossyStudioDesk
import CrossyStudioUI
import Foundation

enum RealStudio {
    static func ports(_ session: any ArrivalSessioning, baseURL: URL) -> StudioPorts {
        StudioPorts(
            account: { account in
                StudioAccountHTTP(
                    account: account, baseURL: baseURL, tokens: session.tokenProvider,
                    signedIn: { signedIn(session) })
            },
            folder: URL.applicationSupportDirectory.appending(path: "Studio"),
            files: { .built(into: .main) },
            stayAwake: { BackgroundTime.ask(for: "studio-send") })
    }

    /// Who is signed in at this moment.
    static func signedIn(_ session: any ArrivalSessioning) -> String? {
        switch session.phase {
        case .signedIn, .refreshing: session.userId
        case .signedOut, .authenticating, .failed: nil
        }
    }
}
