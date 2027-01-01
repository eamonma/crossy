// Plays the piece of a finish. It is silent with the device's silent setting, and stops nobody's music
// (FloorSpeaker does the same). Everything here is on a queue of its own, away from what draws the finish.
//
// A room being solved has the files read and the engine prepared but not running. The finish has only to start it.
// Where that takes too long, or cannot be done, the finish is silent: a finish that is heard late is worse.

import AVFAudio
import CrossyFinishSound
import Foundation
import os

final class FinishSpeaker: FinishPlaying, @unchecked Sendable {
    // @unchecked: everything that changes is used on `queue` alone.

    /// A few frames, in seconds. Past this a finish has begun without its sound.
    static let late = 0.05
    /// How long a hand takes to quieten it.
    private static let fade = 0.25
    private static let log = Logger(subsystem: "crossy", category: "finish-sound")

    private let queue = DispatchQueue(label: "crossy.finish-sound", qos: .userInteractive)
    private var files: FinishFiles?
    private var engine: AVAudioEngine?
    private var voice: AVAudioPlayerNode?
    private var isPlaying = false
    private var outputs: (any NSObjectProtocol)?
    /// Counts what was asked for, so an end that comes late is known to be another piece's.
    private var turn = 0

    init() {}

    func ready() {
        queue.async {
            self.turn += 1
            self.open()
        }
    }

    func play(_ puzzle: FinishGrid, loud: Float, within: Double) {
        let asked = DispatchTime.now()
        queue.async { self.start(puzzle, loud: loud, asked: asked, within: within) }
    }

    func stop() {
        queue.async {
            self.turn += 1
            self.fadeOut(from: self.voice?.volume ?? 0, step: 1, turn: self.turn)
        }
    }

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
        if !isOver { open() }
    }

    private func close() {
        outputs.map(NotificationCenter.default.removeObserver)
        outputs = nil
        isPlaying = false
        engine?.stop()
        (engine, voice, files) = (nil, nil, nil)
    }

    private func start(_ puzzle: FinishGrid, loud: Float, asked: DispatchTime, within: Double) {
        turn += 1
        let mine = turn
        if engine == nil { open() }
        guard let engine, let voice, let files, let buffer = Self.buffer(FinishPiece.of(puzzle, files), files.rate)
        else { return close() }
        do {
            // What an interruption or another output stopped is started again here.
            #if os(iOS)
                try AVAudioSession.sharedInstance().setActive(true)
            #endif
            try engine.start()
        } catch {
            Self.log.info("silent: \(error.localizedDescription, privacy: .public)")
            return close()
        }
        let took = Double(DispatchTime.now().uptimeNanoseconds - asked.uptimeNanoseconds) / 1e9
        Self.log.info("ready \(Int(took * 1000)) ms after the finish")
        guard took <= within else { return close() }
        voice.volume = loud
        voice.scheduleBuffer(buffer, at: nil, options: .interrupts, completionCallbackType: .dataPlayedBack) {
            [weak self] _ in
            self?.queue.async { if let self, self.turn == mine { self.close() } }
        }
        voice.play()
        isPlaying = true
    }

    private func fadeOut(from loud: Float, step: Int, turn: Int) {
        guard self.turn == turn else { return }
        let steps = 12
        guard let voice, isPlaying, step < steps else { return close() }
        voice.volume = loud * Float(steps - step) / Float(steps)
        queue.asyncAfter(deadline: .now() + Self.fade / Double(steps)) {
            self.fadeOut(from: loud, step: step + 1, turn: turn)
        }
    }

    private static func buffer(_ sound: FinishStereo, _ rate: Double) -> AVAudioPCMBuffer? {
        guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2),
            let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(sound.l.count)),
            let ears = buffer.floatChannelData
        else { return nil }
        buffer.frameLength = buffer.frameCapacity
        for (ear, from) in [sound.l, sound.r].enumerated() {
            from.withUnsafeBufferPointer { ears[ear].update(from: $0.baseAddress!, count: $0.count) }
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
