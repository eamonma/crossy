// Where Welcome's Porthole puts things (docs/design/brand.md, 2026-12-14): one object in the
// middle of the screen, his portrait behind a round window, the ways in as round keys set into the
// window's lower rim (Apple at the foot, Discord forty degrees to its right, another way forty to
// its left), the wordmark under the keys, Privacy and Terms at the foot. Pure, so the numbers and
// the reading order are held by PortholeLayoutTests.

import CoreGraphics
import CrossyCopy
import Foundation

public struct PortholeLayout: Equatable, Sendable {
    /// The keys, in VoiceOver's reading order: Apple first.
    public enum Key: CaseIterable, Sendable {
        case apple
        case discord
        case anotherWay

        /// The full title VoiceOver reads for a logo-only key.
        public var label: String {
            switch self {
            case .apple: Copy.arrival.welcome.continueWith(provider: AccountProvider.apple.code)
            case .discord: Copy.arrival.welcome.continueWith(provider: AccountProvider.discord.code)
            case .anotherWay: Copy.arrival.welcome.anotherWay
            }
        }

        /// Its place in the reading order: after the name, before the legal links.
        public var readingPriority: Double {
            switch self {
            case .apple: 3
            case .discord: 2
            case .anotherWay: 1
            }
        }

        /// Where it sits on the rim, radians from the window's right, y down: Apple at the foot.
        var angle: Double {
            switch self {
            case .apple: .pi / 2
            case .discord: .pi / 2 - PortholeLayout.spread
            case .anotherWay: .pi / 2 + PortholeLayout.spread
            }
        }

        /// Apple's key is the largest (HIG: never smaller than another sign-in button).
        var scale: CGFloat { self == .apple ? 1 : 0.86 }
    }

    /// The reading order around the keys: the name first, the legal links last.
    public static let headingPriority: Double = 4
    public static let legalPriority: Double = 0

    /// The other keys' angle either side of Apple's.
    static let spread = 40.0 * Double.pi / 180
    /// Apple's key at the default text size, and its cap at the largest accessibility size.
    public static let baseKey: CGFloat = 66
    public static let maxKey: CGFloat = 88
    /// The wall's ring round each key, so it reads set into the rim.
    public static let ring: CGFloat = 4
    /// The wordmark's type size (the brand export is drawn at 30).
    public static let wordmarkType: CGFloat = 40

    /// The window, a circle in this rect.
    public var window: CGRect
    /// Apple's key's diameter; the others are 0.86 of it.
    public var key: CGFloat
    /// The wordmark's top edge (its ink's), centred across.
    public var wordmarkTop: CGFloat
    /// The centre of the line of legal links (and the failed line above them).
    public var legalCentre: CGPoint

    public func centre(_ k: Key) -> CGPoint {
        let r = window.width / 2
        return CGPoint(x: window.midX + r * cos(k.angle), y: window.midY + r * sin(k.angle))
    }

    public func size(_ k: Key) -> CGFloat { key * k.scale }

    /// The layout in a screen of `size` with these safe-area insets. `key` is Apple's key at the
    /// current text size (it grows with Dynamic Type up to `maxKey`).
    public static func make(size: CGSize, top: CGFloat, bottom: CGFloat, key: CGFloat)
        -> PortholeLayout
    {
        let key = min(max(key, baseKey), maxKey)
        let usable = size.height - top - bottom
        let d = min(size.width - 56, usable * 0.5)
        let cx = size.width / 2
        // The window sits above the middle; the keys hang off its rim; the name under them.
        let cy = top + usable * 0.43
        let keysFoot = cy + d / 2 + key / 2 + ring
        let legalY = size.height - bottom - 36
        let wordmarkHeight = 27.42 * wordmarkType / 30
        // The name a third of the way from the keys to the legal links, never closer than 24.
        let room = legalY - 40 - keysFoot - wordmarkHeight
        let wordmarkTop = keysFoot + max(24, room * 0.36)
        return PortholeLayout(
            window: CGRect(x: cx - d / 2, y: cy - d / 2, width: d, height: d),
            key: key, wordmarkTop: wordmarkTop, legalCentre: CGPoint(x: cx, y: legalY))
    }
}
