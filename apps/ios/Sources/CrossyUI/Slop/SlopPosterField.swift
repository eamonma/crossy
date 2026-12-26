// The prompt, typed on the poster. It is the system's own text view, so the caret, a selection, the loupe,
// paste, undo, corrections, dictation and typing in Japanese are the system's. Its letters are laid out and not
// drawn: the stage behind casts each one in metal where the text view has put it. A letter that cannot be metal,
// or is not cast yet, is drawn by the text view in gilt ink, so a key never waits for the metal.

#if os(iOS)
    import CrossySlop
    import SwiftUI
    import UIKit

    /// Letters in the field's own ink have the dark line round them that the metal has.
    private final class SlopPosterLayout: NSLayoutManager {
        override func showCGGlyphs(
            _ glyphs: UnsafePointer<CGGlyph>, positions: UnsafePointer<CGPoint>, count: Int, font: UIFont,
            textMatrix: CGAffineTransform, attributes: [NSAttributedString.Key: Any] = [:], in context: CGContext
        ) {
            let ink = attributes[.foregroundColor] as? UIColor
            if ink == .clear { return }
            if !font.fontName.contains("Emoji") {
                context.saveGState()
                context.setTextDrawingMode(.stroke)
                context.setLineJoin(.round)
                context.setLineWidth(font.pointSize * 0.13)
                context.setStrokeColor(UIColor(Color.slopOx).cgColor)
                context.translateBy(x: 0, y: font.pointSize * 0.03)
                super.showCGGlyphs(
                    glyphs, positions: positions, count: count, font: font, textMatrix: textMatrix, attributes: attributes,
                    in: context)
                context.restoreGState()
            }
            super.showCGGlyphs(
                glyphs, positions: positions, count: count, font: font, textMatrix: textMatrix, attributes: attributes,
                in: context)
        }
    }

    /// Which glyphs, and how tall a row. The layout manager asks on the main thread and does not say so.
    private final class SlopPosterRows: NSObject, NSLayoutManagerDelegate {
        /// A row, and the capitals in the middle of it, in points.
        nonisolated(unsafe) var tall: CGFloat = 100
        nonisolated(unsafe) var capital: CGFloat = 70
        /// No row ends before this character.
        nonisolated(unsafe) var tied: Int?

        func layoutManager(_ layoutManager: NSLayoutManager, shouldBreakLineByWordBeforeCharacterAt index: Int) -> Bool {
            index != tied
        }

        /// The typed letters are shown as capitals and stay as they were typed.
        func layoutManager(
            _ layoutManager: NSLayoutManager, shouldGenerateGlyphs glyphs: UnsafePointer<CGGlyph>,
            properties: UnsafePointer<NSLayoutManager.GlyphProperty>, characterIndexes: UnsafePointer<Int>,
            font: UIFont, forGlyphRange range: NSRange
        ) -> Int {
            guard font.fontName == SlopFace.bowlby.postScript || font.fontName == SlopFace.anton.postScript,
                let text = layoutManager.textStorage?.string as NSString?
            else { return 0 }
            var made = Array(UnsafeBufferPointer(start: glyphs, count: range.length))
            for i in made.indices {
                guard let scalar = Unicode.Scalar(text.character(at: characterIndexes[i])),
                    let capital = SlopPoster.capital(Character(scalar)), let unit = capital.utf16.first
                else { continue }
                var (from, to) = (unit, CGGlyph(0))
                if CTFontGetGlyphsForCharacters(font as CTFont, &from, &to, 1), to != 0 { made[i] = to }
            }
            layoutManager.setGlyphs(
                made, properties: properties, characterIndexes: characterIndexes, font: font, forGlyphRange: range)
            return range.length
        }

        /// Capitals stand in the middle of their row, so the caret and a selection do too.
        func layoutManager(
            _ layoutManager: NSLayoutManager, shouldSetLineFragmentRect rect: UnsafeMutablePointer<CGRect>,
            lineFragmentUsedRect used: UnsafeMutablePointer<CGRect>, baselineOffset: UnsafeMutablePointer<CGFloat>,
            in container: NSTextContainer, forGlyphRange range: NSRange
        ) -> Bool {
            rect.pointee.size.height = tall
            used.pointee.size.height = tall
            baselineOffset.pointee = (tall + capital) / 2
            return true
        }
    }

    final class SlopPosterTextView: UITextView, UITextViewDelegate {
        weak var stage: SlopStage?
        var onText: (String) -> Void = { _ in }
        var onReturn: () -> Void = {}
        var onFocus: (Bool) -> Void = { _ in }
        /// Room kept clear at its foot, for what stands there over the poster.
        var foot: CGFloat = 0 { didSet { if foot != oldValue { arrange() } } }
        /// Something to type, while nothing is typed. It is on the poster and never in the field.
        var example: String? { didSet { if example != oldValue { arrange() } } }
        /// Where the field is on the screen. It can move there without another size.
        var place = CGRect.zero { didSet { if place != oldValue { arrange() } } }
        /// Nobody is typing, and the rows can be made even.
        var isAtRest = false { didSet { if isAtRest != oldValue { arrange() } } }
        private(set) var setting = SlopPoster.Setting(face: .wide, em: 90)
        private let manager = SlopPosterLayout()
        private let rows = SlopPosterRows()
        private var isArranging = false
        private var arranged = CGSize.zero
        private var isWaitingForMetal = false
        /// Where the caret stands before an example.
        private var before: CGRect?

        init() {
            _ = SlopFace.ready
            let storage = NSTextStorage()
            storage.addLayoutManager(manager)
            let container = NSTextContainer(size: CGSize(width: 300, height: CGFloat.greatestFiniteMagnitude))
            container.widthTracksTextView = true
            container.lineFragmentPadding = 0
            manager.addTextContainer(container)
            super.init(frame: .zero, textContainer: container)
            manager.delegate = rows
            delegate = self
            backgroundColor = .clear
            clipsToBounds = true
            bounces = false
            showsVerticalScrollIndicator = false
            contentInsetAdjustmentBehavior = .never
            autocapitalizationType = .none
            enablesReturnKeyAutomatically = true
            tintColor = UIColor(Color.slopGold0)
            allowsEditingTextAttributes = false
            accessibilityIdentifier = "slop-words"
        }
        @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

        // MARK: How it is set

        private static let faces: [SlopPoster.Face: UIFont] = [
            .wide: UIFont(name: SlopFace.bowlby.postScript, size: 100) ?? .systemFont(ofSize: 100, weight: .black),
            .narrow: UIFont(name: SlopFace.anton.postScript, size: 100) ?? .systemFont(ofSize: 100, weight: .black),
        ]
        private static var advances: [SlopPoster.Face: [Character: CGFloat]] = [:]
        /// A character's width in ems, as it is drawn here.
        private static func advance(_ face: SlopPoster.Face, _ character: Character) -> CGFloat {
            if let known = advances[face]?[character] { return known }
            let capital = SlopPoster.capital(character)
            let font = capital == nil ? plain(100) : faces[face]!
            let wide = (String(capital ?? character) as NSString).size(withAttributes: [.font: font]).width / 100
            advances[face, default: [:]][character] = wide
            return wide
        }
        private static func plain(_ em: CGFloat) -> UIFont { .systemFont(ofSize: em * 0.82, weight: .black) }
        private static func font(_ setting: SlopPoster.Setting) -> UIFont { faces[setting.face]!.withSize(setting.em) }
        private static func kind(_ face: SlopPoster.Face) -> SlopMetalKind { face == .wide ? .gold : .narrow }

        /// How tall a capital is, in ems.
        private var cap: CGFloat { Self.faces[setting.face]!.capHeight / 100 }
        private var line: CGFloat { SlopPoster.line(setting.face) * setting.em }
        private var scale: CGFloat { UIFontMetrics(forTextStyle: .title2).scaledValue(for: 100, compatibleWith: traitCollection) / 100 }

        private func attributes(_ font: UIFont, _ ink: UIColor) -> [NSAttributedString.Key: Any] {
            let paragraph = NSMutableParagraphStyle()
            paragraph.alignment = .center
            paragraph.minimumLineHeight = line
            paragraph.maximumLineHeight = line
            paragraph.lineBreakMode = .byWordWrapping
            return [.font: font, .foregroundColor: ink, .paragraphStyle: paragraph]
        }

        /// Sets the prompt for the room it has, and puts the metal where the letters are.
        func arrange() {
            guard !isArranging, bounds.width > 60, bounds.height > 40 else { return }
            isArranging = true
            defer { isArranging = false }
            let text = self.text ?? ""
            let room = SlopPoster.Room(CGSize(width: bounds.width, height: bounds.height - foot), scale: scale)
            let was = arranged == bounds.size ? setting : nil
            arranged = bounds.size
            setting = SlopPoster.setting(text, in: room, was: text.isEmpty ? nil : was, advance: Self.advance)
            (rows.tall, rows.capital) = (line, cap * setting.em)
            rows.tied = SlopPoster.tied(text).map { NSRange(text.startIndex..<$0, in: text).length }
            let side = isAtRest ? (bounds.width - SlopPoster.balanced(text, setting, in: room, advance: Self.advance)) / 2 : 0
            if textContainerInset.left != side { textContainerInset.left = side; textContainerInset.right = side }
            let metal = dress(text)
            let tall = max(line, text.isEmpty ? line : manager.usedRect(for: textContainer).height)
            let free = bounds.height - foot - tall
            let top = text.isEmpty ? free - 2 : max(6, free / 2)
            let insets = UIEdgeInsets(top: top, left: side, bottom: 6, right: side)
            // What scrolls stops above what stands at the foot.
            if contentInset.bottom != foot { contentInset.bottom = foot }
            if textContainerInset != insets { textContainerInset = insets }
            if !setting.scrolls, contentOffset != .zero { contentOffset = .zero }
            strike(metal)
            show(text.isEmpty ? example : nil)
        }

        /// Puts the example on the poster, once all of it is metal, or takes it off.
        private func show(_ words: String?) {
            let was = before
            defer {
                if before != was {
                    for case let selection as UITextSelectionDisplayInteraction in interactions { selection.setNeedsSelectionUpdate() }
                }
            }
            before = nil
            guard let stage, window != nil else { return }
            guard let words else { return stage.print("example", .gold, [], alpha: 0) }
            let example = SlopExample(words, in: bounds.size, advance: Self.advance) { Self.faces[$0]!.capHeight / 100 }
            let kind = Self.kind(example.setting.face)
            let sheet = SlopPress.shared.isReady ? SlopPress.shared.cast(kind) : nil
            let missing = Set(example.letters.map(\.letter).filter { sheet?.ready($0) == nil })
            guard missing.isEmpty else {
                stage.print("example", kind, [], alpha: 0)
                return cast(missing, kind)
            }
            before = example.caret
            stage.print(
                "example", kind,
                example.letters.map { SlopStruck(letter: $0.letter, pen: onPage($0.pen), em: example.setting.em) }, alpha: 0.5)
        }

        /// Gives every character its ink, and answers which of them are metal.
        private func dress(_ text: String) -> [(at: Int, letter: Character)] {
            let face = Self.font(setting)
            let base = attributes(face, .clear)
            typingAttributes = base
            guard !text.isEmpty else { return [] }
            let sheet = SlopPress.shared.isReady ? SlopPress.shared.cast(Self.kind(setting.face)) : nil
            let end = SlopPoster.end(of: text)
            let flat = attributes(face, UIColor(Color.slopGold1))
            let plain = attributes(Self.plain(setting.em), UIColor(Color.slopGold1))
            let over = attributes(face, UIColor(Color.slopGold0).withAlphaComponent(0.55))
            var metal: [(Int, Character)] = []
            var missing: Set<Character> = []
            textStorage.beginEditing()
            textStorage.setAttributes(base, range: NSRange(location: 0, length: textStorage.length))
            for i in text.indices {
                let range = NSRange(i..<text.index(after: i), in: text)
                let capital = SlopPoster.capital(text[i])
                if i >= end {
                    textStorage.setAttributes(capital == nil ? plain : over, range: range)
                } else if let capital {
                    if capital == " " { continue }
                    if sheet?.ready(capital) != nil {
                        metal.append((range.location, capital))
                    } else {
                        missing.insert(capital)
                        textStorage.setAttributes(flat, range: range)
                    }
                } else {
                    textStorage.setAttributes(plain, range: range)
                }
            }
            textStorage.endEditing()
            manager.ensureLayout(for: textContainer)
            if !missing.isEmpty { cast(missing, Self.kind(setting.face)) }
            return metal
        }

        /// Has these cast away from the main thread, and sets the prompt again once they are. A letter the sheet
        /// has no more room for stays in ink.
        private func cast(_ letters: Set<Character>, _ kind: SlopMetalKind) {
            guard !isWaitingForMetal else { return }
            isWaitingForMetal = true
            Task { [weak self] in
                guard await SlopPress.shared.isWarm(), let sheet = SlopPress.shared.cast(kind) else { return }
                let isAny = await Task.detached(priority: .userInitiated) {
                    letters.reduce(false) { sheet.glyph($1) != nil || $0 }
                }.value
                self?.isWaitingForMetal = false
                if isAny { self?.arrange() }
            }
        }

        private func onPage(_ point: CGPoint) -> CGPoint { convert(point, to: stage?.page) }
        private func strike(_ metal: [(at: Int, letter: Character)]) {
            guard let stage, window != nil else { return }
            let shift = CGPoint(x: textContainerInset.left, y: textContainerInset.top)
            let letters = metal.map { one in
                let glyph = manager.glyphIndexForCharacter(at: one.at)
                let row = manager.lineFragmentRect(forGlyphAt: glyph, effectiveRange: nil).origin
                let at = manager.location(forGlyphAt: glyph)
                return SlopStruck(
                    letter: one.letter,
                    pen: onPage(CGPoint(x: row.x + at.x + shift.x, y: row.y + at.y + shift.y)), em: setting.em)
            }
            let frame = convert(bounds, to: stage.page)
            stage.strike(
                "prompt", Self.kind(setting.face), letters, clip: setting.scrolls ? frame.minY...(frame.maxY - foot) : nil)
        }

        // MARK: Laying out

        override func caretRect(for position: UITextPosition) -> CGRect {
            if let before, !hasText { return before }
            let row = super.caretRect(for: position)
            let (wide, tall) = (max(3, setting.em * 0.055), cap * setting.em * 1.2)
            return CGRect(x: row.midX - wide / 2, y: row.midY - tall / 2, width: wide, height: tall)
        }

        /// SwiftUI gives it another size and does not always have it laid out again.
        override var frame: CGRect { didSet { if frame.size != oldValue.size { setNeedsLayout() } } }
        override func layoutSubviews() {
            super.layoutSubviews()
            if arranged != bounds.size { arrange() } else if setting.scrolls { follow() }
        }
        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard window != nil else { return }
            arrange()
            useCaret()
            losses = 0
            settle()
        }

        /// The system's caret is a hair's breadth at any size. On the poster it leans and is as gold as the letters.
        /// The system still says where it is and when it blinks.
        private func useCaret() {
            for case let selection as UITextSelectionDisplayInteraction in interactions where !(selection.cursorView is SlopCaret) {
                selection.cursorView = SlopCaret()
            }
        }
        /// Where it is on the screen has changed and its size has not.
        func follow() {
            let sheet = SlopPress.shared.cast(Self.kind(setting.face))
            let text = self.text ?? ""
            let end = SlopPoster.end(of: text)
            strike(
                text.indices.compactMap { i in
                    guard i < end, let capital = SlopPoster.capital(text[i]), capital != " ", sheet?.ready(capital) != nil
                    else { return nil }
                    return (NSRange(i..<text.index(after: i), in: text).location, capital)
                })
            stage?.type.settle("prompt")
        }
        /// Out of the box, as it is typed in: a press anywhere on the poster is a press on the prompt.
        override func traitCollectionDidChange(_ previous: UITraitCollection?) {
            super.traitCollectionDidChange(previous)
            if previous?.preferredContentSizeCategory != traitCollection.preferredContentSizeCategory { arrange() }
        }

        // MARK: Typing

        func textView(_ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText typed: String) -> Bool {
            if typed == "\n" {
                onReturn()
                return false
            }
            // A line break that came with pasted words is a space.
            guard typed.contains(where: \.isNewline) else { return true }
            let line = typed.split(whereSeparator: \.isNewline).joined(separator: " ")
            if let from = position(from: beginningOfDocument, offset: range.location),
                let to = position(from: from, offset: range.length), let place = textRange(from: from, to: to)
            {
                replace(place, withText: line)
            }
            return false
        }
        func textViewDidChange(_ textView: UITextView) {
            arrange()
            onText(text)
        }
        func textViewDidBeginEditing(_ textView: UITextView) { onFocus(true) }
        func textViewDidEndEditing(_ textView: UITextView) {
            // The end of the push that brought the page takes the keyboard away, however long the push took.
            // A sheet over the page takes it too, and gives it back.
            let isCovered = window?.rootViewController?.presentedViewController != nil
            if wantsKeys, losses < 2, !isCovered, window != nil {
                losses += 1
                settle()
            } else {
                onFocus(false)
            }
        }

        /// The keyboard should be up.
        var wantsKeys = false { didSet { if wantsKeys != oldValue { settle() } } }
        /// How often the keyboard has gone since the page came on with nobody asking for that.
        private var losses = 0
        /// A page that is still coming on can refuse the keyboard, and is asked again.
        private func settle(tries: Int = 10) {
            guard window != nil, wantsKeys != isFirstResponder else { return }
            guard wantsKeys else {
                resignFirstResponder()
                return
            }
            guard !becomeFirstResponder(), tries > 0 else { return }
            Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(150))
                self?.settle(tries: tries - 1)
            }
        }

        /// Words from somewhere else: a suggestion.
        func take(_ words: String) {
            guard words != text, markedTextRange == nil else { return }
            if !text.isEmpty, words.hasPrefix(text) {
                selectedRange = NSRange(location: (text as NSString).length, length: 0)
                // As if typed, so it can be undone.
                insertText(String(words.dropFirst(text.count)))
            } else {
                text = words
                selectedRange = NSRange(location: (words as NSString).length, length: 0)
                arranged = .zero
                arrange()
            }
        }
    }

    private final class SlopCaret: UIView, UITextCursorView {
        private let bar = CAShapeLayer()
        var isBlinking = false { didSet { if isBlinking != oldValue { blink() } } }

        init() {
            super.init(frame: .zero)
            isUserInteractionEnabled = false
            bar.fillColor = UIColor(Color.slopGold0).cgColor
            bar.strokeColor = UIColor(Color.slopOx).cgColor
            layer.addSublayer(bar)
        }
        @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

        override func layoutSubviews() {
            super.layoutSubviews()
            let (tall, wide) = (bounds.height, max(3, bounds.height * 0.06))
            let lean = tall * 0.123 / 2
            let path = CGMutablePath()
            path.move(to: CGPoint(x: bounds.midX + lean - wide / 2, y: 0))
            path.addLine(to: CGPoint(x: bounds.midX + lean + wide / 2, y: 0))
            path.addLine(to: CGPoint(x: bounds.midX - lean + wide / 2, y: tall))
            path.addLine(to: CGPoint(x: bounds.midX - lean - wide / 2, y: tall))
            path.closeSubpath()
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            bar.path = path
            bar.lineWidth = max(1, wide * 0.4)
            CATransaction.commit()
        }
        func resetBlinkAnimation() { blink() }
        private func blink() {
            bar.removeAnimation(forKey: "blink")
            guard isBlinking else { return }
            let turn = CAKeyframeAnimation(keyPath: "opacity")
            (turn.values, turn.keyTimes) = ([1, 1, 0, 0, 1], [0, 0.5, 0.62, 0.88, 1])
            (turn.duration, turn.repeatCount) = (1.06, .infinity)
            bar.add(turn, forKey: "blink")
        }
    }

    struct SlopPosterField: UIViewRepresentable {
        @Binding var words: String
        @Binding var isTyping: Bool
        let stage: SlopStage
        var foot: CGFloat = 0
        var isReadOnly = false
        var isAtRest = false
        /// Something to type, shown while nothing is.
        var example: String?
        /// Where this is on the screen.
        var place = CGRect.zero
        let onReturn: () -> Void
        let label: String

        func makeUIView(context: Context) -> SlopPosterTextView {
            let view = SlopPosterTextView()
            view.stage = stage
            view.returnKeyType = .next
            // What is said to press it by voice is the question alone.
            view.accessibilityUserInputLabels = [label]
            return view
        }
        func updateUIView(_ view: SlopPosterTextView, context: Context) {
            view.onText = { words = $0 }
            view.onReturn = onReturn
            view.onFocus = { now in if isTyping != now { isTyping = now } }
            view.foot = foot
            view.isAtRest = isAtRest
            view.isEditable = !isReadOnly
            view.take(words)
            view.example = example
            view.place = place
            view.accessibilityLabel = SlopExamples.label(label, example: example, words: words)
            // After this update, or SwiftUI is told of a change while it makes one.
            Task { @MainActor in view.wantsKeys = isTyping }
        }
        func sizeThatFits(_ proposal: ProposedViewSize, uiView: SlopPosterTextView, context: Context) -> CGSize? {
            proposal.replacingUnspecifiedDimensions()
        }
    }
#endif
