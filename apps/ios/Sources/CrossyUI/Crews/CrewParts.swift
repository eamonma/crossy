// The pieces the crews screens share: their buttons, a puzzle's pattern, and a press that answers under
// the finger.

import CrossyCopy
import CrossyCrews
import CrossyDesign
import CrossyProtocol
import SwiftUI

private struct CrewsWaitingKey: EnvironmentKey {
    static let defaultValue = 0
}

extension EnvironmentValues {
    /// How many invitations wait outside the room, for the room's back button.
    public var crewsWaiting: Int {
        get { self[CrewsWaitingKey.self] }
        set { self[CrewsWaitingKey.self] = newValue }
    }
}

/// The one filled button on a screen: a system prominent button in ink.
struct CrewMainButton: View {
    let title: String
    var isWide = true
    var isBusy = false
    let action: () -> Void
    @Environment(\.gridGround) private var ground

    init(_ title: String, isWide: Bool = true, isBusy: Bool = false, action: @escaping () -> Void) {
        self.title = title
        self.isWide = isWide
        self.isBusy = isBusy
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(verbatim: title)
                .font(isWide ? .headline : .subheadline.weight(.semibold))
                .foregroundStyle(Color(rgb: ground.tokens.canvas))
                .multilineTextAlignment(.center)
                .frame(maxWidth: isWide ? .infinity : nil)
                .opacity(isBusy ? 0.6 : 1)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.capsule)
        .controlSize(isWide ? .large : .regular)
        .tint(Color(rgb: ground.tokens.ink))
        .disabled(isBusy)
    }
}

/// The other button. Under a wide one it is words alone; beside a small one it is a quiet capsule.
struct CrewOtherButton: View {
    let title: String
    var isWide = true
    let action: () -> Void
    @Environment(\.gridGround) private var ground

    init(_ title: String, isWide: Bool = true, action: @escaping () -> Void) {
        self.title = title
        self.isWide = isWide
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(verbatim: title)
                .font(isWide ? .headline : .subheadline.weight(.semibold))
                .multilineTextAlignment(.center)
                .frame(maxWidth: isWide ? .infinity : nil, minHeight: isWide ? 44 : 34)
                .padding(.horizontal, isWide ? 0 : 14)
                .background(Color(rgb: ground.tokens.ink).opacity(isWide ? 0 : 0.08), in: Capsule())
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
    }
}

struct CrewPressStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.easeOut(duration: 0.14), value: configuration.isPressed)
    }
}

/// A cross with a finger's room round it.
struct CrewCloseButton: View {
    let label: String
    let action: () -> Void
    @Environment(\.gridGround) private var ground

    var body: some View {
        Button(action: action) {
            Image(systemName: "xmark")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(ground.crewQuiet)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: label))
    }
}

struct CrewPuzzleFaceView: View {
    let face: CrewPuzzleFace
    @Environment(\.gridGround) private var ground

    var body: some View {
        PuzzleSilhouetteView(rows: face.rows, cols: face.cols, mask: face.mask, ground: ground)
    }
}

extension CrewInvitation {
    /// The puzzle it is to, nil for a question.
    var face: CrewPuzzleFace? {
        if case .puzzle(let game) = invitation.subject { return game.face }
        return nil
    }

    /// The crew's chairs as the invitation has them, with the reader's own in gold while it waits.
    func chairs(you: String) -> [CrewChair] {
        var here: [String]?
        if !isEnded {
            switch invitation.subject {
            case .puzzle(let game): here = game.here
            case .wait(let wait): here = wait.here
            case .crew: break
            }
        }
        return CrewChair.of(invitation.crew.people, you: you, here: here, waitsForYou: !isEnded)
    }

    /// The crew, with the puzzle on the table, or whoever is making the puzzle.
    func mark(you: String, size: CGFloat) -> CrewMark {
        let isMaking = if case .wait = invitation.subject { true } else { false }
        return CrewMark(chairs: chairs(you: you), you: you, size: size, face: face, isMaking: isMaking)
    }
}

/// A solved puzzle in a crew's list: its pattern, its name, when and in how long, and who was there.
struct CrewSolvedRow: View {
    let game: CrewPuzzleSolved
    let people: [CrewPerson]
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let called = CrewWords.calledAtTable(people)
        let ago = CrewWords.ago(game.completedAt, now: .now)
        let by = game.solve.by.compactMap { id in people.first { $0.userId == id } }
        HStack(spacing: 12) {
            CrewPuzzleFaceView(face: game.face).frame(width: 44, height: 44)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: CrewWords.puzzle(game.face)).font(.body.weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                Text(
                    verbatim: game.solve.seconds.map {
                        Copy.crews.page.together.solvedIn(ago: ago, time: CrewWords.time($0))
                    } ?? Copy.crews.page.together.solved(ago: ago)
                )
                .font(.footnote).foregroundStyle(ground.crewQuiet)
            }
            Spacer(minLength: 4)
            if !type.isAccessibilitySize {
                CrewFaces(
                    people: by, others: game.solve.others,
                    label: Copy.crews.page.together.by(names: CrewWords.solvers(game.solve, called)))
            }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
