//
//  BackgroundTime.swift
//  Crossy
//
//  Time to finish a request with the app behind another. The phone puts an app to sleep within seconds of
//  its leaving the screen, unless the app has asked for longer.
//

import UIKit

@MainActor
final class BackgroundTime {
    private var id = UIBackgroundTaskIdentifier.invalid

    /// Asks for the time. Call what this answers when the request is over.
    static func ask(for name: String) -> () -> Void {
        let time = BackgroundTime()
        // The phone takes back an app that keeps the time it was given.
        time.id = UIApplication.shared.beginBackgroundTask(withName: name) { time.end() }
        return { time.end() }
    }

    private func end() {
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
        id = .invalid
    }
}
