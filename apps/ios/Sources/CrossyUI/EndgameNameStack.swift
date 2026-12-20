// People's names set side by side, the way the titles name who earned them: on the reveal's stage,
// in the Marquee and in the clue list's Titles section. A row stays a row while it fits at full
// size. When it does not, the names stack one to a line, still at full size, and a name too long
// for a line of its own wraps. A name is never shrunk to fit and never cut short.
//
// A Layout rather than ViewThatFits: the row and the stack are the same views in the same order,
// only placed differently, so each name keeps its identity (and its animation) across the change,
// and the choice is one pure function of measured widths (`stacks`), pinned by its own tests.

import SwiftUI

struct EndgameNameStack: Layout {
    /// Where each line sits across the width: centred on the stage, leading in a list.
    var alignment: HorizontalAlignment = .center
    /// The space between two names in a row.
    var spacing: CGFloat
    /// The space between two names stacked.
    var lineSpacing: CGFloat

    /// Whether names `widths` wide, `spacing` apart, stack in `within` points: when their row is
    /// wider. With no limit the row always fits.
    static func stacks(_ widths: [CGFloat], spacing: CGFloat, within: CGFloat?) -> Bool {
        guard let within, within.isFinite, !widths.isEmpty else { return false }
        return rowWidth(widths, spacing: spacing) > within + 0.01
    }

    static func rowWidth(_ widths: [CGFloat], spacing: CGFloat) -> CGFloat {
        widths.reduce(0, +) + spacing * CGFloat(max(0, widths.count - 1))
    }

    struct Cache {
        /// Each name on one line, at full size.
        var ideal: [CGSize]
    }

    func makeCache(subviews: Subviews) -> Cache {
        Cache(ideal: subviews.map { $0.sizeThatFits(.unspecified) })
    }

    func updateCache(_ cache: inout Cache, subviews: Subviews) {
        cache = makeCache(subviews: subviews)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
        let widths = cache.ideal.map(\.width)
        guard Self.stacks(widths, spacing: spacing, within: proposal.width), let width = proposal.width
        else {
            return CGSize(
                width: Self.rowWidth(widths, spacing: spacing), height: cache.ideal.map(\.height).max() ?? 0)
        }
        let sizes = stacked(subviews, width: width)
        return CGSize(
            width: min(width, sizes.map(\.width).max() ?? 0),
            height: sizes.map(\.height).reduce(0, +) + lineSpacing * CGFloat(max(0, sizes.count - 1)))
    }

    func placeSubviews(
        in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache
    ) {
        let widths = cache.ideal.map(\.width)
        if Self.stacks(widths, spacing: spacing, within: proposal.width) {
            let sizes = stacked(subviews, width: bounds.width)
            var y = bounds.minY
            for (subview, size) in zip(subviews, sizes) {
                subview.place(
                    at: CGPoint(x: x(for: size.width, in: bounds), y: y), anchor: .topLeading,
                    proposal: ProposedViewSize(width: bounds.width, height: size.height))
                y += size.height + lineSpacing
            }
            return
        }
        // One row, on a shared baseline.
        let baselines = subviews.map { $0.dimensions(in: .unspecified)[VerticalAlignment.firstTextBaseline] }
        let top = baselines.max() ?? 0
        var x = x(for: Self.rowWidth(widths, spacing: spacing), in: bounds)
        for (i, subview) in subviews.enumerated() {
            subview.place(
                at: CGPoint(x: x, y: bounds.minY + top - baselines[i]), anchor: .topLeading,
                proposal: ProposedViewSize(cache.ideal[i]))
            x += cache.ideal[i].width + spacing
        }
    }

    /// Each name's size on a line of its own `width` wide: at full size, wrapping only a name that
    /// is wider than the line.
    private func stacked(_ subviews: Subviews, width: CGFloat) -> [CGSize] {
        subviews.map { $0.sizeThatFits(ProposedViewSize(width: width, height: nil)) }
    }

    private func x(for width: CGFloat, in bounds: CGRect) -> CGFloat {
        switch alignment {
        case .leading: return bounds.minX
        case .trailing: return bounds.maxX - width
        default: return bounds.midX - width / 2
        }
    }
}
