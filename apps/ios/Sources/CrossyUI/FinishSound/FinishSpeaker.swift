// Plays the piece of a finish. It is silent with the device's silent setting, and stops nobody's music
// (FloorSpeaker does the same). Everything here is on a queue of its own, away from what draws the finish.
//
// A room being solved has the files read and the engine prepared. The engine of a phone can take a few tenths of a
// second to start, so it runs, saying nothing, from when the board is nearly full, and the finish has only to play.
// Where that still takes too long, or cannot be done, the finish is silent: a finish that is heard late is worse.
//
// A show's sounds (CrossyShowSound) are one sound too, made while the last letter settles. It goes to the same engine,
// which is awake by then, and is told the moment to start at, so that each is heard as it is seen.

import AVFAudio
import CrossyFinishSound
import CrossyProtocol
import CrossyShowSound
import CrossyStage
import Foundation
import os

final class FinishSpeaker: FinishPlaying, @unchecked Sendable {
    // @unchecked: everything that changes is used on `queue` alone.

    /// In seconds. Past this a finish has begun without its sound. The colors of a finish wait for the server's
    /// answer, so a little is not noticed.
    static let late = 0.35
    /// How long a hand takes to quieten it.
    private static let fade = 0.25
    /// And how long it takes one who skips a show, as on the website.
    private static let skip = 0.14
    /// How late a show's sounds may be, all of them, before what has passed is left out.
    private static let lateShow = 0.12
    private static let log = Logger(subsystem: "crossy", category: "finish-sound")

    private let queue = DispatchQueue(label: "crossy.finish-sound", qos: .userInteractive)
    private var files: FinishFiles?
    private var engine: AVAudioEngine?
    private var voice: AVAudioPlayerNode?
    private var isPlaying = false
    /// What plays is a show's.
    private var isShow = false
    private var score: (show: StageShow, made: ShowScore)?
    /// The finish is near, and the engine runs for it.
    private var isAwake = false
    private var outputs: (any NSObjectProtocol)?
    /// Counts what was asked for, so an end that comes late is known to be another piece's.
    private var turn = 0

    /// What is done to an engine as it is made. A test has it play to memory.
    private let setUp: (@Sendable (AVAudioEngine) throws -> Void)?

    init(setUp: (@Sendable (AVAudioEngine) throws -> Void)? = nil) { self.setUp = setUp }

    /// What came of the last finish, for the lab.
    static let said = OSAllocatedUnfairLock(initialState: "No finish yet.")
    static func say(_ what: String) {
        log.info("\(what, privacy: .public)")
        said.withLock { $0 = what }
    }

    func ready() {
        queue.async {
            self.turn += 1
            self.open()
        }
    }

    func wake() {
        queue.async {
            self.isAwake = true
            self.open()
            do { try self.run() } catch { Self.log.info("not woken: \(error.localizedDescription, privacy: .public)") }
        }
    }
    func rest() {
        queue.async {
            self.isAwake = false
            if !self.isPlaying { self.engine?.pause() }
        }
    }

    func play(_ puzzle: FinishGrid, loud: Float, within: Double) {
        let asked = DispatchTime.now()
        queue.async { self.start(puzzle, loud: loud, asked: asked, within: within) }
    }

    func stop() {
        queue.async {
            self.turn += 1
            self.isAwake = false
            self.fadeOut(in: Self.fade) { self.close() }
        }
    }

    func make(_ show: StageShow) {
        queue.async {
            self.open()
            do { try self.run() } catch { Self.log.info("not woken: \(error.localizedDescription, privacy: .public)") }
            _ = self.scored(show)
        }
    }
    func play(_ show: StageShow, from startedAt: TimeInterval, began: @escaping @MainActor @Sendable () -> Void) {
        queue.async { self.start(show, startedAt: startedAt, began: began) }
    }
    func end(rings: Bool) {
        queue.async {
            guard self.isPlaying, self.isShow, !rings else { return }
            self.turn += 1
            self.fadeOut(in: Self.skip) { self.over() }
        }
    }

    /// An engine that plays to memory never says that anything was played, only that it was written.
    private var atEnd: AVAudioPlayerNodeCompletionCallbackType { setUp == nil ? .dataPlayedBack : .dataRendered }

