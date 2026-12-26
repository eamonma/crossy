// The news in a waiting room, under the line that is true: a red strip from edge to edge with one whole headline
// at a time. It is art, so a screen reader hears none of it, and it takes no touch.

#if os(iOS)
import CrossySlop
import SwiftUI

/// The next ask has other news from the start: give each its own `id`.
struct SlopNewsStrip: View {
    let step: SlopSuit
    let strip: SlopNews.Strip
    let isStill: Bool
    let isAsleep: Bool
    @State private var reel: SlopNewsReel

    init(step: SlopSuit, seed: UInt32, strip: SlopNews.Strip, isStill: Bool, isAsleep: Bool) {
        self.step = step
        self.strip = strip
        self.isStill = isStill
        self.isAsleep = isAsleep
        _reel = State(initialValue: SlopNewsReel(step, seed: seed))
    }

    private struct Standing: Equatable {
        let turn: Int
        let goesOn: Bool
    }
    private var standing: Standing {
        Standing(turn: reel.turn, goesOn: SlopNewsReel.goesOn(step, isStill: isStill, isAsleep: isAsleep))
    }

    var body: some View {
        HStack(spacing: 0) {
            VStack(spacing: -strip.tall * 0.12) {
                Text(verbatim: SlopNews.name.first)
                Text(verbatim: SlopNews.name.second)
            }
            .font(.slop(strip.tall * 0.46))
            .foregroundStyle(Color.slopNews)
            // The face has no italic of its own.
            .transformEffect(CGAffineTransform(a: 1, b: 0, c: -0.2, d: 1, tx: strip.tall * 0.09, ty: 0))
            .frame(width: strip.tag, height: strip.tall)
            .background(.white)
            ZStack {
                headline.id(reel.turn).transition(roll)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .background(Color.slopNews)
            .overlay(alignment: .top) { Color.slopNewsEdge.frame(height: 2) }
            .clipped()
        }
        .frame(width: strip.screen, height: strip.tall)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .onChange(of: step) { _, now in turn { $0.hear(now) } }
        // A headline stands its whole time again after somebody has been away.
        .task(id: standing) {
            guard standing.goesOn, (try? await Task.sleep(for: .seconds(SlopScenes.seconds))) != nil else { return }
            turn { $0.next() }
        }
    }

    private var headline: some View {
        let line = reel.line
        return Text(verbatim: SlopLetters.capitals(line))
            .font(.slop(strip.size(of: line)))
            .foregroundStyle(.white)
            .fixedSize()
            .padding(.leading, SlopNews.Strip.before)
            .padding(.top, 2)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var roll: AnyTransition {
        isStill ? .identity : .asymmetric(insertion: .move(edge: .bottom), removal: .move(edge: .top))
    }
    private func turn(_ change: (inout SlopNewsReel) -> Void) {
        withAnimation(isStill ? nil : .timingCurve(0.22, 1, 0.36, 1, duration: 0.3)) { change(&reel) }
    }
}
#endif
