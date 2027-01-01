// The Studio's pages as the app puts them on a stack of its own, so the system's back leads from one to the
// one under it and out to where the Studio was entered.

#if os(iOS)
import CrossyDesign
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

/// Where the Studio's pages can go. The stack they are on is the app's, and so is a room.
public struct StudioWays {
    /// What the app's stack holds for one of these pages, so that a row can be a link.
    var link: (StudioPage) -> any Hashable = { $0 }
    /// Straight to a puzzle, over the list of them.
    var puzzle: (String) -> Void = { _ in }
    var room: (_ gameId: String) -> Void = { _ in }
    /// The link to a room, on the system's share sheet.
    var share: (_ link: URL) -> Void = { _ in }
    /// Sign in again, and come back to this puzzle.
    var signIn: (_ puzzleId: String) -> Void = { _ in }
    /// Back to the list.
    var back: () -> Void = {}

    init() {}
    public init(
        link: @escaping (StudioPage) -> any Hashable, puzzle: @escaping (String) -> Void,
        room: @escaping (_ gameId: String) -> Void, share: @escaping (_ link: URL) -> Void,
        signIn: @escaping (_ puzzleId: String) -> Void, back: @escaping () -> Void
    ) {
        self.link = link
        self.puzzle = puzzle
        self.room = room
        self.share = share
        self.signIn = signIn
        self.back = back
    }
}

extension EnvironmentValues {
    @Entry var studioWays = StudioWays()
}

/// One of the Studio's pages. `StudioDoor.enter` comes first.
public struct StudioPageView: View {
    /// Its own from its first moment to its last, so it stands as it was while it slides away.
    @State private var home: StudioHome?
    private let page: StudioPage
    private let ways: StudioWays
    private let tools: AnyView?
    @Environment(\.colorScheme) private var scheme

    /// `tools`: sections of a Debug build's own, under the list of puzzles.
    public init(_ door: StudioDoor, _ page: StudioPage, ways: StudioWays, tools: AnyView? = nil) {
        _home = State(initialValue: door.home)
        self.page = page
        self.ways = ways
        self.tools = tools
    }

    public var body: some View {
        let paint = StudioPaint(dark: scheme == .dark)
        Group {
            if let home {
                switch page {
                case .puzzles: StudioList(home: home, tools: tools)
                case .trash: StudioTrash(home: home)
                case .puzzle(let id): StudioPuzzlePage(home: home, id: id)
                }
            }
        }
        .tint(paint.ink)
        .environment(\.studioPaint, paint)
        .environment(\.studioWays, ways)
    }
}

/// The web view the word list is searched in. It draws nothing, and works only while it is in a window, so
/// this goes behind the app and stays there while a page covers another.
public struct StudioFiller: View {
    private let door: StudioDoor
    public init(_ door: StudioDoor) { self.door = door }

    public var body: some View {
        if let rig = door.home?.rig {
            Window(beside: rig.beside)
                .frame(width: 1, height: 1).opacity(0.01).accessibilityHidden(true)
                .id(ObjectIdentifier(rig))
        }
    }

    private struct Window: UIViewRepresentable {
        let beside: WebBeside
        func makeUIView(context: Context) -> UIView {
            #if DEBUG
                // The UI tests ask what is on screen, and a web view on screen makes each answer take 30 seconds.
                if ProcessInfo.processInfo.environment["STUDIO_WEB_OFFSCREEN"] != nil { return UIView() }
            #endif
            return beside.view
        }
        func updateUIView(_ view: UIView, context: Context) {}
    }
}

extension View {
    /// An alert for as long as there is something to say in it.
    func alert<Said>(_ title: String, for said: Binding<Said?>, @ViewBuilder buttons: (Said) -> some View) -> some View {
        let isUp = Binding(get: { said.wrappedValue != nil }, set: { if !$0 { said.wrappedValue = nil } })
        return alert(title, isPresented: isUp, presenting: said.wrappedValue, actions: buttons)
    }
}
#endif
