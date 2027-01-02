// The board (apps/ios/DESIGN.md §2): paper, solid and high-contrast on both grounds;
// Liquid Glass never touches it (root DESIGN.md D06). One SwiftUI Canvas draw pass
// over the visible cell window, no per-cell views: a 25x25 board is 625 cells and
// must pan at 120 Hz. The view is a pure function of the store's render surface
// (INV-10): it snapshots a GridFrame in body, where @Observable tracking registers,
// and draws exactly that. Intents flow out through one closure (ARCHITECTURE.md §3:
// intents in, render models out); local selection is owned by the input layer (I2b)
// and arrives as data.

import CrossyCopy
import CrossyDesign
import CrossyStore
import SwiftUI

@MainActor
public struct CrossyGridView: View {
    /// A coordinate space pinned to the board's own frame, stable under the
    /// zoom: the Canvas transforms internally through its GraphicsContext, so
    /// this frame never scales, and a pinch measured here cannot feed its own
    /// output back and spasm (the SP-i1 melt law's spirit for scrubbed
    /// geometry). All pinch centroids are read in this one space.
    private static let boardSpace = "crossy.grid.board"

    private let store: GameStore
    private let puzzle: GridPuzzle
    private let ground: GridGround
    private let selection: GridSelection?
    /// The cells the current clue cross-references, faintly tinted relative to the
    /// selection (ClueBook.referencedCells). Empty by default: a caller without clue
    /// text passes nothing and the board tints no cross-reference.
    private let crossReference: Set<Int>
    private let mosaicStartedAt: TimeInterval?
    /// The completion mosaic's writers when they are first-correct truth from GET
    /// /analysis (owner ruling 2026-07-13): cell to the userId who solved it first,
    /// the same attribution the web mosaic paints. Nil falls the bloom
    /// back to the event log's last writer (sequencedWriters): the fallback when the
    /// fetch is absent, and every non-completion caller.
    private let mosaicOwners: [Int: String]?
    /// Paint no bloom at all: fired late, the bisque board covers this one from the last letter
    /// until the kiln has let go (EndgameFiring.plainBloom), so no colour shows under it.
    private let mosaicPlain: Bool
    /// True once the mosaic's envelope has landed (RoomFinish.isSettled):
    /// the record is a constant now (the blurred field standing, letters back in
    /// ink), so the draw pass skips the clock and the timeline pauses. The
    /// settled field is the completed board's record — it never reverts to plain
    /// ink (the flash-then-disappear fix; web parity: the reveal arc ends
    /// standing).
    private let mosaicSettled: Bool
    /// The reference-date instant a live check's marks begin washing in (Wave 15.5, U6): while
    /// non-nil and unfinished the check coats reveal in ascending cell order rather than popping.
    /// The caller sets it only for a live puzzleChecked (never on snapshot healing) and only when
    /// motion is allowed; nil draws every coat at full opacity (the Reduce Motion / instant path).
    private let checkWashStartedAt: TimeInterval?
    /// The reaction sticker book (PROTOCOL.md §9), rendered by the view overlay
    /// above the draw pass (ReactionStickerLayer; the entry-shake fix keeps
    /// stickers out of the per-frame Canvas). Nil for callers without reactions
    /// (previews, older rigs): the overlay never mounts then.
    private let reactions: ReactionModel?
    /// The finish wake (Crosstopher on the board, once per game at a live finish), drawn in
    /// the overlay over the block's cell through the camera. Nil for callers without one.
    private let finishWake: FinishWakeModel?
    /// The ReactionLab's Reduce Motion preview (the system environment value is the
    /// system's to set; a rig cannot). True renders the sticker layer upright and
    /// fade-only exactly as the real setting would; the room always passes false.
    private let simulatesReduceMotion: Bool
    /// The standing chrome's cover over the full-bleed board (the clamp's
    /// scroll-inset window): constant under clue growth by construction, so the
    /// board never moves with clue length.
    private let occlusion: GridOcclusion
    /// The live cover the selected cell must escape (the wrapped bar plus
    /// feather): feeds only the follow pan.
    private let keepClear: GridOcclusion
    /// How readily a drag the camera could not spend reads as a swipe (the person's
    /// per-device preference, resolved to thresholds). Standard is the pre-preference
    /// behavior; the composition root threads the live value from Settings.
    private let swipeTuning: SwipeTuning
    /// How the board marks you and your friends: tint by default, outlined when the
    /// person asks for it or iOS Increase Contrast is on (the screen resolves it,
    /// BoardMarkStyle.effective; the draw pass only reads it).
    private let markStyle: BoardMarkStyle
    /// Pencil mode (D33): the current cell wears a graphite underline while it is on.
    private let pencilOn: Bool
    /// Someone called the room (design/solve/FLARE.md F8): the called word's wash and each
    /// caller's solid square, with their fade. Nil with no flare showing.
    private let flare: FlareBoard?
    /// The board stepping back (F9): the duck's state, read per frame for its level. The
    /// viewer's own word and square always stay forward.
    private let duck: BoardDuck
    /// Whether the board makes room when your clue names another (design/solve/SALIENCE.md Y4):
    /// friends' marks and the stickers step back by half and the named entry comes forward.
    private let makesRoom: Bool
    /// How far the stickers step back with the duck: 0 at rest. The room animates it (the
    /// sticker layer is its own view, never redrawn per frame).
    private let stickerDim: Double
    /// An open rebus entry (design/solve/REBUS.md R6 to R9): its square previews the entry and
    /// wears a ring, and the lens stands beside it. Nil with none open.
    private let rebusLens: RebusLensInput?
    /// What holding a square does (design/solve/ASKING.md A1). Nil where nobody can be asked, so the
    /// board has no hold.
    private var hold: BoardHold?
    /// Stepping back from the board to everyone round it (Around/). Nil where there is no room to.
    private var around: AroundBoard?
    private var isBare = false
    /// The board stands up between the bar's buttons, and a tap on the bar there is its own (RoomBarGap).
    private var isUpInTheBar = false
    /// The maker's pictures, and what is said of them (Pictures/). Nil for the plain grid.
    private var art: BoardArt?
    private var artWords: String?
    /// The puzzle is solved and its ending comes before the finish (Ending/).
    private var finishWaits = false
    @State private var rims = LetterRims()
    /// How far the pictures pass the grid, which the camera may go to (BoardLimits).
    private var reach = BoardReach.none
    /// The reach the camera is held to: the board's own, or while it goes from one to another both.
    @State private var heldReach = BoardReach.none
    @State private var landingReach: BoardReach?
    /// A pen on the board (Pen/). Nil where there is none.
    private var pen: PenOnBoard?
    private let onSwipe: ((SwipeIntent) -> Void)?
    private let onPlaceCursor: (Int) -> Void

    /// nil until the first layout pass sizes the initial camera.
    @State private var camera: GridCamera?
    /// The fingers' hold on the camera: what a pan or a pinch is measured from, and where the camera goes back to if it is
    /// taken away. One for both, because pinch and pan are one gesture (they solve together, not in a race).
    @State private var grip = CameraGrip()
    /// Fingers are panning or pinching. It resets on a system cancel too, where a gesture's end never runs.
    @GestureState private var isGripping = false
    /// How much a pinch changes before it is one, where a hand rests to write: 24 points between two fingers 200 apart.
    private static let pinchWaits: CGFloat = 0.12
    /// Two fingers are down. It resets on a system cancel too, where a gesture's end never runs.
    @GestureState private var isPinching = false
    @State private var flashes = FlashBook()
    /// The board making room (SALIENCE.md): its clock and the entries last linked. Held by
    /// reference, so keeping the entries never renders the board; the tick does, when the clock
    /// is told something new and at each of its edges.
    @State private var salience = SalienceBox()
    @State private var salienceTick = 0
    /// The camera-follow animator (I2c): Canvas draws through context transforms,
    /// which SwiftUI cannot animate, so the follow pan interpolates by hand.
    @State private var followTask: Task<Void, Never>?
    /// One finger has gone further than a held one may. It resets on a system cancel too.
    @GestureState private var isMoving = false
    /// A held square's menu is up: the finger that held it is the menu's now, and moves nothing here.
    @State private var menuIsUp = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// The room's avatar cache (SolveScreen injects it): teammates' photos for the
    /// presence pucks. Nil in previews, where every puck is the initial.
    @Environment(\.avatarImageCache) private var avatarCache
    @Environment(\.layoutDirection) private var layoutDirection
    private var rightToLeft: Bool { layoutDirection == .rightToLeft }

    /// `initialCamera` seeds the first camera (nil opens at the clamp, centered):
    /// the hook for restoring a solver's zoom across scene changes. Every camera is
    /// re-clamped in body, so no seed can start the board offscreen or blurred.
    /// `onSwipe` receives drags the camera could not spend (the board fits, pan is
    /// inert), classified per root DESIGN.md §5; a drag that panned stays a pan.
    /// `mosaicStartedAt` is the completion celebration's trigger instant
    /// (RoomFinish.colouredSince); while non-nil the board plays the mosaic (DESIGN.md §8).
    /// `occlusion`/`keepClear` are the floating chrome's cover (GridOcclusion:
    /// standing insets clamp, the live bar only rescues the selected cell).
    public init(
        store: GameStore,
        puzzle: GridPuzzle,
        ground: GridGround,
        selection: GridSelection?,
        crossReference: Set<Int> = [],
        initialCamera: GridCamera? = nil,
        reactions: ReactionModel? = nil,
        finishWake: FinishWakeModel? = nil,
        simulatesReduceMotion: Bool = false,
        mosaicStartedAt: TimeInterval? = nil,
        mosaicOwners: [Int: String]? = nil,
        mosaicPlain: Bool = false,
        mosaicSettled: Bool = false,
        checkWashStartedAt: TimeInterval? = nil,
        occlusion: GridOcclusion = .none,
        keepClear: GridOcclusion? = nil,
        swipeTuning: SwipeTuning = .standard,
        markStyle: BoardMarkStyle = .tint,
        pencilOn: Bool = false,
        flare: FlareBoard? = nil,
        duck: BoardDuck = BoardDuck(),
        stickerDim: Double = 0,
        makesRoom: Bool = true,
        rebusLens: RebusLensInput? = nil,
        onSwipe: ((SwipeIntent) -> Void)? = nil,
        onPlaceCursor: @escaping (Int) -> Void
    ) {
        self.rebusLens = rebusLens
        self.flare = flare
        self.duck = duck
        self.stickerDim = stickerDim
        self.makesRoom = makesRoom
        self.markStyle = markStyle
        self.pencilOn = pencilOn
        self.store = store
        self.puzzle = puzzle
        self.ground = ground
        self.selection = selection
        self.crossReference = crossReference
        self.reactions = reactions
        self.finishWake = finishWake
        self.simulatesReduceMotion = simulatesReduceMotion
        self.mosaicStartedAt = mosaicStartedAt
        self.mosaicOwners = mosaicOwners
        self.mosaicPlain = mosaicPlain
        self.mosaicSettled = mosaicSettled
        self.checkWashStartedAt = checkWashStartedAt
        self.occlusion = occlusion
        self.keepClear = keepClear ?? occlusion
        self.swipeTuning = swipeTuning
        self.onSwipe = onSwipe
        self.onPlaceCursor = onPlaceCursor
        _camera = State(initialValue: initialCamera)
    }

