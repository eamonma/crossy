// The camera sheet: one sheet for every code a phone reads off another screen. Join a room and
// Show on a TV are the same act (a code on a screen across the room, read by the camera or
// written by hand), so they are the same sheet with different words (JoinCodeScreen,
// ShowOnTVSheet).
//
// Three things, top to bottom, and nothing else:
//
//   the window    the camera, with one mark in its middle (CodeWindow)
//   the squares   the code as a crossword entry, as wide as the window (CodeSquares)
//   one line      what to do, what is happening, or why not
//
// No field and no button. The camera fills the squares or a hand does, and the last square
// sends. While the code is on its way the mark closes and the line says so; a refusal says its
// sentence and leaves the code standing to be read against the screen it came from; an accepted
// code draws its check, and the sheet closes itself after a held beat (CodeSheetModel).
//
// The camera stays live while a code is typed (owner ruling 2026-07-11): the keyboard takes
// room from the window, never the window itself, and the sheet rises a detent to give it back.
// With no camera (refused, absent, or a code that arrived already refused) the sheet is a card
// as tall as what it holds: the squares, up with the keyboard's own rise, the line saying the
// camera is off, and the way to Settings where there is one.
//
// The window zooms and focuses by hand (CodeZoom): a pinch, a double-tap between 1x and 2x, a tap
// to focus and meter. Nothing stands over the picture but a readout while two fingers pinch and a
// small mark where a tap landed, each gone within a second.
//
// Chrome carries no colour of its own (DESIGN.md §3). The one colour is the cursor in the
// squares, which is yours.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The sheet's pinned geometry and timing.
public enum CodeSheetLayout {
    /// The card (no camera) is as tall as what it holds, and never taller than this: a card,
    /// not a page.
    public static let cardCeiling: CGFloat = 320
    /// The card's height before it has been measured.
    static let cardEstimate: CGFloat = 232
    /// The camera sheet at rest: the window near square over the squares.
    public static let cameraDetent: CGFloat = 0.74
    /// The camera sheet while typing: it rises so the window keeps a live strip over the keys.
    public static let cameraTypingDetent: CGFloat = 0.96
    /// The least the window is ever given: a live strip, never a hairline.
    public static let windowFloor: CGFloat = 120
    /// The window's height at rest at most, so a tall phone does not stretch it into a column.
    public static let windowCeiling: CGFloat = 380
    /// How long an accepted code is shown before the sheet closes itself.
    public static let doneHold: Duration = .milliseconds(900)
    static let margin: CGFloat = 24

    /// The beat a sheet holds. A debug build's launch line may lengthen it (`-demoCodeHold
    /// <ms>`), so a still can be taken of a state that lasts under a second.
    public static func hold(_ standard: Duration) -> Duration {
        #if DEBUG
            let arguments = ProcessInfo.processInfo.arguments
            if let index = arguments.firstIndex(of: "-demoCodeHold"),
                arguments.indices.contains(index + 1), let ms = Int(arguments[index + 1])
            {
                return .milliseconds(ms)
            }
        #endif
        return standard
    }
}

/// The words one use of the sheet says.
public struct CodeSheetWords: Sendable {
    public let title: String
    /// Under the title, where to find the code; nil where the title says enough.
    public let hint: String?
    /// The squares' spoken label.
    public let fieldLabel: String
    /// Under the squares while the camera looks: the code can be typed instead.
    public let typeInstead: String
    /// While the code is on its way.
    public let sending: String
    /// Once it is accepted; nil where what happens next says it.
    public let done: String?
    /// In the window's place when the camera is refused or absent.
    public let cameraOff: String
    /// The button to the phone's Settings.
    public let openSettings: String
    /// When the camera reads a code of Crossy's that is not the one asked for.
    let other: @MainActor @Sendable (CrossyCode) -> String?

    public init(
        title: String, hint: String?, fieldLabel: String, typeInstead: String, sending: String,
        done: String?, cameraOff: String, openSettings: String,
        other: @escaping @MainActor @Sendable (CrossyCode) -> String?
    ) {
        self.title = title
        self.hint = hint
        self.fieldLabel = fieldLabel
        self.typeInstead = typeInstead
        self.sending = sending
        self.done = done
        self.cameraOff = cameraOff
        self.openSettings = openSettings
        self.other = other
    }
}

@available(iOS 17.0, macOS 14.0, *)
public struct CodeSheet: View {
    private let words: CodeSheetWords
    private let ground: GridGround
    /// Whose cursor the squares wear; nil is ink.
    private let cursor: IdentityColor?

