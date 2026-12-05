// The swipe test pad's verdict (design/settings/UX.md, "Swipe sensitivity"). Truth by
// construction: the verdict is the real classifier's answer under the real preset
// tuning, flick assist and its 2x cap included (SwipeClassifier.classify with the
// predicted end translation). This type only adds what the pad draws around that
// answer: which wedge lit, whether flick assist rescued the swipe and the carry it
// judged, and, for an ignored swipe, whether it fell short or ran too diagonal.
//
// The pad assumes an Across clue, so left and right are previous and next clue and up
// and down switch direction.

import CoreGraphics

public struct SwipePadVerdict: Equatable, Sendable {
    /// The four accept wedges around the touch-down point.
    public enum Wedge: Equatable, Sendable, CaseIterable {
        case right, left, up, down
    }

    public enum Outcome: Equatable, Sendable {
        /// The classifier counted the swipe; `wedge` is the region it landed in.
        case counts(SwipeIntent, wedge: Wedge)
        /// Ignored: no translation the classifier judged reached the travel floor.
        case tooShort
        /// Ignored: long enough, but outside every wedge.
        case tooDiagonal
    }

    public let outcome: Outcome
    /// True when the actual travel meant nothing and the capped predicted carry counted.
    public let flickRescued: Bool
    /// The capped predicted translation flick assist judged, when it rescued the swipe;
    /// the pad draws it as the dashed carry past the lift point.
    public let carry: CGSize?

    /// The intent the grid would act on, nil when the swipe is ignored.
    public var intent: SwipeIntent? {
        if case .counts(let intent, _) = outcome { return intent }
        return nil
    }

    public var counts: Bool { intent != nil }

    /// Judge one finished pad swipe under `tuning`, exactly as the grid judges a swipe on
    /// an Across clue.
    public static func judge(
        translation: CGSize, predicted: CGSize, tuning: SwipeTuning
    ) -> SwipePadVerdict {
        if let intent = SwipeClassifier.classify(
            translation: translation, isAcross: true, tuning: tuning)
        {
            return SwipePadVerdict(
                outcome: .counts(intent, wedge: wedge(intent, translation)),
                flickRescued: false, carry: nil)
        }
        let carry = SwipeClassifier.flickCarry(translation: translation, predicted: predicted)
        // The rescue is the classifier's own two-step answer, never a restated threshold.
        if let intent = SwipeClassifier.classify(
            translation: translation, predicted: predicted, isAcross: true, tuning: tuning)
        {
            return SwipePadVerdict(
                outcome: .counts(intent, wedge: wedge(intent, carry)),
                flickRescued: true, carry: carry)
        }
        let reach = max(
            abs(translation.width), abs(translation.height), abs(carry.width),
            abs(carry.height))
        return SwipePadVerdict(
            outcome: reach >= tuning.minimumTravel ? .tooDiagonal : .tooShort,
            flickRescued: false, carry: nil)
    }

    /// The wedge a counted Across swipe landed in: the intent names the axis, the
    /// counted translation's sign names the side for a direction switch.
    private static func wedge(_ intent: SwipeIntent, _ counted: CGSize) -> Wedge {
        switch intent {
        case .nextWord: return .right
        case .previousWord: return .left
        case .toggleDirection: return counted.height < 0 ? .up : .down
        }
    }
}
