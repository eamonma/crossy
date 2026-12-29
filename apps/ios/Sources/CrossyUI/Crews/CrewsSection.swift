// Crews at the top of Rooms: the crews pinned as pictures, and an invitation beside the crew it is from.
// One invitation speaks from its crew's picture with room to itself. Several are a line each on one
// paper, so three of them leave the rooms on the screen, and each is still answered in one press. What
// shows, and in what order, is `placeInvitations`; the words are CrewWords'.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import CrossyProtocol
import SwiftUI

struct CrewsSection: View {
    let crews: CrewsModel
    let zoom: RoomZoomSource?
    let onOpenCrew: (String) -> Void
    /// Into the room of a crew's puzzle.
    let onOpenPuzzle: (Crew, CrewPuzzleOn) -> Void
    /// Into the waiting room of a puzzle being made for a crew.
    let onOpenMaking: (Crew, CrewMaking) -> Void
    let onStart: (String) -> Void
    /// What somebody asked the reader about, after the invitations (design/solve/ASKING.md A20).
    var asked: AskedCards? = nil
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var showsAll = false
    /// The order things stood in, so that one that has gone says so where it was, and how tall each was.
    @State private var crewOrder: [String] = []
    @State private var cardOrder: [String] = []
    @State private var noticeOrder: [String] = []
    @State private var heights: [Place: CGFloat] = [:]

    /// The crews shown before All crews.
    private static let shown = 6

    private var places: Places { crews.places }

    private var cards: [CrewInvitation] {
        (crews.home?.band?.groups ?? []).flatMap(\.cards).compactMap { crews.rows[$0.id] }
    }

    private func height(_ place: Place, _ usual: CGFloat) -> CGFloat { heights[place] ?? usual }

    /// A crew with something to say stands beside what it says, and the rest stay pinned.
    private var pinned: [Crew] {
        let speaking = Set(cards.map(\.invitation.crew.crewId))
        return crews.known.filter { !speaking.contains($0.crewId) }
    }

    var body: some View {
        if crews.isOn {
            VStack(alignment: .leading, spacing: 10) {
                heading
                notices
                invitations
                asked
                body(of: crews.crews)
            }
            .animation(CrewMotion.settle(reduceMotion), value: crews.home)
            .animation(CrewMotion.settle(reduceMotion), value: crews.hidesCard)
            .padding(.bottom, 8)
        } else if let blanks = crews.blanks, blanks > 0 {
            VStack(alignment: .leading, spacing: 10) {
                heading.disabled(true)
                asked
                blank(blanks)
            }
            .padding(.bottom, 8)
        }
    }