    /// The squares and their numbers, with nothing in them (FinishedOpening).
    func bare(_ isBare: Bool) -> CrossyGridView {
        var view = self
        view.isBare = isBare
        return view
    }

    /// The same board, with everyone round it to step back to.
    func around(_ around: AroundBoard?) -> CrossyGridView {
        var view = self
        view.around = around
        return view
    }

    /// The same board, with its top between the bar's buttons or under the bar.
    func upInTheBar(_ isUp: Bool) -> CrossyGridView {
        var view = self
        view.isUpInTheBar = isUp
        return view
    }

    /// The same board, with a pen on it.
    func written(by pen: PenOnBoard?) -> CrossyGridView {
        var view = self
        view.pen = pen
        return view
    }

    /// The same board, with a menu for a held square.
    func holding(_ hold: BoardHold?) -> CrossyGridView {
        var view = self
        view.hold = hold
        return view
    }

    /// The solved board while its ending comes: it keeps what was drawn on it, and goes to where the finish has it.
    func finishWaits(_ waits: Bool) -> CrossyGridView {
        var view = self
        view.finishWaits = waits
        return view
    }

    /// The same board with its puzzle's pictures on it, what is said of them, drawn or not, and how far they pass
    /// the grid.
    func pictured(_ art: BoardArt?, words: String?, reach: BoardReach = .none) -> CrossyGridView {
        var view = self
        view.art = art
        view.artWords = words
        view.reach = reach
        // The board's first camera is the picture's already.
        view._heldReach = State(initialValue: reach)
        return view
    }

