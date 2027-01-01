// A button under the table beside the list: as wide as its words, with room round them. The one that matters is in ink,
// and the others are the same shape in a quiet fill.

import CrossyDesign
import SwiftUI

struct HomeButton: View {
    let title: String
    let isMain: Bool
    let action: () -> Void
    @Environment(\.gridGround) private var ground

    init(_ title: String, isMain: Bool = false, action: @escaping () -> Void) {
        self.title = title
        self.isMain = isMain
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(verbatim: title)
                .font(.headline)
                .foregroundStyle(Color(rgb: isMain ? ground.tokens.canvas : ground.tokens.ink))
                .multilineTextAlignment(.center)
                .padding(.horizontal, isMain ? 32 : 22)
                .padding(.vertical, 12)
                .frame(minHeight: isMain ? 50 : 44)
                .background(Color(rgb: ground.tokens.ink).opacity(isMain ? 1 : ground.isDark ? 0.16 : 0.09), in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(CrewPressStyle())
        .hoverEffectOnPad()
    }
}

extension View {
    /// Under a pointer.
    @ViewBuilder fileprivate func hoverEffectOnPad() -> some View {
        #if os(iOS)
            hoverEffect(.lift)
        #else
            self
        #endif
    }
}