    private var heading: some View {
        ViewThatFits(in: .horizontal) {
            HStack { title; Spacer(minLength: 12); if !showsCard { newCrew } }.frame(minHeight: 44)
            VStack(alignment: .leading, spacing: 0) { title; if !showsCard { newCrew } }
        }
        .accessibilityElement(children: .contain)
        // The page's own title does not grow, and a section is not louder than its page.
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    /// The card for someone in no crew has New crew on it, so the heading has none until the card goes.
    private var showsCard: Bool {
        guard case .ready(let all) = crews.crews else { return false }
        return all.isEmpty && !crews.hidesCard && cards.isEmpty && crews.left.isEmpty
    }

    private var title: some View {
        Text(verbatim: Copy.crews.title).font(.title3.bold()).foregroundStyle(Color(rgb: ground.tokens.ink))
            .lineLimit(1)
            .accessibilityAddTraits(.isHeader)
            // New crew is the taller of the two, so without this it would be read first.
            .accessibilitySortPriority(1)
    }

    private var newCrew: some View {
        Button(action: crews.newCrew) {
            Label(Copy.crews.new, systemImage: "plus").labelStyle(.titleAndIcon).lineLimit(1)
                .frame(minHeight: 44).contentShape(Rectangle())
        }
        .font(.subheadline.weight(.semibold)).foregroundStyle(Color(rgb: ground.tokens.ink))
        .buttonStyle(.plain)
    }

    private var notices: some View {
        let known = crews.notices
        let order = Places.keeping(of: noticeOrder, in: known.map(\.id)) { places.said[.notice($0)] != nil }
        return ForEach(order, id: \.self) { id in
            if let notice = known.first(where: { $0.id == id }), places.said[.notice(id)] == nil {
                CrewNoticeCard(notice: notice, crews: crews).measured(.notice(id), in: $heights)
            } else {
                turned(.notice(id), 100)
            }
        }
        .onChange(of: order, initial: true) { noticeOrder = order }
    }

    private func turned(_ place: Place, _ usual: CGFloat) -> some View {
        PlaceTurned(place: place, places: places, height: height(place, usual), cornerRadius: 20)
    }

    // MARK: Invitations

    @ViewBuilder private var invitations: some View {
        let cards = cards
        let known = Dictionary(cards.map { ($0.id, $0) }) { a, _ in a }
        let order = Places.keeping(of: cardOrder, in: cards.map(\.id)) { places.stands(.invitation($0)) }
        Group {
            if order.count == 1, let only = order.first {
                if let row = known[only], places.said[.invitation(only)] == nil {
                    CrewInvitationBubble(row: row, crews: crews, zoom: zoom, onOpenCrew: openCrew(row))
                        .measured(.invitation(only), in: $heights)
                        .transition(arrival)
                } else {
                    turned(.invitation(only), 128).transition(.opacity)
                }
            } else if order.count > 1 {
                several(order, known)
            }
        }
        .onChange(of: order, initial: true) { cardOrder = order }
    }

    private func several(_ order: [String], _ known: [String: CrewInvitation]) -> some View {
        VStack(spacing: 0) {
            ForEach(order, id: \.self) { id in
                if id != order.first { Divider().padding(.leading, 70) }
                if let row = known[id], places.said[.invitation(id)] == nil {
                    CrewInvitationLine(row: row, crews: crews, zoom: zoom).measured(.invitation(id), in: $heights)
                } else {
                    PlaceTurned(
                        place: .invitation(id), places: places, height: height(.invitation(id), 72), hasPaper: false)
                }
            }
        }
        .background(ground.crewBubble, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: Copy.crews.waiting.many(count: known.count)))
        .transition(arrival)
    }

    private var arrival: AnyTransition {
        guard crews.home?.arrives?.slides != false, !reduceMotion else { return .opacity }
        return .move(edge: .top).combined(with: .opacity)
    }

    /// Only a crew the reader is in has a page to open.
    private func openCrew(_ row: CrewInvitation) -> (() -> Void)? {
        let crewId = row.invitation.crew.crewId
        guard crews.crew(crewId) != nil else { return nil }
        return { onOpenCrew(crewId) }
    }

    // MARK: Pins

    @ViewBuilder
    private func body(of state: CrewsModel.Crews) -> some View {
        switch state {
        case .loading: blank(crews.blanks ?? 0)
        case .failed:
            HStack(spacing: 12) {
                Text(verbatim: Copy.crews.loadFailed).font(.subheadline).foregroundStyle(ground.crewQuiet)
                CrewOtherButton(Copy.crews.retry, isWide: false) { Task { await crews.reload() } }
            }
        case .ready(let all):
            if all.isEmpty, crewOrder.allSatisfy({ !places.stands(.crew($0)) }), crews.left.isEmpty {
                // Somebody with an invitation to answer has something better to read.
                if showsCard {
                    NoCrewsCard(onNew: crews.newCrew) { crews.hideCard() }
                        .transition(.opacity)
                }
            } else {
                pins
            }
        }
    }

    private var columns: [GridItem] {
        Array(
            repeating: GridItem(.flexible(), spacing: 8, alignment: .top),
            count: type.isAccessibilitySize ? 2 : 3)
    }

