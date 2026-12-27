// Plays the floor's sound (FloorSounds). It is silent with the phone's ringer switch, and stops nobody's music.
// Nothing of it exists until somebody has asked for sound.

#if os(iOS)
    import AVFAudio
    import CrossyFloor

    @MainActor
    final class FloorSpeaker {
        /// Whether there is sound on this phone. Off until asked for.
        static let key = "crews.floor.sound"
        private(set) var sounds = FloorSounds(isOn: UserDefaults.standard.bool(forKey: key))
        private var engine: AVAudioEngine?
        private var voices: [AVAudioPlayerNode] = []
        private var next = 0
        private var waves: [FloorSounds.Kind: [AVAudioPCMBuffer]] = [:]
        private static let most = 14

        /// From a touch. What an interruption stopped is started again here.
        func wake() {
            guard sounds.isOn else { return }
            make()
            guard let engine, !engine.isRunning else { return }
            try? AVAudioSession.sharedInstance().setCategory(.ambient)
            try? AVAudioSession.sharedInstance().setActive(true)
            try? engine.start()
        }
        func close() {
            engine?.stop()
            engine = nil
            voices = []
        }
        /// The bell on the table rings, or is laid down.
        func set(_ on: Bool, at time: Double) {
            if !on { play(sounds.hear(.stuck, note: 0, at: time)) }
            sounds.isOn = on
            UserDefaults.standard.set(on, forKey: Self.key)
            guard on else { return }
            wake()
            play(sounds.ring(at: time))
        }
        func hear(_ told: FloorTold, note: Int, at time: Double) { play(sounds.hear(told, note: note, at: time)) }
        func square(of person: Int, at time: Double) { play(sounds.square(of: person, at: time)) }

        private func make() {
            guard engine == nil, let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1) else { return }
            let engine = AVAudioEngine()
            voices = (0..<Self.most).map { _ in AVAudioPlayerNode() }
            for voice in voices {
                engine.attach(voice)
                engine.connect(voice, to: engine.mainMixerNode, format: format)
            }
            engine.mainMixerNode.outputVolume = 0.34
            self.engine = engine
            guard waves.isEmpty else { return }
            Task {
                let made = await Task.detached {
                    FloorSounds.Kind.allCases.map { kind in (kind, (0..<kind.notes).map { kind.wave($0, rate: 44_100) }) }
                }.value
                for (kind, notes) in made {
                    waves[kind] = notes.compactMap { wave in
                        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(wave.count))
                        buffer?.frameLength = AVAudioFrameCount(wave.count)
                        wave.withUnsafeBufferPointer { from in
                            if let to = buffer?.floatChannelData?[0], let base = from.baseAddress {
                                to.update(from: base, count: wave.count)
                            }
                        }
                        return buffer
                    }
                }
            }
        }
        private func play(_ note: FloorSounds.Note?) {
            guard let note, let engine, engine.isRunning, let buffer = waves[note.kind]?[note.note] else { return }
            next = (next + 1) % voices.count
            let voice = voices[next]
            voice.volume = note.loud
            voice.scheduleBuffer(buffer, at: nil, options: .interrupts)
            voice.play()
        }
    }
#endif