    /// Once all that was asked for so far is done, for a test.
    func after(_ done: @escaping @Sendable () -> Void) { queue.async(execute: done) }

    // MARK: - On the queue

    private func open() {
        if files == nil { files = Self.decoded() }
        guard engine == nil, let files,
            let format = AVAudioFormat(standardFormatWithSampleRate: files.rate, channels: 2)
        else { return }
        #if os(iOS)
            try? AVAudioSession.sharedInstance().setCategory(.ambient)
            try? AVAudioSession.sharedInstance().setActive(true)
        #endif
        let (engine, voice) = (AVAudioEngine(), AVAudioPlayerNode())
        try? setUp?(engine)
        engine.attach(voice)
        engine.connect(voice, to: engine.mainMixerNode, format: format)
        engine.prepare()
        outputs = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
        ) { [weak self] _ in self?.queue.async { self?.outputChanged() } }
        (self.engine, self.voice) = (engine, voice)
    }

    /// Headphones came or went, and the engine has stopped for it. A piece that was playing is over, and a room
    /// still being solved has another engine made for the new output.
    private func outputChanged() {
        guard let engine, !engine.isRunning else { return }
        let isOver = isPlaying
        close()
        guard !isOver else { return }
        open()
        if isAwake { try? run() }
    }

    private func close() {
        outputs.map(NotificationCenter.default.removeObserver)
        outputs = nil
        isPlaying = false
        engine?.stop()
        (engine, voice, files, score) = (nil, nil, nil, nil)
    }
    /// Whatever played is over. A finish may still be to come, and the engine runs on for it.
    private func over() {
        guard isAwake else { return close() }
        voice?.stop()
        isPlaying = false
    }

    private func scored(_ show: StageShow) -> ShowScore? {
        if let score, score.show == show { return score.made }
        guard let files else { return nil }
        let chord = ShowScore.landing(
            of: ShowTone([files.chords.l, files.chords.r]), at: FinishNotes.landsAt, rate: files.rate)
        let made = ShowScore(show, rate: files.rate, chord: chord)
        score = (show, made)
        return made
    }

    private func start(
        _ show: StageShow, startedAt: TimeInterval, began: @escaping @MainActor @Sendable () -> Void
    ) {
        turn += 1
        let mine = turn
        if engine == nil { open() }
        guard let engine, let voice, let score = scored(show) else {
            return Self.say("The show is silent: the files could not be read.")
        }
        let wasRunning = engine.isRunning
        do { try run() } catch { return Self.say("The show is silent: \(error.localizedDescription)") }
        // Through a speaker that is slow to sound, what is seen now was to be sent a while ago.
        let late = Date().timeIntervalSinceReferenceDate + Self.latency - startedAt
        // A little late and with its first sound already due, all of it is that late and none of it is lost.
        let isLate = late > 0 && late <= Self.lateShow && score.begins < late
        let from = isLate ? 0 : max(0, late)
        guard let buffer = Self.buffer(score.sound.left, score.sound.right, score.rate, from: from) else { return }
        voice.stop()
        voice.volume = 1
        voice.scheduleBuffer(buffer, at: nil, options: [], completionCallbackType: atEnd) { [weak self] _ in
            self?.queue.async { if let self, self.turn == mine { self.over() } }
        }
        voice.play(at: late < 0 ? AVAudioTime(hostTime: mach_absolute_time() + AVAudioTime.hostTime(forSeconds: -late)) : nil)
        (isPlaying, isShow) = (true, true)
        Self.say(
            "The show is heard, \(Int(late * 1000)) ms after its first moment, \(wasRunning ? "awake" : "from sleep"), "
                + "its first sound at \(Int(score.begins * 1000)) ms, volume \(Self.volume).")
        Task { @MainActor in began() }
    }
    private static var latency: TimeInterval {
        #if os(iOS)
            AVAudioSession.sharedInstance().outputLatency
        #else
            0
        #endif
    }

    private func start(_ puzzle: FinishGrid, loud: Float, asked: DispatchTime, within: Double) {
        turn += 1
        let mine = turn
        if engine == nil { open() }
        guard let engine, let voice, let files, let buffer = Self.buffer(puzzle, files)
        else {
            Self.say("Silent: the files could not be read.")
            return close()
        }
        let wasRunning = engine.isRunning
        do {
            // What an interruption or another output stopped is started again here.
            try run()
        } catch {
            Self.say("Silent: \(error.localizedDescription)")
            return close()
        }
        let took = Double(DispatchTime.now().uptimeNanoseconds - asked.uptimeNanoseconds) / 1e9
        let start = "\(Int(took * 1000)) ms after the finish, \(wasRunning ? "awake" : "from sleep")"
        guard took <= within else {
            Self.say("Silent: ready \(start), too late.")
            return close()
        }
        Self.say("Played, \(start), volume \(Self.volume).")
        voice.volume = loud
        voice.scheduleBuffer(buffer, at: nil, options: .interrupts, completionCallbackType: .dataPlayedBack) {
            [weak self] _ in
            self?.queue.async { if let self, self.turn == mine { self.close() } }
        }
        voice.play()
        (isPlaying, isShow) = (true, false)
    }

    private func run() throws {
        guard let engine, !engine.isRunning else { return }
        #if os(iOS)
            try AVAudioSession.sharedInstance().setActive(true)
        #endif
        try engine.start()
    }
    private static var volume: String {
        #if os(iOS)
            "\(Int(AVAudioSession.sharedInstance().outputVolume * 100))%"
        #else
            "unknown"
        #endif
    }

    private func fadeOut(in seconds: Double, then: @escaping () -> Void) {
        fadeOut(from: voice?.volume ?? 0, step: 1, in: seconds, turn: turn, then: then)
    }
    private func fadeOut(from loud: Float, step: Int, in seconds: Double, turn: Int, then: @escaping () -> Void) {
        guard self.turn == turn else { return }
        let steps = 12
        guard let voice, isPlaying, step < steps else { return then() }
        voice.volume = loud * Float(steps - step) / Float(steps)
        queue.asyncAfter(deadline: .now() + seconds / Double(steps)) {
            self.fadeOut(from: loud, step: step + 1, in: seconds, turn: turn, then: then)
        }
    }

    private static func buffer(_ puzzle: FinishGrid, _ files: FinishFiles) -> AVAudioPCMBuffer? {
        let piece = FinishPiece.of(puzzle, files)
        return buffer(piece.l, piece.r, files.rate)
    }
    /// From so many seconds in, or nil if nothing is left.
    private static func buffer(_ l: [Float], _ r: [Float], _ rate: Double, from seconds: Double = 0) -> AVAudioPCMBuffer? {
        let from = Int(seconds * rate)
        guard from < l.count, let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2),
            let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(l.count - from)),
            let ears = buffer.floatChannelData
        else { return nil }
        buffer.frameLength = buffer.frameCapacity
        for (ear, side) in [l, r].enumerated() {
            side.withUnsafeBufferPointer { ears[ear].update(from: $0.baseAddress! + from, count: $0.count - from) }
        }
        return buffer
    }

    /// Every file, or nil if one cannot be read: a piece with a note missing is not the piece.
    static func decoded() -> FinishFiles? {
        guard let urls = FinishPiece.urls else { return nil }
        var rate = 0.0
        var sounds: [Int?: FinishStereo] = [:]
        for (note, url) in urls {
            guard let file = try? AVAudioFile(forReading: url),
                let buffer = AVAudioPCMBuffer(
                    pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)),
                (try? file.read(into: buffer)) != nil, buffer.frameLength > 0, let ears = buffer.floatChannelData
            else { return nil }
            func ear(_ side: Int) -> [Float] {
                Array(UnsafeBufferPointer(start: ears[side], count: Int(buffer.frameLength)))
            }
            rate = file.processingFormat.sampleRate
            sounds[note] = FinishStereo(l: ear(0), r: ear(Int(buffer.format.channelCount) - 1))
        }
        guard let chords = sounds.removeValue(forKey: nil) else { return nil }
        return FinishFiles(
            rate: rate, chords: chords,
            notes: Dictionary(uniqueKeysWithValues: sounds.compactMap { note, sound in note.map { ($0, sound) } }))
    }
}