    /// The crews on the page, with any that was left where its picture was.
    private var pinOrder: [String] {
        let shown = (showsAll ? pinned[...] : pinned.prefix(Self.shown)).map(\.crewId)
        let order = Places.keeping(of: crewOrder, in: shown) { id in
            places.stands(.crew(id)) || crews.left.contains { $0.crewId == id }
        }
        // One that was left before the page ever stood.
        return order + crews.left.map(\.crewId).filter { !order.contains($0) }
    }

    @ViewBuilder private var pins: some View {
        let known = Dictionary(pinned.map { ($0.crewId, $0) }) { a, _ in a }
        let visible = pinOrder
        if !visible.isEmpty {
            LazyVGrid(columns: columns, spacing: 14) {
                ForEach(visible, id: \.self) { id in
                    if let crew = known[id], places.said[.crew(id)] == nil {
                        pin(crew).measured(.crew(id), in: $heights).transition(.opacity)
                    } else {
                        PlacePicture(place: .crew(id), places: places, height: height(.crew(id), 150))
                            .transition(.opacity)
                    }
                }
            }
            .onChange(of: visible, initial: true) { crewOrder = visible }
        }
        if pinned.count > Self.shown, !showsAll {
            CrewOtherButton(Copy.crews.all, isWide: false) { showsAll = true }
        }
    }

    private func pin(_ crew: Crew) -> some View {
        CrewPin(
            crew: crew, you: crews.you, zoom: zoom, onOpen: { onOpenCrew(crew.crewId) },
            onOpenPuzzle: { onOpenPuzzle(crew, $0) }, onOpenMaking: { onOpenMaking(crew, $0) },
            onStart: { onStart(crew.crewId) })
    }

    @ViewBuilder
    private func blank(_ count: Int) -> some View {
        if count > 0 {
            LazyVGrid(columns: columns, spacing: 14) {
                ForEach(0..<min(count, Self.shown), id: \.self) { _ in
                    VStack(spacing: 8) {
                        BlankBlock(Circle(), ground: ground).frame(width: 66, height: 66).padding(17)
                        BlankBlock(Capsule(), ground: ground).frame(width: 72, height: 12)
                    }
                }
            }
            .loadingRegion(Copy.crews.loading)
        }
    }
}

extension View {
    /// How tall this is, for what it turns into where it says something.
    fileprivate func measured(_ place: Place, in heights: Binding<[Place: CGFloat]>) -> some View {
        onGeometryChange(for: CGFloat.self) { $0.size.height } action: { heights.wrappedValue[place] = $0 }
    }
}

// MARK: - A pinned crew

private struct CrewPin: View {
    let crew: Crew
    let you: String
    let zoom: RoomZoomSource?
    let onOpen: () -> Void
    let onOpenPuzzle: (CrewPuzzleOn) -> Void
    let onOpenMaking: (CrewMaking) -> Void
    let onStart: () -> Void
    @Environment(\.gridGround) private var ground

    var body: some View {
        let name = CrewWords.name(crew.brief, you: you)
        let on = crew.on.first
        Button(action: onOpen) {
            VStack(spacing: 4) {
                CrewMark(
                    chairs: CrewChair.of(crew.people, you: you, here: on?.here), you: you, size: 100,
                    face: on?.face)
                    .modifier(CrewRoomSource(zoom: zoom, gameId: on?.face.gameId))
                // A crew nobody named is called by its people's names.
                Text(verbatim: name).font(.footnote.weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                TimelineView(.periodic(from: .now, by: 60)) { context in
                    Text(verbatim: CrewWords.line(crew, you: you, now: context.date)).font(.caption2)
                        .foregroundStyle(ground.crewQuiet)
                }
            }
            // A whole name, and what they are doing.
            .lineLimit(3)
            .multilineTextAlignment(.center)
            .dynamicTypeSize(...DynamicTypeSize.accessibility1)
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .accessibilityLabel(Text(verbatim: Copy.crews.openCrew(crew: name)))
        .accessibilityValue(Text(verbatim: CrewWords.line(crew, you: you, now: .now)))
        .contextMenu {
            if let making = crew.making.first {
                wayIn(
                    inRoom: making.inRoom, to: CrewWords.say(making: making, of: crew, you: you).title,
                    systemImage: "hourglass"
                ) { onOpenMaking(making) }
            }
            if let on {
                wayIn(inRoom: on.inRoom, to: CrewWords.puzzle(on.face), systemImage: "arrow.right.circle") {
                    onOpenPuzzle(on)
                }
            }
            Button(action: onStart) {
                Label { Text(verbatim: crew.startTitle) } icon: { SquareIcon.newGame.image }
            }
        }
    }

    /// Into one of a crew's puzzles, and which one: a crew can be making a puzzle while it solves another.
    private func wayIn(
        inRoom: Bool, to which: String, systemImage: String, action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            // A menu draws the second line small, under the first.
            Text(verbatim: CrewWords.enter(inRoom: inRoom))
            Text(verbatim: which)
            Image(systemName: systemImage)
        }
    }
}

extension Crew {
    var startTitle: String { lastSolvedAt == nil ? Copy.crews.page.startFirst : Copy.crews.page.start }
}

/// Stamps a crew's picture as what the room of its puzzle grows out of.
struct CrewRoomSource: ViewModifier {
    let zoom: RoomZoomSource?
    let gameId: String?

