//
//  DemoWindow.swift
//  Crossy
//
//  -demoWindow 951x669,605x834 (evidence only): the demo room in a window of each of these sizes, in points, for four
//  seconds each and then the last, as somebody would drag an iPad's window. simctl and a UI test can do neither.
//

import SwiftUI

struct DemoWindow: ViewModifier {
    private static let sizes: [CGSize] = (LaunchFacts.value("demoWindow") ?? "").split(separator: ",").compactMap {
        let sides = $0.split(separator: "x").compactMap { Double($0) }
        return sides.count == 2 ? CGSize(width: sides[0], height: sides[1]) : nil
    }

    @State private var at = 0

    @ViewBuilder func body(content: Content) -> some View {
        if Self.sizes.isEmpty {
            content
        } else {
            let size = Self.sizes[at]
            content
                .frame(width: size.width, height: size.height)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .ignoresSafeArea()
                .task {
                    while at + 1 < Self.sizes.count {
                        try? await Task.sleep(for: .seconds(4))
                        at += 1
                    }
                }
        }
    }
}