    public var body: some View {
        GeometryReader { proxy in
            let viewport = proxy.size
            let quiet = reduceMotion || simulatesReduceMotion
            let limits = limits(viewport, heldReach)
            let camera = limits.clamped(self.camera ?? limits.opening)
            // Everything on the board is drawn and pressed through this one: the camera, or on its way back
            // from it (AroundMotion). Fingers on the camera move the camera.
            let picture = around?.model.picture(camera, puzzle)
            let drawn = picture.map { camera.steppedBack($0.back, depth: $0.motion.depth, cols: puzzle.cols) } ?? camera
            let light = around?.model.light
            let stored =
                isBare
                ? GridFrame(
                    puzzle: puzzle, values: [:], selection: nil, cursors: [], participants: [],
                    selfUserId: nil, ground: ground)
                : GridFrame(
                    store: store, puzzle: puzzle,
                    selection: selection, ground: ground,
                    crossReference: crossReference, pencilOn: pencilOn)
            // An open rebus entry previews in its square (design/solve/REBUS.md R7).
            let frame: GridFrame =
                (rebusLens.map { stored.composing($0.entry, pencil: $0.pencil) } ?? stored)
                .covering(pen?.pen.covered ?? [])
            // A finished board has colours of its own, and a bare one may turn out to be finished.
            var art =
                isBare || store.status == .completed && !finishWaits
                ? nil
                : self.art?.with(rims, frame: frame, ground: ground)
                    .drawnIn(to: puzzle, depth: picture?.motion.depth ?? 1)
            let _ = art?.past = limits.pastSeen(drawn)
            // Teammates' photos, read from the cache here in body so @Observable redraws
            // the board when a load lands (the Canvas closure runs outside tracking). A url
            // still loading or failed is absent, and its puck draws the initial.
            let photoUrls = Self.presencePhotoUrls(frame.presence)
            let photos = Self.presencePhotos(photoUrls, cache: avatarCache)
            // The mosaic snapshot (DESIGN.md §8): palette from the first-correct
            // owners when GET /analysis has landed (owner ruling 2026-07-13),
            // falling back to the sequenced event log's last writer otherwise. ID-1
            // gated inside GridMosaic. Snapshotted in body like GridFrame so
            // @Observable registers the reads.
            let mosaic: MosaicWash? = (isBare ? nil : mosaicStartedAt).flatMap { startedAt -> MosaicWash? in
                let wash = MosaicWash(
                    colors: GridMosaic.colors(
                        writers: mosaicOwners
                            ?? Self.sequencedWriters(store: store, puzzle: puzzle),
                        participants: store.participants.map {
                            GridPresence.ParticipantInput(
                                userId: $0.userId, displayName: $0.displayName,
                                color: $0.color, isSpectator: $0.role == .spectator)
                        },
                        ground: ground),
                    startedAt: startedAt,
                    settled: mosaicSettled)
                return mosaicPlain ? nil : wash
            }
            // The mark wash (Wave 15.5, U6): a passing check reveals its coats in ascending
            // cell order rather than popping. Snapshotted like the mosaic so @Observable
            // registers the checkedWrong read; withheld under Reduce Motion (nil start), where
            // the coats draw at full opacity (the instant path). The standing marks are the
            // wash's cells, ascending.
            let wash: CheckWash? = checkWashStartedAt.map {
                CheckWash(cells: store.checkedWrong.sorted(), startedAt: $0)
            }
            // The flare (FLARE.md F8, F9): the timeline runs only while the board steps back
            // or the marks fade; the room re-renders at each of those edges, so between them
            // the marks stand as a constant and the timeline pauses as at rest.
            let renderedAt = Date().timeIntervalSinceReferenceDate
            let flareMoving =
                duck.isRunning(at: renderedAt) || (flare?.isFading(at: renderedAt) ?? false)
            // A clue that names another (SALIENCE.md): the same bargain. The timeline runs only
            // through the clock's two legs, and the task below wakes the board at their edges.
            let facts = SalienceFacts(
                isOn: makesRoom, isLive: store.status == .ongoing, cell: selection?.cell,
                word: frame.activeWord, linked: crossReference,
                hasFriends: !frame.presence.isEmpty, called: flare?.marks.squaresMarked ?? [])
            let _ = salienceTick
            let forward = salience.state.salience(facts, at: renderedAt, reduceMotion: quiet)
            let salienceMoving =
                forward != nil && salience.state.clock.isMoving(at: renderedAt, reduceMotion: quiet)
            /// The board's salience at an instant of the timeline, never before this render: a
            /// paused timeline keeps the date it stopped at.
            let standing: (TimeInterval) -> SalienceFrame? = { [clock = salience.state.clock] now in
                forward.map {
                    SalienceFrame(
                        salience: $0,
                        level: clock.level(at: max(now, renderedAt), reduceMotion: quiet))
                }
            }
            let ownForward: Set<Int> =
                selection.map {
                    puzzle.wordCells(through: $0.cell, isAcross: $0.isAcross).union([$0.cell])
                } ?? []
            // A held square's word, drawn as the board stands at this render.
            let lift: (ClueEntry) -> LiftedWord? = { clue in
                Self.lifted(clue.cells, camera: camera, viewport: viewport, occlusion: occlusion, cols: puzzle.cols) {
                    context, camera, size in
                    Self.draw(
                        frame: frame, camera: camera, ground: ground, light: nil, flashes: flashes,
                        mosaic: nil, wash: nil, now: renderedAt, markStyle: markStyle, photos: photos,
                        flare: flare, duck: duck, ownForward: ownForward, salience: standing(renderedAt), art: art,
                        context: &context, viewport: size)
                }
            }
            // The timeline drives redraws only while a flash decays, the mosaic
            // BLOOMS, or the mark wash reveals; a settled mosaic is a constant field, so it pauses like rest (the Canvas
            // redraws only when the snapshot inputs change). The wash's own start
            // param clears when it finishes (the caller retires it), which re-pauses.
            // Reaction stickers deliberately do NOT ride this Canvas: per-frame
            // Canvas redraws re-rasterize the emoji at every intermediate scale,
            // which read as entry shake on device (owner finding 2026-07-14). They
            // live in the view overlay below, where Core Animation transforms each
            // glyph's one rasterized layer (ReactionStickerLayer).
            TimelineView(
                .animation(
                    minimumInterval: nil,
                    paused: flashes.isEmpty && (mosaic?.settled ?? true) && wash == nil
                        && !flareMoving && !salienceMoving)
            ) { timeline in
                let now = timeline.date.timeIntervalSinceReferenceDate
                Canvas { context, size in
                    Self.draw(
                        frame: frame, camera: drawn, ground: ground, light: light,
                        flashes: flashes, mosaic: mosaic, wash: wash, now: now,
                        markStyle: markStyle, photos: photos,
                        flare: flare, duck: duck, ownForward: ownForward,
                        salience: standing(now), art: art, context: &context, viewport: size)
                }
            }
            // What the picture shows, said once: the name below goes to every part of the board that can be
            // heard, a sticker and the held square's menu among them, and this to the squares alone.
            .accessibilityElement()
            .accessibilityValue(Text(verbatim: artWords ?? ""))
            .accessibilityHidden(artWords == nil)
            // Fetch each teammate's photo once; the cache dedupes and remembers misses.
            .task(id: photoUrls) {
                for url in photoUrls { avatarCache?.load(url) }
            }
            .opacity(picture?.motion.opacity ?? 1)
            .background {
                // Everybody stands under the board, so they come out from its edges and go back there.
                if let around, let picture {
                    AroundPeople(around: around, picture: picture, width: viewport.width, ground: ground)
                }
            }
            .background(Color(rgb: ground.tokens.canvas))
            // The sticker layer, a view overlay above the whole draw pass (mosaic
            // included, so completed-grid reactions paint over the bloom exactly as
            // the web overlay paints above its SVG). Its own view, so sticker
            // mutations re-evaluate only its body, never this one; hit-inert, so
            // the grid keeps every touch.
            // Both are on squares, so they end where the drawing does: a zoomed board has squares
            // past its foot, and theirs would stand on the keys.
            .overlay {
                ZStack {
                    if let reactions {
                        stickerLayer(
                            reactions, camera: drawn, standing: standing, moving: salienceMoving
                        )
                        .opacity(picture?.motion.opacity ?? 1)
                    }
                    if let wake = finishWake?.onTheBoard, let startedAt = finishWake?.startedAt {
                        // layer: crosstopher
                        FinishWakeLayer(
                            wake: wake, startedAt: startedAt, cols: puzzle.cols, camera: drawn,
                            ground: ground)
                    }
                }
                .frame(width: viewport.width, height: viewport.height)
                .clipped()
                .allowsHitTesting(false)
            }
            // A held square's menu, the system's (design/solve/ASKING.md A1), under the board's own
            // gestures. Off where nobody can be asked, and away from the board.
            .overlay {
                holdView(camera: camera, isOn: picture == nil && canPress(camera), lift: lift)
                    .padding(.bottom, occlusion.bottom)
            }
            .contentShape(BoardTouches(below: occlusion.bottom))
            .gesture(
                SpatialTapGesture().onEnded { value in
                    // The lift of the finger that opened a menu is no tap.
                    guard !menuIsUp else { return }
                    tapped(value.location, camera: drawn, picture: picture, limits: limits)
                }
            )
            .background {
                if isUpInTheBar {
                    RoomBarGap { point in
                        guard !menuIsUp else { return }
                        tapped(point, camera: drawn, picture: picture, limits: limits)
                    }
                }
            }
            // Pinch and pan are ONE gesture, so a two-finger pinch solves scale
            // and centroid-pan together off one frozen base, never two gestures
            // racing the same camera against separate bases. The drag reports the
            // touch centroid, measured in `boardSpace` (stable under the zoom);
            // the magnify reports the scalar scale. Both closures write raw here,
            // no animation on the scrubbed camera (SP-i1): springs only settle
            // the follow pan, after the fingers lift.
            .coordinateSpace(name: Self.boardSpace)
            .simultaneousGesture(
                MagnifyGesture()
                    .simultaneously(
                        with: DragGesture(
                            minimumDistance: 1, coordinateSpace: .named(Self.boardSpace)))
                    .updating($isGripping) { _, gripping, _ in gripping = true }
                    .updating($isPinching) { value, pinching, _ in pinching = value.first != nil }
                    .updating($isMoving) { value, moving, _ in
                        moving = moving || Self.isMove(value.second?.translation)
                    }
                    .onChanged { value in
                        // The held finger is on its way to an item of the menu, and the pen's hand moves nothing.
                        guard !menuIsUp else { return }
                        guard !isPenDown else { return grip.isRefused() }
                        var magnification: CGFloat?
                        if let magnify = value.first {
                            magnification = grip.pinches(magnify.magnification, waits: pen?.writes == true ? Self.pinchWaits : 0)
                            guard magnification != nil else { return }
                        }
                        if let magnification, takesPinch(magnification, camera: camera, limits: limits) {
                            around?.model.pinch(magnification)
                            return
                        }
                        // Away from the board one finger moves nothing.
                        if picture != nil { return }
                        guard let base = grip.holds(camera) else { return }
                        stopFollowing()
                        if let magnify = value.first, let magnification {
                            // A pinch: pin the board point under the start centroid
                            // to the live centroid at the new scale, so a drifting
                            // centroid pans and the zoom anchors on the fingers
                            // (Photos/Maps). The start centroid is frozen with the
                            // base; the live centroid rides the drag. Both are read
                            // in `boardSpace`; the magnify's own start location
                            // (same origin, that space is on this view) fills the
                            // first frame before the drag clears its 1 pt slop.
                            let start = grip.centroid
                                ?? value.second?.startLocation ?? magnify.startLocation
                            grip.centroid = start
                            let centroid = value.second?.location ?? start
                            self.camera = limits.pinched(
                                base, by: magnification, from: start, to: centroid)
                        } else if let drag = value.second {
                            // One finger, no scale: a plain pan.
                            self.camera = limits.panned(base, by: drag.translation)
                        }
                    }
                    .onEnded { value in
                        let owner = grip.owner
                        let base = grip.lifts()
                        around?.model.release()
                        guard owner != .around, picture == nil else { return }
                        // A drag the camera spent is a pan; only a one-finger drag
                        // the clamp held inert (the board fits the viewport) reads
                        // as a swipe, so pan and swipe never double-fire. A pinch
                        // (scale present) is never a swipe. Along the solving
                        // direction is next/previous word, across it toggles (root
                        // DESIGN.md §5); the classifier is pure and pinned in tests.
                        // Flick assist consults the drag's predicted end translation
                        // when the actual travel falls short, so a fast, short flick
                        // still turns the page (the iOS sluggish-swipes fix); the
                        // person's sensitivity preference sets the thresholds.
                        guard value.first == nil, let onSwipe, let base,
                            let drag = value.second, base == self.camera,
                            let intent = SwipeClassifier.classify(
                                translation: drag.translation,
                                predicted: drag.predictedEndTranslation,
                                isAcross: selection?.isAcross ?? true,
                                tuning: swipeTuning)
                        else { return }
                        onSwipe(intent)
                    }
            )
            // A pinch whose first finger has lifted.
            .onChange(of: isPinching) { _, pinching in
                guard !pinching, isGripping else { return }
                grip.owner = nil
                around?.model.release()
            }
            // One that ended by itself has let go by now, and the system took any other, as it takes a palm's.
            .onChange(of: isGripping) { _, gripping in
                guard !gripping else { return }
                putBack(grip.isTakenAway())
            }
            .background {
                if let pen { PenDown(pen: pen.pen) { putBack(grip.penComesDown()) } }
            }
            // The window changes only with real layout: a turn, a window dragged to another size, the keys going
            // or coming back, a terminal reshape.
            .onChange(of: BoardWindow(viewport: viewport, occlusion: occlusion)) { was, next in
                self.camera = self.camera.map {
                    next.refitted(
                        $0, from: was, rows: puzzle.rows, cols: puzzle.cols, reach: heldReach,
                        isHeld: grip.isHeld)
                }
            }
            // Plain grid, a finish, or a picture that did not come: the camera goes to where the
            // new limits have it, and is held to neither on the way.
            .onChange(of: reach) { _, next in
                stopFollowing()
                let target = limits.landing(camera, in: self.limits(viewport, next))
                guard next != heldReach else { return }
                guard !grip.isHeld, target != camera else {
                    heldReach = next
                    if self.camera != nil { self.camera = target }
                    return
                }
                heldReach = heldReach.union(next)
                landingReach = next
                followCamera(from: camera, to: target)
            }
            .onChange(of: finishWaits) { _, waits in
                guard waits, camera != limits.opening else { return }
                stopFollowing()
                followCamera(from: camera, to: limits.opening)
            }
            // Camera follow (I2c): a jump to a new clue (a clue-browser tap, a Tab
            // past the viewport edge) pans the minimal distance that frames the
            // whole WORD, not just the landed cell (owner 2026-07-12: advancing a
            // clue should show the word you are about to solve). A word wider than
            // the zoomed window keeps the cursor on screen and reveals the word
            // from there. Only real jumps move anything: a word already framed
            // returns nil from `following`, and a live pinch or drag owns the
            // camera unchallenged.
            .onChange(of: selection) { _, next in
                guard let next, !grip.isHeld,
                    let target = limits.following(
                        camera,
                        word: puzzle.wordCells(
                            through: next.cell, isAcross: next.isAcross),
                        cursor: next.cell, keepClear: keepClear)
                else { return }
                followCamera(from: camera, to: target)
            }
            // The bar breathes (a wrapped clue grows keepClear): pan the one
            // selected cell out from under it, on the chrome spring, never
            // during a live pinch or drag (the full-bleed ruling: the board
            // stays put; only the occluded cell is rescued). The keep-clear
            // frame ticks through the bar's own spring, so each tick re-aims
            // the walk and the pan rides the growth.
            .onChange(of: keepClear) { _, _ in
                guard let selection, !grip.isHeld,
                    let target = limits.following(
                        camera, word: [selection.cell], cursor: selection.cell, keepClear: keepClear)
                else { return }
                followCamera(from: camera, to: target)
            }
            .onAppear { wireFlashSink() }
            // Told only when the clue's entries or the answer change, and rendered again only
            // when the clock is, so a cursor move renders the board once, as it always has.
            .onChange(of: SalienceTold(facts), initial: true) { _, _ in
                let was = salience.state.clock
                salience.state.tell(facts, at: Date().timeIntervalSinceReferenceDate)
                if salience.state.clock != was { salienceTick &+= 1 }
            }
            .task(id: salience.state.clock) { await runSalienceClock() }
            .onDisappear { followTask?.cancel() }
            // The edge-pop gutter (owner report 2026-07-12): the camera drag
            // claims any touch that moves one point, so a back swipe from the
            // leading edge never reached the system's interactive pop — the
            // zoom scrub the grammar was chosen for. This strip stands ABOVE
            // the drag surface with no drag gesture of its own: a tap still
            // places the cursor (the same resolution the grid's tap runs), but
            // a pan that starts here belongs to the system recognizers on the
            // ancestor hosting views, the way home. `.leading` flips with RTL,
            // matching the pop gesture's own edge.
            .overlay(alignment: .leading) {
                Color.clear
                    .overlay {
                        holdView(
                            camera: camera, isOn: picture == nil && canPress(camera), lift: lift,
                            leading: rightToLeft ? viewport.width - Self.popGutterWidth : 0)
                    }
                    .frame(width: Self.popGutterWidth)
                    .frame(maxHeight: .infinity)
                    .contentShape(Rectangle())
                    .gesture(
                        SpatialTapGesture().onEnded { value in
                            guard !menuIsUp else { return }
                            tapped(value.location, camera: drawn, picture: picture, limits: limits)
                        }
                    )
                    .padding(.bottom, occlusion.bottom)
            }
            .modifier(penSurface(camera: drawn, picture: picture, limits: limits, canPress: canPress(camera)))
            .overlay {
                if let pen {
                    // layer: letter, pencilLetter
                    PenLayer(
                        on: pen, puzzle: puzzle, camera: drawn,
                        window: CGRect(
                            x: 0, y: occlusion.top, width: viewport.width, height: occlusion.windowHeight(of: viewport)),
                        ground: ground, isNear: picture == nil && canPress(camera))
                }
            }
            // The rebus lens (design/solve/REBUS.md R6): above every touch surface of the
            // board, so a tap on it keeps the entry (R18) and never reaches the grid.
            .overlay {
                // layer: rebusLens
                RebusLensLayer(
                    input: rebusLens, puzzle: puzzle, camera: camera,
                    isAcross: selection?.isAcross ?? true, viewport: viewport,
                    occlusion: occlusion, ground: ground, ring: frame.cursorRim,
                    tint: frame.cursorTint)
            }
        }
        .accessibilityLabel(
            Text(verbatim: Copy.solve.grid.name(cols: puzzle.cols, rows: puzzle.rows)))
    }