    func body(content: Content) -> some View {
        if let gameId {
            content.modifier(RoomZoomSourceMark(source: zoom, gameId: gameId))
        } else {
            content
        }
    }
}

// MARK: - One invitation

/// Words that come from a crew's picture, as a message does from a group's.
struct CrewBubble<Picture: View, Words: View>: View {
    let size: CGFloat
    @ViewBuilder var picture: Picture
    @ViewBuilder var words: Words
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let stands = type.isAccessibilitySize
        let layout =
            stands
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(alignment: .bottom, spacing: 10))
        layout {
            picture.frame(width: size, height: size)
            VStack(alignment: .leading, spacing: 4) { words }
                .padding(.horizontal, 14).padding(.vertical, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(alignment: .bottomLeading) { paper(tail: !stands) }
        }
    }

    private func paper(tail: Bool) -> some View {
        ZStack(alignment: .bottomLeading) {
            if tail { BubbleTail().fill(ground.crewBubble).frame(width: 18, height: 18).offset(x: -6) }
            RoundedRectangle(cornerRadius: 20, style: .continuous).fill(ground.crewBubble)
        }
        .shadow(color: .black.opacity(ground.isDark ? 0 : 0.06), radius: 6, y: 2)
    }
}

private struct BubbleTail: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.maxY))
        p.addQuadCurve(
            to: CGPoint(x: r.width * 0.38, y: r.minY), control: CGPoint(x: r.width * 0.42, y: r.height * 0.7))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY * 0.6))
        p.addQuadCurve(
            to: CGPoint(x: r.minX, y: r.maxY), control: CGPoint(x: r.width * 0.6, y: r.maxY * 1.06))
        p.closeSubpath()
        return p
    }
}

struct CrewInvitationBubble: View {
    let row: CrewInvitation
    let crews: CrewsModel
    var zoom: RoomZoomSource?
    var onOpenCrew: (() -> Void)?
    @Environment(\.gridGround) private var ground

    var body: some View {
        let said = row.said(you: crews.you)
        CrewBubble(size: 104) {
            picture
        } words: {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: said.title).font(.headline).foregroundStyle(Color(rgb: ground.tokens.ink))
                if let line = said.line {
                    Text(verbatim: line).font(.subheadline).foregroundStyle(ground.crewQuiet)
                }
            }
            .accessibilityElement(children: .combine)
            CrewAnswers(row: row, crews: crews).padding(.top, 6)
        }
    }

    @ViewBuilder private var picture: some View {
        let mark = row.mark(you: crews.you, size: 104)
            .modifier(CrewRoomSource(zoom: zoom, gameId: row.face?.gameId))
        if let onOpenCrew {
            Button(action: onOpenCrew) { mark }
                .buttonStyle(CrewPressStyle())
                .accessibilityLabel(
                    Text(
                        verbatim: Copy.crews.openCrew(
                            crew: CrewWords.name(row.invitation.crew, you: crews.you))))
        } else {
            mark
        }
    }
}

