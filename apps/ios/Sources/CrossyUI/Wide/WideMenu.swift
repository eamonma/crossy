// The layouts in the room's bar: the one there is, as a picture, and a menu of all of them by name.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct WideMenu: View {
    let ground: GridGround
    let offer: WideOffer

    var body: some View {
        let chosen = offer.layouts.first { $0.id == offer.chosen }
        Menu {
            Picker(Copy.solve.wideLayout.title, selection: Binding(get: { offer.chosen }, set: offer.choose)) {
                ForEach(offer.layouts) { one in
                    Label {
                        Text(verbatim: one.name)
                    } icon: {
                        one.picture.image
                    }
                    .tag(one.id)
                }
            }
            .pickerStyle(.inline)
            .labelsHidden()
        } label: {
            chosen?.picture.image
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .frame(width: 28, height: 28)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(Text(verbatim: Copy.solve.wideLayout.title))
        .accessibilityValue(Text(verbatim: chosen?.name ?? ""))
    }
}