    /// The stickers, which step back as one layer. The clue's own step back (SALIENCE.md Y6) reads
    /// the board's clock, so only the layer's opacity changes per frame and no sticker is redrawn.
    private func stickerLayer(
        _ reactions: ReactionModel, camera: GridCamera,
        standing: @escaping (TimeInterval) -> SalienceFrame?, moving: Bool
    ) -> some View {
        TimelineView(.animation(minimumInterval: nil, paused: !moving)) { timeline in
            // layer: sticker
            ReactionStickerLayer(
                reactions: reactions, puzzle: puzzle, camera: camera,
                reduceMotion: reduceMotion || simulatesReduceMotion)
            // The stickers step back with the board (FLARE.md F9), on the duck's
            // own legs: quickly down, gently back.
            .modifier(
                StickersStepBack(
                    call: stickerDim,
                    clue: standing(timeline.date.timeIntervalSinceReferenceDate)?.stickers ?? 0))
            .animation(
                .easeInOut(
                    duration: stickerDim > 0
                        ? BoardDuck.Shape.standard.down : BoardDuck.Shape.standard.back),
                value: stickerDim)
        }
    }

    /// The leading strip the camera's drag never claims, so the system's
    /// interactive pop can (the edge-pop gutter above). Sized to the system's
    /// own edge-gesture band.
    private static let popGutterWidth: CGFloat = 24

    // MARK: - Stepping back (Around/)

    /// A tap: on the board at its own size a square; away from it whoever is under the finger, and
    /// anywhere else the way back. The squares are too small there to aim at, so none is chosen.
    private func tapped(_ point: CGPoint, camera: GridCamera, picture: AroundPicture?, limits: BoardLimits) {
        guard !isPenDown else { return }
        if let around, let picture, around.model.isOpen {
            around.press(point, in: picture)
            return
        }
        // Out where all of a picture shows, the squares may be too small to choose one.
        if picture == nil, let back = limits.comingIn(from: camera, at: point) {
            followCamera(from: camera, to: back)
            return
        }
        guard let cell = camera.cell(at: point, rows: puzzle.rows, cols: puzzle.cols),
            !puzzle.blocks.contains(cell)
        else { return }
        onPlaceCursor(cell)
    }

    /// What the Pencil writes on. Stepped back from, the squares are too small for it: a line brings the board back, and a press
    /// is anybody's.
    private func penSurface(
        camera: GridCamera, picture: AroundPicture?, limits: BoardLimits, canPress: Bool
    ) -> PenWritesHere {
        let side = camera.scale * GridModule.unit
        return PenWritesHere(
            on: pen,
            measure: { (Double(($0.x - camera.offset.x) / side), Double(($0.y - camera.offset.y) / side)) },
            far: picture == nil && canPress
                ? nil
                : { point, isPress in
                    if isPress { tapped(point, camera: camera, picture: picture, limits: limits) } else { pen?.comeBack() }
                })
    }

    /// A hand that writes may rest here, and starts nothing while it does.
    private var isPenDown: Bool { pen?.pen.isDown == true }

    /// The camera, and the stepping back, as they were before fingers that did not mean it.
    private func putBack(_ camera: GridCamera?) {
        if let camera { self.camera = camera }
        around?.model.takeBack()
    }

    /// Whether this pinch is the stepping back's, asked once, as it begins to go one way.
    private func takesPinch(_ magnification: CGFloat, camera: GridCamera, limits: BoardLimits) -> Bool {
        if let owner = grip.owner { return owner == .around }
        guard magnification != 1 else { return false }
        guard let around, let back = around.model.back else {
            grip.owner = .camera
            return false
        }
        // With all of a picture in the window the board can be as small already as it is stepped back.
        let isLarger = limits.reach == .none || around.model.isShown || camera.ratio(to: back, cols: puzzle.cols) < 0.95
        let isTaken = isLarger && around.model.takesPinch(
            smaller: magnification < 1, fromWholeBoard: camera.scale <= limits.minScale * 1.005)
        grip.owner = isTaken ? .around : .camera
        guard isTaken else { return false }
        grip.isArounds()
        stopFollowing()
        around.model.hold(ratio: camera.ratio(to: back, cols: puzzle.cols))
        return true
    }

    // MARK: - A held square (design/solve/ASKING.md A1)

    /// How far a finger may wander and still be holding: UIKit's own allowance for a long press.
    private static let holdSlop: CGFloat = 10

    static func isMove(_ translation: CGSize?) -> Bool {
        translation.map { hypot($0.width, $0.height) > holdSlop } ?? false
    }

    /// Where the system's interaction lives. `leading` is how far this part of the board stands from its
    /// leading edge: the strip that lets a back swipe through has one of its own.
    @ViewBuilder
    private func holdView(
        camera: GridCamera, isOn: Bool, lift: @escaping (ClueEntry) -> LiftedWord?, leading: CGFloat = 0
    ) -> some View {
        #if os(iOS)
            BoardHoldView(
                hold: isOn ? hold : nil, ground: ground, avatars: avatarCache,
                cell: { point in
                    guard !isPenDown else { return nil }
                    let on = CGPoint(x: point.x + leading, y: point.y)
                    return camera.cell(at: on, rows: puzzle.rows, cols: puzzle.cols)
                },
                word: { lift($0)?.moved(by: -leading) }, isBusy: isPinching || isMoving,
                onMenu: { isUp in
                    menuIsUp = isUp
                    // The finger is the menu's: a pan it had begun, by a point or two, is over.
                    if isUp { _ = grip.lifts() }
                }
            )
            .allowsHitTesting(isOn && hold != nil)
        #endif
    }

    /// A word cut out of the board: the same draw pass through the same camera, on a canvas of the word's size.
    static func lifted(
        _ cells: [Int], camera: GridCamera, viewport: CGSize, occlusion: GridOcclusion, cols: Int,
        draw: @escaping (inout GraphicsContext, GridCamera, CGSize) -> Void
    ) -> LiftedWord? {
        guard
            let frame = LiftedWord.frame(
                of: cells, camera: camera, cols: cols, viewport: viewport, occlusion: occlusion)
        else { return nil }
        let own = GridCamera(
            scale: camera.scale, offset: CGPoint(x: camera.offset.x - frame.minX, y: camera.offset.y - frame.minY))
        return LiftedWord(frame: frame, picture: AnyView(Canvas { context, size in draw(&context, own, size) }))
    }

    /// The follow pan, interpolated by hand at display cadence: the Canvas draws
    /// through context transforms, so `withAnimation` on the camera state would
    /// snap, not glide. The curve is the chrome spring itself (ChromeSettleCurve,
    /// DESIGN.md §7: no overshoot; a cubic ease-out stops instead of settling,
    /// owner finding 2026-07-10), stepped once per real display frame on iOS
    /// (FrameTicker: a slept interval jitters against ProMotion). Reduce Motion
    /// cuts straight to the target. Gestures cancel the task and take the camera
    /// back mid-flight.
    private func followCamera(from start: GridCamera, to target: GridCamera) {
        followTask?.cancel()
        if reduceMotion {
            camera = target
            landed()
            return
        }
        followTask = Task { @MainActor in
            let began = Date.now
            #if os(iOS)
                let ticker = FrameTicker()
                defer { ticker.stop() }
                for await _ in ticker.frames() {
                    if Task.isCancelled { return }
                    let fraction = ChromeSettleCurve.fraction(
                        at: Date.now.timeIntervalSince(began))
                    camera = start.interpolated(to: target, fraction: fraction)
                    if fraction >= 1 { return landed() }
                }
            #else
                while !Task.isCancelled {
                    let fraction = ChromeSettleCurve.fraction(
                        at: Date.now.timeIntervalSince(began))
                    camera = start.interpolated(to: target, fraction: fraction)
                    if fraction >= 1 { return landed() }
                    try? await Task.sleep(for: .milliseconds(8))
                }
            #endif
        }
    }

    /// Somebody takes the camera, wherever it had got to.
    private func stopFollowing() {
        followTask?.cancel()
        landed()
    }

    /// The camera is where its new limits have it, and is held to them from here.
    private func landed() {
        guard let landingReach else { return }
        heldReach = landingReach
        self.landingReach = nil
    }

    private func limits(_ viewport: CGSize, _ reach: BoardReach) -> BoardLimits {
        BoardLimits(viewport: viewport, rows: puzzle.rows, cols: puzzle.cols, occlusion: occlusion, reach: reach)
    }

    /// Whether a square is large enough to choose under a finger.
    private func canPress(_ camera: GridCamera) -> Bool {
        camera.scale >= GridCamera.legibilityFloorScale - 0.0001
    }

    @MainActor
    private final class SalienceBox {
        var state = SalienceState()
    }

    /// The part of the facts the clock keeps: a change in anything else is only painted.
    private struct SalienceTold: Equatable {
        let ask: SalienceAsk
        let linked: Set<Int>

        init(_ facts: SalienceFacts) {
            ask = facts.ask
            linked = facts.linked
        }
    }

    /// Sleep to the clock's next edge (the wait's end, a leg's end) and render the board there.
    private func runSalienceClock() async {
        let quiet = reduceMotion || simulatesReduceMotion
        while !Task.isCancelled,
            let next = salience.state.clock.nextChange(
                after: Date().timeIntervalSinceReferenceDate, reduceMotion: quiet)
        {
            try? await Task.sleep(
                for: .seconds(max(0, next - Date().timeIntervalSinceReferenceDate) + 0.001))
            guard !Task.isCancelled else { return }
            salienceTick &+= 1
        }
    }