/// Join and Not now, or Done where there is nothing left to join.
struct CrewAnswers: View {
    let row: CrewInvitation
    let crews: CrewsModel

    var body: some View {
        if row.isEnded {
            CrewOtherButton(Copy.crews.waiting.done, isWide: false) { crews.clear(row.id) }
        } else {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { join.fixedSize(); later.fixedSize() }
                VStack(alignment: .leading, spacing: 8) { join; later }
            }
        }
    }

    private var join: some View {
        CrewJoinButton(row: row, crews: crews, title: row.joinTitle)
    }

    private var later: some View {
        CrewOtherButton(Copy.crews.waiting.notNow, isWide: false) {
            Task { await crews.notNow(row.id) }
        }
    }
}

struct CrewJoinButton: View {
    let row: CrewInvitation
    let crews: CrewsModel
    let title: String
    @State private var presses = 0

    var body: some View {
        CrewMainButton(title, isWide: false, isBusy: crews.busy.contains(row.id)) {
            presses += 1
            Task { await crews.join(invitation: row.id) }
        }
        .accessibilityLabel(Text(verbatim: row.joinTitle))
        .sensoryFeedback(.impact(weight: .medium), trigger: presses)
    }
}

extension CrewInvitation {
    var joinTitle: String {
        if case .crew = invitation.subject { return Copy.crews.waiting.joinCrew }
        // A puzzle being made says what it will say once it has landed, so nothing changes under a finger.
        return Copy.crews.page.joinPuzzle
    }
}

// MARK: - One of several

/// One of several invitations: who and what, whose, Join, and a cross that is Not now.
private struct CrewInvitationLine: View {
    let row: CrewInvitation
    let crews: CrewsModel
    let zoom: RoomZoomSource?
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let layout =
            type.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(alignment: .center, spacing: 10))
        layout {
            HStack(spacing: 10) {
                // The largest text needs the whole line, and says whose the invitation is.
                if !type.isAccessibilitySize {
                    row.mark(you: crews.you, size: 56)
                        .modifier(CrewRoomSource(zoom: zoom, gameId: row.face?.gameId))
                }
                words
            }
            if type.isAccessibilitySize {
                CrewAnswers(row: row, crews: crews)
            } else {
                answers
            }
        }
        .padding(.leading, 8).padding(.trailing, type.isAccessibilitySize ? 8 : 2).padding(.vertical, 6)
    }

    private var words: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(verbatim: row.said(you: crews.you).title).font(.subheadline.weight(.semibold))
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .lineLimit(type.isAccessibilitySize ? nil : 3)
            Text(verbatim: CrewWords.name(row.invitation.crew, you: crews.you)).font(.caption)
                .foregroundStyle(ground.crewQuiet)
                .lineLimit(type.isAccessibilitySize ? nil : 1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: row.said(you: crews.you).spoken))
    }

    /// The same buttons stand on every line, so each says which invitation it answers.
    @ViewBuilder private var answers: some View {
        let which = Text(verbatim: row.said(you: crews.you).title)
        HStack(spacing: 0) {
            if row.isEnded {
                CrewCloseButton(label: Copy.crews.waiting.done) { crews.clear(row.id) }
                    .accessibilityHint(which)
            } else {
                CrewJoinButton(row: row, crews: crews, title: Copy.rooms.join).fixedSize()
                    .accessibilityHint(which)
                CrewCloseButton(label: Copy.crews.waiting.notNow) { Task { await crews.notNow(row.id) } }
                    .accessibilityHint(which)
            }
        }
    }
}

// MARK: - Said once

/// What a crew's switch did by itself, and being removed.
private struct CrewNoticeCard: View {
    let notice: CrewNotice
    let crews: CrewsModel
    @Environment(\.gridGround) private var ground

