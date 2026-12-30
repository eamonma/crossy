// The card under the floor: what is being looked at, on a small porcelain plate.

import SwiftUI

/// The plate the floor's words are on: glazed on top, and a little of its side to be seen, as every slab there has.
struct FloorPlate: View {
    let isDark: Bool
    /// Points of its side.
    let side: CGFloat
    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 14, style: .continuous) }

    static func gray(_ isDark: Bool, _ day: Double, _ night: (Double, Double, Double)) -> Color {
        isDark ? Color(red: night.0, green: night.1, blue: night.2) : Color(red: day, green: day * 0.994, blue: day * 0.978)
    }
    var body: some View {
        ZStack {
            shape.fill(Self.gray(isDark, 0.86, (0.42, 0.46, 0.56))).offset(y: side)
            shape.fill(LinearGradient(
                colors: [Self.gray(isDark, 0.995, (0.74, 0.78, 0.86)), Self.gray(isDark, 0.955, (0.66, 0.7, 0.79))], startPoint: .top,
                endPoint: .bottom))
            shape.strokeBorder(Color.white.opacity(isDark ? 0.35 : 0.9), lineWidth: 1).mask(
                LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .center))
        }
    }
}

/// The card: a small porcelain plate under the floor.
struct FloorCard: View {
    let said: FloorSaid
    /// More than it says now, for the card to have room for.
    var room: FloorSaid?
    let isDark: Bool
    /// What a press on it does, where there is something.
    var button: String?
    var action: () -> Void = {}

    private func gray(_ day: Double, _ night: (Double, Double, Double)) -> Color { FloorPlate.gray(isDark, day, night) }
    var body: some View {
        VStack(spacing: 3) {
            ZStack(alignment: .top) {
                // As wide as it can be, and as high as the longest words are.
                if let room { words(room).frame(maxWidth: .infinity).hidden() }
                words(said)
            }
            if let button {
                Button(action: action) {
                    Text(verbatim: button).font(.subheadline.weight(.semibold)).padding(.horizontal, 18)
                        .frame(minHeight: 44).foregroundStyle(gray(0.99, (0.72, 0.76, 0.84)))
                        .background(Color(white: 0.1), in: Capsule()).contentShape(Capsule())
                }
                .buttonStyle(CrewPressStyle())
                .padding(.top, 6)
            }
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
        .foregroundStyle(Color(white: 0.08))
        .padding(.horizontal, 22)
        .padding(.vertical, 12)
        .frame(minWidth: 150)
        .background { FloorPlate(isDark: isDark, side: 4) }
        .compositingGroup()
        .shadow(color: .black.opacity(isDark ? 0.5 : 0.18), radius: 9, y: 7)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .frame(maxWidth: 420)
    }
    private func words(_ said: FloorSaid) -> some View {
        VStack(spacing: 3) {
            Text(verbatim: said.title).font(.headline).monospacedDigit().lineLimit(2).minimumScaleFactor(0.8)
            ForEach(said.lines.indices, id: \.self) { index in
                Text(verbatim: said.lines[index]).font(.subheadline).opacity(0.78).lineLimit(2).minimumScaleFactor(0.8)
                    .monospacedDigit()
            }
        }
    }
}