    /// The store detects the conflict trigger; the view animates the ~300 ms flash
    /// in the writer's color (PROTOCOL.md §8, D02). Recording is ID-1 gated inside
    /// FlashBook. The sweep task retires the entry after the envelope so the
    /// timeline can pause again.
    private func wireFlashSink() {
        store.onConflictFlash = { flash in
            let identity = store.participants
                .first(where: { $0.userId == flash.by })
                .map { GridPresence.rosterColor(wireColor: $0.color, userId: flash.by) }
                ?? IdentityRoster.color(for: flash.by)
            flashes.record(
                cell: flash.cell,
                color: ground.rosterColor(identity),
                at: Date().timeIntervalSinceReferenceDate)
            Task {
                try? await Task.sleep(for: .milliseconds(400))
                flashes.sweep(at: Date().timeIntervalSinceReferenceDate)
            }
        }
    }
}

// MARK: - The draw pass

extension CrossyGridView {
    /// Every paint call names its layer above it (`// layer:`), and BoardLayerTests holds each
    /// name to a tier (BoardLayer; design/solve/SALIENCE.md Y1).
    ///
    /// Everything below draws from plain values. `nonisolated`: the Canvas renderer
    /// closure is not actor-isolated, and the snapshot means it needs nothing that is.
    nonisolated static func draw(
        frame: GridFrame, camera: GridCamera, ground: GridGround, light: AroundLight?,
        flashes: FlashBook, mosaic: MosaicWash?, wash: CheckWash?, now: TimeInterval,
        markStyle: BoardMarkStyle, photos: [String: Image],
        flare: FlareBoard?, duck: BoardDuck, ownForward: Set<Int>, salience: SalienceFrame?,
        art: BoardArt? = nil, context: inout GraphicsContext, viewport: CGSize
    ) {
        let puzzle = frame.puzzle
        let board = ground.board
        context.translateBy(x: camera.offset.x, y: camera.offset.y)
        context.scaleBy(x: camera.scale, y: camera.scale)
        let visible = camera.visibleCells(
            viewport: viewport, rows: puzzle.rows, cols: puzzle.cols)

        // How far each square's treatments step back right now (FLARE.md F9); 0 at rest.
        let dimming: (Int) -> Double =
            duck.current == nil
            ? { _ in 0 } : { duck.dimming(cell: $0, alsoForward: ownForward, at: now) }
        if let art {
            drawPictures(
                art, puzzle, visible.rows, board, scale: camera.scale, letters: light?.others ?? 1, &context)
        }
        drawFills(
            frame, visible, board, markStyle, wash, now, dimming, salience, overPictures: art != nil, &context)
        // One person's squares, while their place round the board is pressed.
        if let lit = light?.lit, let coat = light?.coat, coat > 0 {
            for cell in lit.cells where !puzzle.blocks.contains(cell) {
                // layer: ownerColour
                context.fill(
                    Path(GridModule.cellRect(cell, cols: puzzle.cols)),
                    with: .color(Color(rgb: lit.fill).opacity(coat)))
            }
        }
        // The settled record's blurred color field lives UNDER everything that
        // must stay crisp: blocks (redrawn inside the field pass), hairlines,
        // numbers, letters, and the closing frame all draw after it.
        if let mosaic {
            drawMosaicField(frame, visible, mosaic, now, board, &context)
        }
        // The called word's wash (FLARE.md F8): a coat like the others, under the lattice and
        // every glyph.
        if let flare {
            drawFlareWash(flare, visible, frame, ground, now, overPictures: art != nil, &context)
        }
        if let art {
            // layer: lines
            context.stroke(
                art.squares.lines, with: .color(Color(rgb: board.gridLine)), lineWidth: GridModule.hairline)
        } else {
            drawLines(puzzle, visible, board, &context)
        }
        // Rims (outlined style only) sit over the lattice they replace and under every
        // glyph and puck. Friends' rims step back with the board (F9); yours stand.
        drawRims(
            frame, markStyle, scale: camera.scale,
            friendsDim: duck.level(at: now) * BoardDuck.depth, salience, &context)
        drawPencilUnderline(frame, ground.board, scale: camera.scale, &context)
        // The composing square wears a ring in the cursor's colour, the lens's own, so the eye
        // ties the two (design/solve/REBUS.md R6, R7). Under the letters, so a long line's ends
        // are never cut by it.
        if let cell = frame.composing {
            let inset = GridModule.composingRingStroke / 2 + 0.5
            // layer: rebusRing
            context.stroke(
                Path(
                    roundedRect: GridModule.cellRect(cell, cols: puzzle.cols)
                        .insetBy(dx: inset, dy: inset),
                    cornerRadius: 3),
                with: .color(Color(rgb: frame.cursorRim)),
                lineWidth: GridModule.composingRingStroke)
        }
        drawCellContent(
            frame, visible, ground, photos, flare, now, dimming, salience, markStyle, light, &context)
        // The callers' squares (F8): solid over everything a square holds, their own letter
        // and number redrawn on it so nothing they hold is lost.
        if let flare {
            drawFlareSquares(frame, flare, ground, now, &context)
        }
        if let mosaic {
            drawMosaic(frame, visible, mosaic, now, ground, photos, &context)
        }
        drawFlashes(puzzle, visible, flashes, now, &context)

        // The closing frame: a quiet 2-unit rule over the hairlines (web parity).
        let size = GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols)
        // layer: frame
        context.stroke(
            Path(CGRect(origin: .zero, size: size).insetBy(
                dx: GridModule.frameStroke / 2, dy: GridModule.frameStroke / 2)),
            with: .color(Color(rgb: board.gridLine)),
            lineWidth: GridModule.frameStroke)
    }

    /// The squares as they were solved on, with what was drawn on them and nothing written: what an ending's picture
    /// lies on (Ending/).
    nonisolated static func drawSolved(
        _ puzzle: GridPuzzle, _ art: BoardArt?, _ ground: GridGround, scale: CGFloat, _ context: inout GraphicsContext
    ) {
        let art = art ?? BoardArt(pictures: [], squares: PictureSquares(puzzle), veil: 0)
        drawPictures(art, puzzle, 0..<0, ground.board, scale: scale, letters: 1, &context)
    }

    /// The bare squares, the maker's pictures over them, and over the open ones their own colour: a veil only as
    /// strong as a letter needs (PictureVeil), and a rim round what is written (PictureRims). A square with
    /// anything of its own on it is painted over all of this, solid.
    private nonisolated static func drawPictures(
        _ art: BoardArt, _ puzzle: GridPuzzle, _ rows: Range<Int>, _ board: BoardTokens, scale: CGFloat,
        letters: Double, _ context: inout GraphicsContext
    ) {
        let paper = Color(rgb: board.cell)
        let size = GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols)
        var inner = context
        if let shown = art.shown { inner.clip(to: Path(shown)) }
        if let sheets = art.sheets {
            // The squares, all that is drawn on them and their veils are in the one picture.
            if let sheet = sheets.sheet(for: GridModule.unit * scale * context.environment.displayScale) {
                var grid = inner
                grid.clip(to: Path(CGRect(origin: .zero, size: size)))
                // layer: picture
                grid.draw(sheet.image, in: sheets.frame)
                for (band, see) in art.past.bands(of: sheets.frame, past: size) {
                    var outer = inner
                    outer.opacity = see
                    outer.clip(to: Path(band))
                    // layer: picture
                    outer.draw(sheet.image, in: sheets.frame)
                }
            }
        } else {
            // layer: blackSquare
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Color(rgb: board.block)))
            // layer: plainSquare
            context.fill(art.squares.open, with: .color(paper))
        }
        for picture in art.pictures {
            // layer: picture
            inner.draw(picture.image, in: picture.frame)
        }
        if art.veil > 0 {
            // layer: picture
            context.fill(art.squares.open, with: .color(paper.opacity(art.veil)))
        }
        // layer: picture
        context.stroke(art.squares.numbers, with: .color(paper), style: PictureRims.numbers)
        for row in art.letters.indices where rows.contains(row) {
            // layer: picture
            context.stroke(art.letters[row], with: .color(paper.opacity(letters)), style: PictureRims.letters)
        }
    }

    /// Background precedence per cell (root DESIGN.md §10, resolved by CellFill):
    /// a base coat, then the highlight level's tint over it, at the style's alphas. A
    /// friend's square takes a faint coat of their color under the tint style and keeps
    /// its paper under the outlined one, where their ring marks it (drawRims).
    private nonisolated static func drawFills(
        _ frame: GridFrame, _ visible: (rows: Range<Int>, cols: Range<Int>),
        _ board: BoardTokens, _ style: BoardMarkStyle, _ wash: CheckWash?,
        _ now: TimeInterval, _ dimming: (Int) -> Double, _ salience: SalienceFrame?,
        overPictures: Bool, _ context: inout GraphicsContext
    ) {
        // A linked entry comes forward while the board makes room for it (SALIENCE.md Y7).
        let linkedAlpha = SaliencePaint.linkedAlpha(style, level: salience?.level ?? 0)
        for row in visible.rows {
            for col in visible.cols {
                let cell = row * frame.puzzle.cols + col
                let rect = GridModule.cellRect(cell, cols: frame.puzzle.cols)
                let fill = frame.fill(cell)
                // A square with nothing of its own lets the picture under it through.
                if overPictures, fill == .block || fill == .base { continue }
                // The duck fades a square's coat back toward its plain paper (F9).
                let dim = dimming(cell)
                func coat(_ alpha: Double) -> Double { BoardDuck.ducked(alpha, by: dim) }
                let base = fill == .block ? board.block : board.cell
                // layer: blackSquare, plainSquare
                context.fill(Path(rect), with: .color(Color(rgb: base)))
                switch fill {
                case .check:
                    // The room's shared mark (PROTOCOL.md §10, D32): the check
                    // coat replaces the paper outright, a token per ground, never
                    // a personal color — the marks are room state, identical for
                    // every member. During a live wash the coat reveals in ascending
                    // cell order (Wave 15.5, U6); no wash draws it at full.
                    let reveal = wash?.reveal(cell: cell, now: now) ?? 1
                    // layer: wrongMark, checkReveal
                    context.fill(
                        Path(rect), with: .color(Color(rgb: board.check).opacity(coat(reveal))))
                case .current:
                    // layer: ownSquare
                    context.fill(
                        Path(rect),
                        with: .color(
                            Color(rgb: frame.cursorTint).opacity(coat(style.cursorAlpha))))
                case .crossReference:
                    // layer: linked
                    context.fill(
                        Path(rect),
                        with: .color(
                            Color(rgb: frame.cursorTint).opacity(coat(linkedAlpha))))
                case .activeWord:
                    // layer: ownWord
                    context.fill(
                        Path(rect),
                        with: .color(Color(rgb: frame.cursorTint).opacity(coat(style.wordAlpha))))
                case .teammate:
                    if style.teammateAlpha > 0, let mark = frame.presence[cell]?.first {
                        // Where a call and the clue both act, the deeper wins (SALIENCE.md Y17).
                        let friendDim = max(dim, salience?.yield(.friendCoat, at: cell) ?? 0)
                        // layer: friendCoat
                        context.fill(
                            Path(rect),
                            with: .color(
                                Color(rgb: mark.color).opacity(
                                    BoardDuck.ducked(style.teammateAlpha, by: friendDim))))
                    }
                case .block, .base:
                    break
                }
            }
        }
    }

    /// One hairline lattice over the visible window, stroked once.
    private nonisolated static func drawLines(
        _ puzzle: GridPuzzle, _ visible: (rows: Range<Int>, cols: Range<Int>),
        _ board: BoardTokens, _ context: inout GraphicsContext
    ) {
        guard !visible.rows.isEmpty, !visible.cols.isEmpty else { return }
        var lines = Path()
        let unit = GridModule.unit
        let top = CGFloat(visible.rows.lowerBound) * unit
        let bottom = CGFloat(visible.rows.upperBound) * unit
        let leading = CGFloat(visible.cols.lowerBound) * unit
        let trailing = CGFloat(visible.cols.upperBound) * unit
        for col in visible.cols.lowerBound...visible.cols.upperBound {
            lines.move(to: CGPoint(x: CGFloat(col) * unit, y: top))
            lines.addLine(to: CGPoint(x: CGFloat(col) * unit, y: bottom))
        }
        for row in visible.rows.lowerBound...visible.rows.upperBound {
            lines.move(to: CGPoint(x: leading, y: CGFloat(row) * unit))
            lines.addLine(to: CGPoint(x: trailing, y: CGFloat(row) * unit))
        }
        // layer: lines
        context.stroke(
            lines, with: .color(Color(rgb: board.gridLine)), lineWidth: GridModule.hairline)
    }

    /// The style's rims, one rect each: none for tint, the outlined grammar's handful
    /// of strokes otherwise (BoardMarkStyle.rims decides; this only paints).
    private nonisolated static func drawRims(
        _ frame: GridFrame, _ style: BoardMarkStyle, scale: CGFloat, friendsDim: Double,
        _ salience: SalienceFrame?, _ context: inout GraphicsContext
    ) {
        for rim in style.rims(frame, scale: scale) {
            let yours = rim.color == frame.cursorRim
            // A call dims every friend's rim alike. A clue steps back only a word's hairline,
            // and only when it runs past the forward squares (SALIENCE.md Y6).
            let dim = max(
                yours ? 0 : friendsDim, salience?.yield(rim.layer, covering: rim.cells) ?? 0)
            // layer: friendWordOutline, ownOutline, friendRing
            context.stroke(
                Path(rim.rect),
                with: .color(Color(rgb: rim.color).opacity(1 - dim)),
                lineWidth: rim.width)
        }
    }

    /// Pencil mode's mark (D33): a graphite underline along the current cell's foot, so
    /// the next letter's style is visible where the eyes already are. Held at a constant
    /// screen weight across zoom, like the rims, and inset from the square's edges.
    private nonisolated static func drawPencilUnderline(
        _ frame: GridFrame, _ board: BoardTokens, scale: CGFloat,
        _ context: inout GraphicsContext
    ) {
        guard frame.pencilOn, let cell = frame.selection?.cell else { return }
        let rect = GridModule.cellRect(cell, cols: frame.puzzle.cols)
        // layer: pencilUnderline
        context.fill(
            Path(PencilUnderline.rect(in: rect, scale: scale)),
            with: .color(Color(rgb: board.graphite)))
    }

    /// Circles, numbers, glyphs, presence: the module contract (GridModule, Wave 2.1d).
    private nonisolated static func drawCellContent(
        _ frame: GridFrame, _ visible: (rows: Range<Int>, cols: Range<Int>),
        _ ground: GridGround, _ photos: [String: Image], _ flare: FlareBoard?,
        _ now: TimeInterval, _ dimming: (Int) -> Double, _ salience: SalienceFrame?,
        _ style: BoardMarkStyle, _ light: AroundLight?, _ context: inout GraphicsContext
    ) {
        let puzzle = frame.puzzle
        // Everything that is not the lit person's steps back.
        let others = light?.others ?? 1
        let tokens = ground.tokens
        let board = ground.board
        // A pencil letter in the called word deepens just enough to keep 4.5:1 on the wash
        // (FLARE.md F8); the callers' own squares paint their marks after this pass.
        let flareShown = (flare?.opacity(at: now) ?? 0) > 0
        let washPencil: CrossyDesign.RGBColor? = flare.flatMap { flare in
            guard flareShown else { return nil }
            let wash = board.cell.mixed(
                toward: ground.rosterColor(flare.marks.washColor), amount: FlarePaint.washAlpha)
            return FlarePaint.pencil(onWash: wash, ground: ground)
        }
        // The same on a linked square while its tint is deeper than at rest (SALIENCE.md Y11),
        // with a call's wash over it or without.
        let linkedPencil = salience.map { salience in
            let alpha = SaliencePaint.linkedAlpha(style, level: salience.level)
            let washed =
                flareShown ? flare.map { ground.rosterColor($0.marks.washColor) } : nil
            return (
                plain: SaliencePaint.pencil(tint: frame.cursorTint, alpha: alpha, ground: ground),
                called: washed.map {
                    SaliencePaint.pencil(
                        tint: frame.cursorTint, alpha: alpha, wash: $0, ground: ground)
                }
            )
        }
        let calledSquares: Set<Int> =
            flareShown ? Set(flare?.marks.squares.map(\.cell) ?? []) : []
        // A friend's hand is in their colour, as deep as the square under it asks.
        var handInks: [HandPaint.Pair: CrossyDesign.RGBColor] = [:]
        func handInk(_ hand: BoardHand, _ cell: Int, _ washed: Bool) -> CrossyDesign.RGBColor {
            guard let color = hand.color else { return tokens.ink }
            let fill = frame.fill(cell)
            var paper = HandPaint.paper(
                fill, ground: ground, style: style, tint: frame.cursorTint,
                friend: frame.presence[cell]?.first?.color, level: salience?.level ?? 0)
            if washed, let flare {
                paper = paper.mixed(
                    toward: ground.rosterColor(flare.marks.washColor), amount: FlarePaint.washAlpha)
            }
            let pair = HandPaint.Pair(color: color, paper: paper)
            if let known = handInks[pair] { return known }
            let ink = HandPaint.color(color, on: paper, ink: tokens.ink)
            handInks[pair] = ink
            return ink
        }
        for row in visible.rows {
            for col in visible.cols {
                let cell = row * puzzle.cols + col
                if puzzle.blocks.contains(cell) { continue }
                let origin = GridModule.cellOrigin(cell, cols: puzzle.cols)
                let marks = frame.presence[cell] ?? []
                let photo = GridPresence.photo(for: marks, in: photos)

                // Circles as inset rings; shaded circles as a soft achromatic wash
                // (people are the only color, apps/ios/DESIGN.md §3).
                if puzzle.shadedCircles.contains(cell) {
                    // layer: shading
                    context.fill(
                        Path(ellipseIn: circleRect(origin)),
                        with: .color(Color(rgb: board.number).opacity(GridModule.shadeAlpha)))
                } else if puzzle.circles.contains(cell) {
                    // layer: circle
                    context.stroke(
                        Path(ellipseIn: circleRect(origin)),
                        with: .color(Color(rgb: board.number)),
                        lineWidth: GridModule.circleStroke)
                }

                // Clue number, top-left.
                if let number = puzzle.numbers[cell] {
                    // layer: number
                    context.draw(
                        Text(verbatim: "\(number)")
                            .font(.system(size: GridModule.numberFontSize, weight: .semibold))
                            .foregroundStyle(Color(rgb: board.number)),
                        at: CGPoint(
                            x: origin.x + GridModule.numberLeading,
                            y: origin.y + GridModule.capCenterY(
                                baseline: GridModule.numberBaseline,
                                fontSize: GridModule.numberFontSize)),
                        anchor: .leading)
                }

                // The entry glyph: ink, centered, stepped clear of a presence stack. A
                // rebus sets its letters on the type ladder, narrowed beside a friend's
                // puck (design/solve/REBUS.md R20 to R22). A pencil letter keeps the
                // typeface, size and place, and changes only its colour and weight (D33):
                // graphite, one step lighter. No tint, italic or box.
                if let value = frame.values[cell] {
                    let isPencil = frame.pencil.contains(cell)
                    let washed = flareShown && flare?.marks.wash.contains(cell) == true
                    let linked =
                        isPencil && linkedPencil != nil && frame.fill(cell) == .crossReference
                    let pencilInk =
                        linked
                        ? (washed ? linkedPencil?.called : linkedPencil?.plain) ?? board.graphite
                        : (washed ? washPencil : nil) ?? board.graphite
                    let isLit = light?.lit?.cells.contains(cell) == true
                    let coat = isLit ? light?.coat ?? 0 : 0
                    if let hand = frame.hands[cell] {
                        let ink = isPencil ? pencilInk : handInk(hand, cell, washed)
                        if coat > 0, let lit = light?.lit {
                            // layer: ownerColour
                            context.drawHand(hand, at: origin, color: Color(rgb: lit.ink).opacity(coat))
                        }
                        // layer: letter, pencilLetter
                        context.drawHand(hand, at: origin, color: Color(rgb: ink).opacity(isLit ? 1 - coat : others))
                    } else {
                        let shift = GridModule.glyphShift(marks: marks.count, photo: photo != nil)
                        let weight = Font.Weight(
                            cssAxis: isPencil ? ground.pencilGlyphWeight : ground.glyphWeight)
                        if coat > 0, let lit = light?.lit {
                            // layer: ownerColour
                            context.drawSquareValue(
                                value, side: GridModule.unit, centre: SquareText.boardCentre(origin: origin),
                                singleShift: shift, narrow: !marks.isEmpty, weight: weight,
                                color: Color(rgb: lit.ink).opacity(coat))
                        }
                        // layer: letter, pencilLetter
                        context.drawSquareValue(
                            value, side: GridModule.unit, centre: SquareText.boardCentre(origin: origin),
                            singleShift: shift, narrow: !marks.isEmpty, weight: weight,
                            color: Color(rgb: isPencil ? pencilInk : tokens.ink)
                                .opacity(isLit ? 1 - coat : others))
                    }
                }

                // A friend's puck steps back with the board (F9). A caller's own square
                // carries their mark instead (drawFlareSquares).
                guard !calledSquares.contains(cell) else { continue }
                // Where a call and the clue both act, the deeper wins (SALIENCE.md Y17).
                let isTheirs = marks.contains { $0.userId == light?.lit?.userId }
                let dim =
                    marks.isEmpty
                    ? 0
                    : max(
                        dimming(cell), salience?.yield(.friendPuck, at: cell) ?? 0, isTheirs ? 0 : 1 - others)
                if dim > 0 {
                    var ducked = context
                    ducked.opacity = 1 - dim
                    drawPresence(marks, photo: photo, at: origin, ground: ground, &ducked)
                } else {
                    drawPresence(marks, photo: photo, at: origin, ground: ground, &context)
                }
            }
        }
    }

    /// The called word's wash (FLARE.md F8): the newest caller's colour over each square of
    /// the word, fading with the marks.
    private nonisolated static func drawFlareWash(
        _ flare: FlareBoard, _ visible: (rows: Range<Int>, cols: Range<Int>),
        _ frame: GridFrame, _ ground: GridGround, _ now: TimeInterval, overPictures: Bool,
        _ context: inout GraphicsContext
    ) {
        let opacity = flare.opacity(at: now)
        guard opacity > 0 else { return }
        let puzzle = frame.puzzle
        let color = Color(rgb: ground.rosterColor(flare.marks.washColor))
            .opacity(FlarePaint.washAlpha * opacity)
        for cell in flare.marks.wash {
            guard visible.rows.contains(cell / puzzle.cols),
                visible.cols.contains(cell % puzzle.cols)
            else { continue }
            let square = Path(GridModule.cellRect(cell, cols: puzzle.cols))
            // So thin a coat is read over paper, never over a picture.
            if overPictures, frame.fill(cell) == .base {
                // layer: plainSquare
                context.fill(square, with: .color(Color(rgb: ground.board.cell).opacity(opacity)))
            }
            // layer: calledWord
            context.fill(square, with: .color(color))
        }
    }

    /// Each caller's square (FLARE.md F8): solid in their colour with their initial, as their
    /// puck shows it. A square that holds a letter keeps it, in the colour that reads on the
    /// solid, with the initial where a friend's puck sits; an empty square carries the initial
    /// large. The clue number is redrawn too.
    private nonisolated static func drawFlareSquares(
        _ frame: GridFrame, _ flare: FlareBoard, _ ground: GridGround, _ now: TimeInterval,
        _ context: inout GraphicsContext
    ) {
        let opacity = flare.opacity(at: now)
        guard opacity > 0 else { return }
        let puzzle = frame.puzzle
        var layer = context
        layer.opacity = opacity
        for square in flare.marks.squares {
            let solid = FlarePaint.solid(ground.rosterColor(square.identity), on: ground)
            let glyph = Color(rgb: FlarePaint.glyph(on: solid, ground: ground))
            let origin = GridModule.cellOrigin(square.cell, cols: puzzle.cols)
            // layer: calledSquare
            layer.fill(
                Path(GridModule.cellRect(square.cell, cols: puzzle.cols)),
                with: .color(Color(rgb: solid)))
            if let number = puzzle.numbers[square.cell] {
                // layer: calledSquare
                layer.draw(
                    Text(verbatim: "\(number)")
                        .font(.system(size: GridModule.numberFontSize, weight: .semibold))
                        .foregroundStyle(glyph),
                    at: CGPoint(
                        x: origin.x + GridModule.numberLeading,
                        y: origin.y
                            + GridModule.capCenterY(
                                baseline: GridModule.numberBaseline,
                                fontSize: GridModule.numberFontSize)),
                    anchor: .leading)
            }
            if let value = frame.values[square.cell] {
                let isPencil = frame.pencil.contains(square.cell)
                if let hand = frame.hands[square.cell] {
                    // layer: calledSquare
                    layer.drawHand(hand, at: origin, color: glyph)
                } else {
                    // layer: calledSquare
                    layer.drawSquareValue(
                        value, side: GridModule.unit, centre: SquareText.boardCentre(origin: origin),
                        singleShift: GridModule.glyphShift(marks: 1, photo: false), narrow: true,
                        weight: Font.Weight(
                            cssAxis: isPencil ? ground.pencilGlyphWeight : ground.glyphWeight),
                        color: glyph)
                }
                // layer: calledSquare
                layer.draw(
                    Text(verbatim: square.initial)
                        .font(.system(size: GridModule.avatarInitialFontSize, weight: .bold))
                        .foregroundStyle(glyph),
                    at: CGPoint(
                        x: origin.x + GridModule.avatarCenter.x,
                        y: origin.y + GridModule.avatarCenter.y),
                    anchor: .center)
            } else {
                // layer: calledSquare
                layer.draw(
                    Text(verbatim: square.initial)
                        .font(.system(size: GridModule.glyphFontSize * 0.72, weight: .bold))
                        .foregroundStyle(glyph),
                    at: CGPoint(
                        x: origin.x + GridModule.unit / 2,
                        y: origin.y + GridModule.unit / 2 + GridModule.unit * 0.04),
                    anchor: .center)
            }
        }
    }


    /// The Wave 2.1d presence stack: one teammate is a direction arrow top-right
    /// plus an avatar puck bottom-right; several collapse to a count badge in the
    /// same bottom-right slot, never the colliding top-right one. A lone teammate's
    /// resolved photo grows the puck into the badge's footprint, ringed in their color.
    private nonisolated static func drawPresence(
        _ marks: [PresenceMark], photo: Image?, at origin: CGPoint, ground: GridGround,
        _ context: inout GraphicsContext
    ) {
        let board = ground.board
        if marks.count == 1, let mark = marks.first, let photo {
            // layer: friendArrow
            context.fill(
                arrowPath(isAcross: mark.isAcross, at: origin),
                with: .color(Color(rgb: mark.color)))
            let center = CGPoint(
                x: origin.x + GridModule.photoCenter.x,
                y: origin.y + GridModule.photoCenter.y)
            // layer: friendPuck
            context.fill(
                Path(ellipseIn: rect(center: center, radius: GridModule.photoRadius)),
                with: .color(Color(rgb: mark.color)))
            drawPhoto(
                photo,
                in: rect(center: center, radius: GridModule.photoRadius - GridModule.photoRing),
                &context)
        } else if marks.count == 1, let mark = marks.first {
            // layer: friendArrow
            context.fill(
                arrowPath(isAcross: mark.isAcross, at: origin),
                with: .color(Color(rgb: mark.color)))
            let center = CGPoint(
                x: origin.x + GridModule.avatarCenter.x,
                y: origin.y + GridModule.avatarCenter.y)
            // layer: friendPuck
            context.fill(
                Path(ellipseIn: rect(center: center, radius: GridModule.avatarRadius)),
                with: .color(Color(rgb: mark.color)))
            // layer: friendPuck
            context.draw(
                Text(verbatim: mark.initial)
                    .font(.system(size: GridModule.avatarInitialFontSize, weight: .bold))
                    .foregroundStyle(Color(rgb: ground.initialInk(on: mark.color))),
                at: center, anchor: .center)
        } else if marks.count > 1 {
            let center = CGPoint(
                x: origin.x + GridModule.badgeCenter.x,
                y: origin.y + GridModule.badgeCenter.y)
            // layer: friendCount
            context.fill(
                Path(ellipseIn: rect(center: center, radius: GridModule.badgeRadius)),
                with: .color(Color(rgb: board.number)))
            // layer: friendCount
            context.draw(
                Text(verbatim: "\(marks.count)")
                    .font(.system(size: GridModule.badgeCountFontSize, weight: .bold))
                    .foregroundStyle(Color(rgb: board.cell)),
                at: center, anchor: .center)
        }
    }

    /// A photo aspect-filled into a circle: scaled to cover the square, centered, and
    /// clipped round on a copy of the context so the clip ends with this puck.
    private nonisolated static func drawPhoto(
        _ photo: Image, in square: CGRect, _ context: inout GraphicsContext
    ) {
        var layer = context
        layer.clip(to: Path(ellipseIn: square))
        let resolved = layer.resolve(photo)
        let size = resolved.size
        guard size.width > 0, size.height > 0 else { return }
        let scale = max(square.width / size.width, square.height / size.height)
        let drawn = CGSize(width: size.width * scale, height: size.height * scale)
        // layer: friendPhoto
        layer.draw(
            resolved,
            in: CGRect(
                x: square.midX - drawn.width / 2, y: square.midY - drawn.height / 2,
                width: drawn.width, height: drawn.height))
    }

    /// The urls of every lone teammate's photo on the board, sorted so the load task's
    /// identity is stable across frames.
    static func presencePhotoUrls(_ presence: [Int: [PresenceMark]]) -> [String] {
        Set(presence.values.compactMap { $0.count == 1 ? $0.first?.avatarUrl : nil }).sorted()
    }

    /// The photos the cache has resolved for those urls. Read in body for observation.
    private static func presencePhotos(
        _ urls: [String], cache: AvatarImageCache?
    ) -> [String: Image] {
        guard let cache else { return [:] }
        var photos: [String: Image] = [:]
        for url in urls {
            if let image = cache.image(for: url) { photos[url] = image }
        }
        return photos
    }

    /// The settled record's color field (apps/ios/DESIGN.md §8, ratified
    /// 2026-07-17, the wash-blur study): the owner tints render at FULL
    /// saturation into one layer, gaussian-blurred at the module-scaled radius
    /// and composited over the paper at the settled weight — a soft field
    /// flowing under the ink and behind the block grid (blocks redraw crisp
    /// here; hairlines, numbers, letters, and the frame draw after this pass).
    /// Edge cells overscan past the frame and the layer clips back to the
    /// board, so the field holds its saturation at the edge. The field breathes
    /// in across the settle (MosaicEnvelope.fieldIntensity, the melt). A
    /// settled mosaic skips every clock, so the paused timeline's frozen date
    /// draws the exact resting weights.
    private nonisolated static func drawMosaicField(
        _ frame: GridFrame, _ visible: (rows: Range<Int>, cols: Range<Int>),
        _ mosaic: MosaicWash, _ now: TimeInterval, _ board: BoardTokens,
        _ context: inout GraphicsContext
    ) {
        let puzzle = frame.puzzle
        let melt =
            mosaic.settled
            ? 1 : MosaicEnvelope.fieldIntensity(elapsed: now - mosaic.startedAt)
        let fieldAlpha = GridMosaic.settledAlpha * melt
        if fieldAlpha > 0 {
            let bounds = CGRect(
                origin: .zero,
                size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
            // One layer for every colored cell, visible or not: the blur bleeds
            // across the visible window's edge, and the board clip bounds the
            // filter's work either way. Full saturation inside the layer; the
            // settled weight composites it whole.
            var field = context
            field.clip(to: Path(bounds))
            field.opacity = fieldAlpha
            field.addFilter(.blur(radius: GridMosaic.fieldBlurRadius))
            field.drawLayer { layer in
                for (cell, color) in mosaic.colors {
                    // layer: ownerColour
                    layer.fill(
                        Path(
                            GridMosaic.fieldRect(
                                cell, rows: puzzle.rows, cols: puzzle.cols)),
                        with: .color(Color(rgb: color)))
                }
            }
            // Blocks redraw crisp above the field, so the color reads as
            // flowing behind the block grid, never fogging it.
            for row in visible.rows {
                for col in visible.cols {
                    let cell = row * puzzle.cols + col
                    guard puzzle.blocks.contains(cell) else { continue }
                    // layer: blackSquare
                    context.fill(
                        Path(GridModule.cellRect(cell, cols: puzzle.cols)),
                        with: .color(Color(rgb: board.block)))
                }
            }
        }
    }

    /// The bloom (apps/ios/DESIGN.md §8): every letter tints to its writer's
    /// color while the paper beneath it washes in the same color, one clock for
    /// both — and on the settle both let go together, the glyph back to ink and
    /// the crisp wash melting into the blurred field (drawMosaicField, under
    /// the ink). A settled mosaic draws nothing here: the standing record lives
    /// in the field pass, so the paused timeline's frozen date cannot misdraw
    /// it. Painted over the ink pass: the tinted glyph crossfades in over the
    /// ink one and back out on the settle, and a cell without a mosaic color
    /// (empty, or cleared with no letter) never tints.
    private nonisolated static func drawMosaic(
        _ frame: GridFrame, _ visible: (rows: Range<Int>, cols: Range<Int>),
        _ mosaic: MosaicWash, _ now: TimeInterval, _ ground: GridGround,
        _ photos: [String: Image], _ context: inout GraphicsContext
    ) {
        guard !mosaic.settled else { return }
        let intensity = MosaicEnvelope.intensity(elapsed: now - mosaic.startedAt)
        guard intensity > 0 else { return }
        let puzzle = frame.puzzle
        for row in visible.rows {
            for col in visible.cols {
                let cell = row * puzzle.cols + col
                guard let color = mosaic.colors[cell] else { continue }
                // layer: ownerColour
                context.fill(
                    Path(GridModule.cellRect(cell, cols: puzzle.cols)),
                    with: .color(Color(rgb: color).opacity(GridMosaic.washAlpha * intensity)))
                guard let value = frame.values[cell] else { continue }
                let origin = GridModule.cellOrigin(cell, cols: puzzle.cols)
                let marks = frame.presence[cell] ?? []
                if let hand = frame.hands[cell] {
                    // layer: ownerColour
                    context.drawHand(hand, at: origin, color: Color(rgb: color).opacity(intensity))
                    continue
                }
                // layer: ownerColour
                context.drawSquareValue(
                    value, side: GridModule.unit, centre: SquareText.boardCentre(origin: origin),
                    singleShift: GridModule.glyphShift(
                        marks: marks.count,
                        photo: GridPresence.photo(for: marks, in: photos) != nil),
                    narrow: !marks.isEmpty,
                    weight: Font.Weight(cssAxis: ground.glyphWeight),
                    color: Color(rgb: color).opacity(intensity))
            }
        }
    }

    /// Conflict flashes paint above everything: the writer's color over the cell,
    /// decaying on the FlashEnvelope, leaving the new letter (PROTOCOL.md §8).
    private nonisolated static func drawFlashes(
        _ puzzle: GridPuzzle, _ visible: (rows: Range<Int>, cols: Range<Int>),
        _ flashes: FlashBook, _ now: TimeInterval, _ context: inout GraphicsContext
    ) {
        for (cell, _) in flashes.flashes {
            let row = cell / puzzle.cols
            let col = cell % puzzle.cols
            guard visible.rows.contains(row), visible.cols.contains(col),
                let opacity = flashes.opacity(cell: cell, at: now),
                let flash = flashes.flashes[cell]
            else { continue }
            // layer: conflictFlash
            context.fill(
                Path(GridModule.cellRect(cell, cols: puzzle.cols)),
                with: .color(Color(rgb: flash.color).opacity(opacity)))
        }
    }

    // MARK: Geometry helpers

    private nonisolated static func circleRect(_ origin: CGPoint) -> CGRect {
        let center = CGPoint(
            x: origin.x + GridModule.unit / 2, y: origin.y + GridModule.unit / 2)
        return rect(center: center, radius: GridModule.circleRadius)
    }

    private nonisolated static func rect(center: CGPoint, radius: CGFloat) -> CGRect {
        CGRect(x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2)
    }

    /// The direction arrow in its 12x12 design box, scaled to the 7-unit glyph at
    /// the top-right anchor (Wave 2.1d; paths mirror the web renderer's cursorPath).
    private nonisolated static func arrowPath(isAcross: Bool, at origin: CGPoint) -> Path {
        let anchor = CGPoint(
            x: origin.x + GridModule.arrowOrigin.x, y: origin.y + GridModule.arrowOrigin.y)
        let s = GridModule.arrowSize / 12
        var path = Path()
        if isAcross {
            path.move(to: anchor)
            path.addLine(to: CGPoint(x: anchor.x + 12 * s, y: anchor.y + 6 * s))
            path.addLine(to: CGPoint(x: anchor.x, y: anchor.y + 12 * s))
        } else {
            path.move(to: anchor)
            path.addLine(to: CGPoint(x: anchor.x + 6 * s, y: anchor.y + 12 * s))
            path.addLine(to: CGPoint(x: anchor.x + 12 * s, y: anchor.y))
        }
        path.closeSubpath()
        return path
    }
}