    var body: some View {
        let said = CrewWords.say(notice: notice, you: crews.you)
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: said.title).font(.headline).foregroundStyle(Color(rgb: ground.tokens.ink))
                if let line = said.line {
                    Text(verbatim: line).font(.subheadline).foregroundStyle(ground.crewQuiet)
                }
            }
            .accessibilityElement(children: .combine)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { buttons }.fixedSize()
                VStack(alignment: .leading, spacing: 8) { buttons }
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(CardPaper(cornerRadius: 20, ground: ground))
    }

    @ViewBuilder private var buttons: some View {
        if notice.kind == .quiet {
            CrewOtherButton(Copy.crews.quiet.keep, isWide: false) { answer(true) }
        }
        CrewOtherButton(
            notice.kind == .quiet ? Copy.crews.quiet.leave : Copy.crews.waiting.done, isWide: false
        ) { answer(false) }
    }

    private func answer(_ keep: Bool) { Task { await crews.answer(notice, keepShowing: keep) } }
}

// MARK: - No crews

/// For someone in no crew. The cross or a swipe takes the card away for good, and Crews with New crew
/// stands where it was, so there is nothing to bring back.
private struct NoCrewsCard: View {
    let onNew: () -> Void
    let onClose: () -> Void
    @Environment(\.gridGround) private var ground

    /// A table nobody sits at yet, in nobody's colours.
    private static let nobody = (0..<4).map {
        CrewChair(
            id: "\($0)", name: "", initial: "", avatarUrl: nil, slot: 0, stands: .asked, isAnyones: true)
    }

    var body: some View {
        VStack(spacing: 14) {
            CrewTable(chairs: Self.nobody, you: nil, size: 120, isMark: true) {}
                .accessibilityHidden(true)
            Text(verbatim: Copy.crews.empty.body).font(.subheadline)
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .multilineTextAlignment(.center)
            CrewMainButton(Copy.crews.new, action: onNew)
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .background(CardPaper(cornerRadius: 20, ground: ground))
        .overlay(alignment: .topTrailing) {
            CrewCloseButton(label: Copy.crews.empty.close, action: onClose).padding(4)
        }
        .crewSwipeAway(onClose)
        .accessibilityElement(children: .contain)
        .accessibilityAction(.escape, onClose)
    }
}

// MARK: - Below the rooms

/// Not now is not no: kept here for as long as there is something to join.
struct CrewsPassed: View {
    let crews: CrewsModel
    let zoom: RoomZoomSource?
    @Environment(\.gridGround) private var ground
    @State private var isOpen = false

    var body: some View {
        let passed = (crews.home?.passed ?? []).compactMap { crews.rows[$0] }
        if !passed.isEmpty {
            DisclosureGroup(isExpanded: $isOpen) {
                ForEach(passed) { row in
                    HStack(spacing: 12) {
                        row.mark(you: crews.you, size: 64)
                            .modifier(CrewRoomSource(zoom: zoom, gameId: row.face?.gameId))
                        VStack(alignment: .leading, spacing: 6) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: row.said(you: crews.you).title)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                                Text(verbatim: CrewWords.kept(until: until(row))).font(.caption)
                                    .foregroundStyle(ground.crewQuiet)
                            }
                            .accessibilityElement(children: .combine)
                            CrewOtherButton(row.joinTitle, isWide: false) {
                                Task { await crews.join(invitation: row.id) }
                            }
                            .disabled(crews.busy.contains(row.id))
                        }
                        Spacer(minLength: 0)
                    }
                    .says(.passed(row.id), in: crews.places)
                    .padding(.vertical, 8)
                }
            } label: {
                Text(verbatim: CrewWords.passed(passed.map(\.invitation)))
                    .font(.subheadline).frame(minHeight: 44).multilineTextAlignment(.leading)
            }
            .tint(ground.crewQuiet)
            .foregroundStyle(ground.crewQuiet)
        }
    }

    private func until(_ row: CrewInvitation) -> String? {
        if case .passed(let row) = row { return row.keptUntil }
        return nil
    }
}
