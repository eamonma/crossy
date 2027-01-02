// What a finish asks over the room: who is in the crew it makes, and whether the puzzle may come out of its crew.

import SwiftUI

struct FinishAsks: ViewModifier {
    let offer: FinishOfferModel?
    /// The finished room, where there is one.
    let room: () -> FinishedRoom?
    @Environment(\.crewFinish) private var crewFinish

    func body(content: Content) -> some View {
        content
            .sheet(isPresented: Binding(get: { offer?.isMaking == true }, set: { offer?.isMaking = $0 })) {
                if let offer, let room = room() {
                    MakeCrewForm(offer.form(at: room)) { crewFinish?.made($0, offer) }
                }
            }
            .confirmationDialog(
                offer?.question?.title ?? "",
                isPresented: Binding(get: { offer?.question != nil }, set: { if !$0 { offer?.question = nil } }),
                titleVisibility: .visible, presenting: offer?.question
            ) { question in
                Button(question.yes, role: .destructive) {
                    if let offer, let room = room() { Task { await offer.confirm(at: room) } }
                }
            } message: { question in
                Text(verbatim: question.body)
            }
    }
}