/// The stickers' step back: a call's (FLARE.md F9), animated by its own legs, or the clue's
/// (SALIENCE.md Y6), read off the board's clock. The deeper wins (Y17).
private struct StickersStepBack: ViewModifier, Animatable {
    var call: Double
    let clue: Double

    nonisolated var animatableData: Double {
        get { call }
        set { call = newValue }
    }

    func body(content: Content) -> some View {
        content.opacity(1 - max(call, clue))
    }
}

// MARK: - Store projection

extension GridFrame {
    /// Snapshot the store's render surface (INV-10: renderValue is the sequenced
    /// state painted with the overlay; presence and identity come from the same
    /// snapshot). Runs in body so @Observable registers every read.
    @MainActor
    public init(
        store: GameStore, puzzle: GridPuzzle, selection: GridSelection?, ground: GridGround,
        crossReference: Set<Int> = [], pencilOn: Bool = false
    ) {
        var values: [Int: String] = [:]
        var pencil: Set<Int> = []
        var hands: [Int: BoardHand] = [:]
        // A solved board renders every letter ink (PROTOCOL.md §10, non-normative): the
        // board keeps its flags, the log keeps the record, and the grid looks solved.
        let solved = store.status == .completed
        for cell in 0..<puzzle.cellCount {
            if let value = store.renderValue(cell) { values[cell] = value }
            if !solved, store.renderPencil(cell) { pencil.insert(cell) }
            if let hand = store.renderHand(cell), let path = HandShapes.shared.path(hand) {
                let writer = solved ? nil : store.renderWriter(cell)
                let isOwn = writer == nil || writer == store.selfUserId
                hands[cell] = BoardHand(
                    text: hand, path: path, color: isOwn ? nil : writer.map { ground.handColor($0, in: store) })
            }
        }
        self.init(
            puzzle: puzzle,
            values: values,
            selection: selection,
            cursors: store.cursors.values.map {
                GridPresence.CursorInput(
                    userId: $0.userId, cell: $0.cell, isAcross: $0.direction == .across)
            },
            participants: store.participants.map {
                GridPresence.ParticipantInput(
                    userId: $0.userId, displayName: $0.displayName, color: $0.color,
                    isSpectator: $0.role == .spectator, avatarUrl: $0.avatarUrl)
            },
            selfUserId: store.selfUserId,
            ground: ground,
            crossReference: crossReference,
            // The standing marks through the §10 overlay-suppression rule: a cell
            // with a pending optimistic entry renders the overlay, not the mark.
            checkedWrong: GridFrame.visibleCheckMarks(
                store.checkedWrong, overlayCells: Set(store.overlay.map(\.cell))),
            pencil: pencil,
            hands: hands,
            // Pencil mode means nothing on a finished board: no underline there.
            pencilOn: pencilOn && store.status == .ongoing)
    }
}

