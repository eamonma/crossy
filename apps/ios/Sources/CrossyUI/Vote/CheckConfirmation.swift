import CrossyCopy
import SwiftUI

extension View {
    /// The question before a check by somebody who is alone, who has no room to ask (PROTOCOL.md section 10).
    func checkConfirmation(isPresented: Binding<Bool>, onCheck: @escaping () -> Void) -> some View {
        confirmationDialog(Copy.check.confirm.title, isPresented: isPresented, titleVisibility: .visible) {
            Button(Copy.check.confirm.action, action: onCheck)
            Button(Copy.check.confirm.cancel, role: .cancel) {}
        } message: {
            // Word-for-word the web dialog's body: the permanence disclosure (D27's
            // permanent count) reaches every platform the same way.
            Text(verbatim: Copy.check.confirm.body)
        }
    }
}
