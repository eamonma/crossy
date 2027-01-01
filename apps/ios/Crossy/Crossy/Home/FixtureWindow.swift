//
//  FixtureWindow.swift
//  Crossy
//
//  The app in a smaller window than the iPad's, for looking at the offline walk at a width without arranging windows:
//
//    -i3Window 605x834             that size, in the top corner
//    -i3Window 1210x834,605x834    the first, and the next each time the walk sends the app behind and back
//

#if DEBUG
    import SwiftUI

    struct FixtureWindow: ViewModifier {
        private let sizes: [CGSize] = (LaunchFacts.value("i3Window") ?? "").split(separator: ",").compactMap { size in
            let sides = size.split(separator: "x").compactMap { Double($0) }
            return sides.count == 2 ? CGSize(width: sides[0], height: sides[1]) : nil
        }
        @State private var at = 0
        @Environment(\.scenePhase) private var scenePhase

        func body(content: Content) -> some View {
            if sizes.isEmpty {
                content
            } else {
                let size = sizes[min(at, sizes.count - 1)]
                content
                    // As the system says of a window this narrow.
                    .environment(\.horizontalSizeClass, size.width < 680 ? .compact : .regular)
                    .frame(width: size.width, height: size.height).clipped()
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .onChange(of: scenePhase) { before, _ in if before == .background { at += 1 } }
            }
        }
    }
#endif