extension CrossyGridView {
    /// The mosaic's writer attribution, from sequenced cells only (DESIGN.md §8:
    /// derived entirely from the event log): a cell maps to its writer iff it
    /// holds a sequenced letter. The optimistic overlay never tints (a pending
    /// command that raced completion will be rejected, not celebrated), and a
    /// cleared cell keeps its clearer as `by` with no value, so it is excluded.
    static func sequencedWriters(store: GameStore, puzzle: GridPuzzle) -> [Int: String] {
        var writers: [Int: String] = [:]
        for (index, cell) in store.cells where cell.v != nil {
            guard index >= 0, index < puzzle.cellCount, let by = cell.by else { continue }
            writers[index] = by
        }
        return writers
    }
}

// MARK: - Token bridges

extension Color {
    /// CrossyDesign colors are data (RGBColor); SwiftUI construction happens here,
    /// once, in the display sRGB space the token tables are written in. Qualified:
    /// the SDK ships an unrelated RGBColor and SwiftUI's import makes the bare name
    /// ambiguous in this file.
    public init(rgb: CrossyDesign.RGBColor) {
        self.init(.sRGB, red: rgb.unitRed, green: rgb.unitGreen, blue: rgb.unitBlue, opacity: 1)
    }
}

extension Font.Weight {
    /// TypeScale carries CSS-axis numerics; map the ones the grid uses.
    init(cssAxis: Int) {
        switch cssAxis {
        case ..<450: self = .regular
        case ..<550: self = .medium
        case ..<650: self = .semibold
        default: self = .bold
        }
    }
}