    @State private var model: CodeSheetModel
    /// The field's own text: what the keyboard last made of it, settled to the model's code.
    @State private var text: String
    @State private var detent: PresentationDetent
    /// The card's measured height (no camera).
    @State private var cardHeight = CodeSheetLayout.cardEstimate
    @FocusState private var focused: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// - Parameters:
    ///   - incomplete: what return says on a short code; nil where the sheet has no words for it.
    ///   - standing: a code that arrives already refused (no camera is asked for).
    ///   - send: send the code; the answer is shown here.
    ///   - onDone: close the sheet, called once after an accepted code's beat.
    public init(
        words: CodeSheetWords,
        rule: CodeRule,
        ground: GridGround,
        cursor: IdentityColor? = nil,
        camera: CodeCamera?,
        incomplete: String? = nil,
        standing: CodeSheetModel.Standing? = nil,
        doneHold: Duration = CodeSheetLayout.doneHold,
        send: @escaping @MainActor (String) async -> CodeAnswer,
        onDone: @escaping @MainActor () -> Void
    ) {
        self.words = words
        self.ground = ground
        self.cursor = cursor
        let model = CodeSheetModel(
            rule: rule, incomplete: incomplete, standing: standing, camera: camera,
            other: words.other, doneHold: doneHold, send: send, onDone: onDone)
        _model = State(initialValue: model)
        _text = State(initialValue: model.code)
        _detent = State(
            initialValue: Self.windowed(model.camera)
                ? .fraction(CodeSheetLayout.cameraDetent)
                : .height(CodeSheetLayout.cardEstimate))
    }

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var quiet: Color { Color(rgb: ground.tokens.number) }

    /// The window shows while there is, or may yet be, a camera.
    private static func windowed(_ camera: CodeCameraStanding) -> Bool {
        camera == .live || camera == .probing
    }
    private var windowed: Bool { Self.windowed(model.camera) }

    private var resting: PresentationDetent {
        windowed ? .fraction(CodeSheetLayout.cameraDetent) : .height(cardHeight)
    }

    private var detents: Set<PresentationDetent> {
        windowed
            ? [
                .fraction(CodeSheetLayout.cameraDetent),
                .fraction(CodeSheetLayout.cameraTypingDetent),
            ]
            : [.height(cardHeight)]
    }

