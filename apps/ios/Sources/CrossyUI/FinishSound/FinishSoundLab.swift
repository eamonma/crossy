// What the finish sound did, and a way to hear it now, for the lab (Debug only).

#if DEBUG
    import CrossyFinishSound

    public enum FinishSoundLab {
        private static let speaker = FinishSpeaker()
        /// What came of the last finish on this device, in a line.
        public static var said: String { FinishSpeaker.said.withLock { $0 } }
        /// The piece of a puzzle with no black square, at once.
        public static func play() {
            speaker.play(FinishGrid(cols: 5, rows: 5, blocks: []), loud: 1, within: 5)
        }
    }
#endif
