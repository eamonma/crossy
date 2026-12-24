// The app's own question before the system's, which can be asked once in the life of the app: what
// notifications are for, with the reader's crew over the words. Turn on brings the system's question. Not now
// spends nothing, and the crew's page keeps the button.

import CrossyCopy
import CrossyDesign
import SwiftUI

public struct NotificationAskSheet: View {
    private let reason: NotificationReason
    private let you: String
    private let onTurnOn: () -> Void
    private let onNotNow: () -> Void
    @State private var height: CGFloat = 340
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    public init(
        reason: NotificationReason, you: String, onTurnOn: @escaping () -> Void, onNotNow: @escaping () -> Void
    ) {
        self.reason = reason
        self.you = you
        self.onTurnOn = onTurnOn
        self.onNotNow = onNotNow
    }

    public var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                if case .crew(let crew) = reason {
                    CrewTable(chairs: CrewChair.of(crew.people, you: you, here: nil), you: you, size: 148, isMark: true) {}
                        .accessibilityHidden(true)
                }
                Text(verbatim: title).font(.title2.bold())
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                VStack(spacing: 6) {
                    CrewMainButton(Copy.notifications.turnOn, action: onTurnOn)
                    CrewOtherButton(Copy.notifications.ask.notNow, action: onNotNow)
                }
            }
            .padding(.horizontal, 24).padding(.top, 34).padding(.bottom, 8)
            .frame(maxWidth: .infinity)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        #if os(iOS)
            .presentationDetents(type.isAccessibilitySize ? [.large] : [.height(height)])
            .presentationDragIndicator(.visible)
        #endif
    }

    private var title: String {
        switch reason {
        case .crew: Copy.notifications.ask.crew
        case .invitation: Copy.notifications.ask.invitation
        }
    }
}