    public var body: some View {
        VStack(spacing: 0) {
            Text(verbatim: words.title)
                .font(.system(size: 24, weight: .bold))
                .foregroundStyle(ink)
                .accessibilityAddTraits(.isHeader)
                .padding(.top, 30)

            if let hint = words.hint {
                Text(verbatim: hint)
                    .font(.system(size: 15))
                    .foregroundStyle(quiet)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 6)
            }

            if windowed {
                CodeWindow(mark: mark, ground: ground) {
                    if model.camera == .live, let scanner = model.scanner {
                        CodeScannerPicture(model: model, scanner: scanner)
                    }
                }
                .overlay {
                    if model.camera == .live {
                        CodeZoomSurface(model: model)
                    }
                }
                .frame(
                    minHeight: CodeSheetLayout.windowFloor, maxHeight: CodeSheetLayout.windowCeiling
                )
                .padding(.top, 18)
                .transition(.opacity)
            }

            squares
                .padding(.top, 18)

            line
                .padding(.top, 12)

            if model.camera == .denied, let open = model.scanner?.openSettings {
                settings(open)
                    .padding(.top, 4)
            }
        }
        .padding(.horizontal, CodeSheetLayout.margin)
        .padding(.bottom, 16)
        // The card hugs what it holds, and says how tall that is; the camera sheet's window
        // takes what its detent leaves.
        .fixedSize(horizontal: false, vertical: !windowed)
        .onGeometryChange(for: CGFloat.self) { proxy in
            proxy.size.height
        } action: { height in
            guard !windowed else { return }
            let card = min(CodeSheetLayout.cardCeiling, height.rounded(.up))
            guard card != cardHeight else { return }
            cardHeight = card
            detent = .height(card)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Color(rgb: ground.tokens.canvas).ignoresSafeArea())
        .animation(reduceMotion ? nil : .crossyChrome, value: model.camera)
        #if os(iOS)
            .presentationDetents(detents, selection: $detent)
        #endif
        .onChange(of: focused) { _, typing in
            guard windowed else { return }
            withAnimation(.crossyChrome) {
                detent = typing ? .fraction(CodeSheetLayout.cameraTypingDetent) : resting
            }
        }
        .onChange(of: model.camera) { _, camera in
            detent = resting
            // The card's keyboard is part of its rise; the camera sheet's comes when asked for.
            if camera == .denied { focused = true }
        }
        .onChange(of: text) { _, raw in
            model.typed(raw)
            if text != model.code { text = model.code }
        }
        .onChange(of: model.code) { _, code in
            if text != code { text = code }
        }
        .onChange(of: model.phase) { _, phase in
            switch phase {
            case .refused(let sentence): announce(sentence)
            case .done: if let done = words.done { announce(done) }
            case .sending, .entering: break
            }
        }
        .sensoryFeedback(.impact(weight: .medium), trigger: model.locks)
        .sensoryFeedback(.error, trigger: model.refusals)
        .sensoryFeedback(.success, trigger: model.phase == .done) { _, done in done }
        .task {
            model.opened()
            if model.camera == .none { focused = true }
            await model.lookForCamera()
        }
        .onDisappear { model.closed() }
    }

    // MARK: The way to Settings

    /// Under the line that says the camera is off: a quiet capsule to this app's page in
    /// Settings.
    private func settings(_ open: @escaping @MainActor () -> Void) -> some View {
        Button(action: open) {
            Text(verbatim: words.openSettings)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(ink)
                .padding(.horizontal, 16)
                .frame(height: 34)
                .background(Capsule().fill(ink.opacity(0.07)))
                // The capsule is 34 pt; the touch is 44.
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // MARK: The window's mark

    private var mark: CodeWindowMark {
        switch model.phase {
        case .entering, .refused: .open
        case .sending: .held
        case .done: .done
        }
    }

    // MARK: The squares

    private var squares: some View {
        CodeSquares(
            code: model.code,
            rule: model.rule,
            ground: ground,
            cursor: cursor,
            cursorAt: cursorAt,
            quiet: model.stale,
            busy: model.phase == .sending
        )
        .overlay { field }
        .modifier(Refusal(count: reduceMotion ? 0 : model.refusals))
        .animation(reduceMotion ? nil : .linear(duration: 0.36), value: model.refusals)
    }

    /// The square the next key lands in, while the squares have the keyboard. After a refusal
    /// that is the first: the next key starts over.
    private var cursorAt: Int? {
        guard focused else { return nil }
        switch model.phase {
        case .sending, .done: return nil
        case .entering, .refused:
            if model.stale { return 0 }
            return model.complete ? nil : model.code.count
        }
    }

    /// The real text field, over the squares with its own text and caret unseen: the system
    /// keyboard, paste and VoiceOver meet a field, and the squares draw what it holds.
    private var field: some View {
        TextField("", text: $text)
            .focused($focused)
            .foregroundStyle(.clear)
            .tint(.clear)
            .autocorrectionDisabled()
            #if os(iOS)
                .textInputAutocapitalization(.characters)
                .keyboardType(.asciiCapable)
            #endif
            .onSubmit {
                model.submitted()
                // Return lowers the keyboard; a short or refused code wants it back.
                if model.phase != .done { focused = true }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
            .accessibilityLabel(Text(verbatim: words.fieldLabel))
    }

    // MARK: The line

    /// One line under the squares. It keeps its height when it has nothing to say, so nothing
    /// above it moves (the card keeps two lines' worth, so a sentence that wraps never resizes
    /// it), and is hidden from VoiceOver then (each word is also announced as it lands).
    private var line: some View {
        let said = lineText
        return Text(verbatim: said.text ?? " ")
            .font(.system(size: 15))
            .foregroundStyle(said.loud ? ink : quiet)
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, minHeight: windowed ? 20 : 40, alignment: .top)
            .accessibilityHidden(said.text == nil)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: said.text)
    }

    /// At rest the line points at the other way in: under a live camera, that the code can be
    /// typed; with the camera refused, that it is off.
    private var lineText: (text: String?, loud: Bool) {
        switch model.phase {
        case .refused(let sentence): return (sentence, true)
        case .sending: return (words.sending, false)
        case .done: return (words.done, true)
        case .entering:
            switch model.camera {
            case .live: return (focused ? nil : words.typeInstead, false)
            case .denied: return (words.cameraOff, false)
            case .probing, .none: return (nil, false)
            }
        }
    }

    private func announce(_ sentence: String) {
        #if os(iOS)
            AccessibilityNotification.Announcement(sentence).post()
        #endif
    }
}

// MARK: - The window's zoom and focus

