//
//  DeckClaimProbe.swift
//  Crossy
//
//  Evidence only (`-deckClaimProbe`, never mounted otherwise): what the SYSTEM says the
//  keyboard is. The room's deck draws in the room and claims the keyboard's frame through
//  an empty input view (CrossyUI's DeckClaim), so no screenshot can show whether the claim
//  took. This reads the keyboard notifications UIKit posts, the same facts the system
//  hands Picture in Picture, and states them as accessibility text the app UI tests read
//  (CrossyAppUITests). The label is the last frame: `keyboard 0 522 402 352` while a
//  keyboard frame stands on screen, `keyboard none` otherwise. The value is when a frame
//  first stood, in seconds since the probe mounted (`first 8.4`, or `first never`), so a
//  test can hold the claim's arrival against the deck's without racing the launch.
//
//  App target on purpose (AD-2): a UIKit seam for tests, nothing the room reads.
//

import Combine
import SwiftUI
import UIKit

struct DeckClaimProbe: ViewModifier {
    static let identifier = "deck-claim-probe"

    @State private var frame: CGRect?
    @State private var mountedAt = ProcessInfo.processInfo.systemUptime
    @State private var firstShownAfter: TimeInterval?

    func body(content: Content) -> some View {
        if LaunchFacts.flag("deckClaimProbe") {
            content.overlay(alignment: .topLeading) {
                Text(verbatim: label)
                    .font(.system(size: 4))
                    .foregroundStyle(.clear)
                    .fixedSize()
                    .allowsHitTesting(false)
                    .accessibilityIdentifier(Self.identifier)
                    .accessibilityLabel(Text(verbatim: label))
                    .accessibilityValue(Text(verbatim: first))
            }
            // Every notification that carries the keyboard's end frame: which of them the
            // system posts differs between a first show, a reload and a return to the
            // foreground.
            .onReceive(
                NotificationCenter.default.publisher(
                    for: UIResponder.keyboardWillChangeFrameNotification
                )
                .merge(
                    with: NotificationCenter.default.publisher(
                        for: UIResponder.keyboardDidChangeFrameNotification),
                    NotificationCenter.default.publisher(
                        for: UIResponder.keyboardWillShowNotification),
                    NotificationCenter.default.publisher(
                        for: UIResponder.keyboardDidShowNotification))
            ) { note in
                let end = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect
                frame = end.flatMap(Self.onScreen)
                if frame != nil, firstShownAfter == nil {
                    firstShownAfter = ProcessInfo.processInfo.systemUptime - mountedAt
                }
            }
            .onReceive(
                NotificationCenter.default.publisher(
                    for: UIResponder.keyboardDidHideNotification)
            ) { _ in
                frame = nil
            }
        } else {
            content
        }
    }

    private var label: String {
        guard let frame else { return "keyboard none" }
        return String(
            format: "keyboard %.0f %.0f %.0f %.0f",
            frame.minX, frame.minY, frame.width, frame.height)
    }

    private var first: String {
        guard let firstShownAfter else { return "first never" }
        return String(format: "first %.1f", firstShownAfter)
    }

    /// A hidden keyboard's end frame sits below the screen's bottom edge.
    private static func onScreen(_ frame: CGRect) -> CGRect? {
        let screen = UIScreen.main.bounds
        return frame.height > 0 && frame.minY < screen.maxY ? frame : nil
    }
}
