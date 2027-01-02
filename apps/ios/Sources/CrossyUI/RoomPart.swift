// A part of the room, built in a turn of its own.

import SwiftUI

/// What a view is given is kept in it by value, and a stack of views is one value with all of them in it. SwiftUI and the
/// builders each hold that value several times over on the main thread's stack, which a device gives 1 MB. A part is only
/// how it is built: its own views are made when it is its turn, and their room on the stack is given back before the next.
struct RoomPart<Content: View>: View {
    private let content: () -> Content

    init(@ViewBuilder _ content: @escaping () -> Content) { self.content = content }

    var body: some View { content() }
}