/// The live scanner, fed the model's zoom and focus. Its own view, so a pinch redraws the picture
/// and not the sheet around it.
@available(iOS 17.0, macOS 14.0, *)
private struct CodeScannerPicture: View {
    let model: CodeSheetModel
    let scanner: CodeCamera
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        scanner.view(
            CodeCameraFeed(
                intake: { payload in model.scanned(payload) },
                zoom: model.zoom.factor,
                // Reduced motion: the lens jumps, no ramp.
                ramp: model.zoom.ramps && !reduceMotion,
                focus: model.focus,
                reach: { most in model.zoomReached(most) }))
    }
}

/// Over the live picture: a pinch zooms, a double-tap toggles 1x and 2x, a tap focuses and meters
/// there at once (never waiting to see whether a second tap follows: the first tap of a
/// double-tap focusing is harmless). VoiceOver meets one adjustable element, Zoom, whose value is
/// the factor.
@available(iOS 17.0, macOS 14.0, *)
private struct CodeZoomSurface: View {
    let model: CodeSheetModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// Bone on the night ground: the window is dark whatever the sheet's own ground.
    private var bone: Color { Color(rgb: GridGround.observatory.tokens.ink) }
    private var fade: Animation? { reduceMotion ? nil : .easeOut(duration: 0.2) }

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                Color.clear.contentShape(Rectangle())
                if let mark = model.focusMark {
                    CodeFocusMark(line: bone)
                        .frame(width: CodeZoomLayout.mark, height: CodeZoomLayout.mark)
                        .position(mark)
                        .id(model.focus?.serial)
                        .transition(
                            reduceMotion
                                ? .identity : .opacity.combined(with: .scale(scale: 1.25)))
                }
                if model.readoutShown {
                    readout
                        .frame(maxHeight: .infinity, alignment: .bottom)
                        .padding(.bottom, CodeZoomLayout.readoutInset)
                        .transition(reduceMotion ? .identity : .opacity)
                }
            }
            .animation(fade, value: model.focus)
            .animation(fade, value: model.readoutShown)
            .gesture(
                MagnifyGesture()
                    .onChanged { value in model.pinched(Double(value.magnification)) }
                    .onEnded { _ in model.pinchEnded() }
            )
            .simultaneousGesture(
                SpatialTapGesture().onEnded { tap in
                    model.tapped(at: tap.location, in: proxy.size)
                }
            )
            .simultaneousGesture(TapGesture(count: 2).onEnded { model.doubleTapped() })
        }
        .clipShape(RoundedRectangle(cornerRadius: CodeWindowLayout.cornerRadius, style: .continuous))
        .accessibilityElement()
        .accessibilityLabel(Text(verbatim: Copy.join.zoom.label))
        .accessibilityValue(Text(verbatim: Copy.join.zoom.factor(factor: model.zoom.readout)))
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: model.zoomIn()
            case .decrement: model.zoomOut()
            @unknown default: break
            }
        }
    }

    /// The factor, small, low in the window, while two fingers pinch.
    private var readout: some View {
        Text(verbatim: Copy.join.zoom.factor(factor: model.zoom.readout))
            .font(.system(size: 13, weight: .semibold).monospacedDigit())
            .foregroundStyle(bone)
            .padding(.horizontal, 10)
            .frame(height: 26)
            .background(Capsule().fill(.black.opacity(0.45)))
    }
}

enum CodeZoomLayout {
    /// The tap's mark: a small square of the board, smaller than the window's own mark.
    static let mark: CGFloat = 54
    static let readoutInset: CGFloat = 14
}

/// Where a tap landed: one square of the board in a hairline of bone, gone within a second.
private struct CodeFocusMark: View {
    let line: Color

    var body: some View {
        RoundedRectangle(
            cornerRadius: CodeZoomLayout.mark * CodeWindowLayout.markCornerRatio,
            style: .continuous
        )
        .strokeBorder(line, lineWidth: 1.5)
        .shadow(color: .black.opacity(0.35), radius: 2, y: 1)
    }
}

/// The squares' one short shake at a refusal: three passes of a few points, settling where it
/// began. Driven by the refusal count, so each refusal plays it once.
private struct Refusal: GeometryEffect {
    var count: Int
    private var progress: CGFloat

    init(count: Int) {
        self.count = count
        self.progress = CGFloat(count)
    }

    var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    func effectValue(size: CGSize) -> ProjectionTransform {
        let within = progress - progress.rounded(.down)
        let x = sin(within * .pi * 4) * 7 * (1 - within)
        return ProjectionTransform(CGAffineTransform(translationX: x, y: 0))
    }
}
