// The filler and the definitions in JavaScriptCore, inside this process, on a queue of their own. It needs
// no window, so tests and tools use it. In an app the engine has no compiler, and searching is about ninety
// times slower than in WebBeside.
import Foundation
import JavaScriptCore

@MainActor
public final class QueueBeside: BesideDesk {
    public var heard: ((BesideAnswer) -> Void)?
    private let files: StudioFiles
    private let queue = DispatchQueue(label: "studio.beside", qos: .userInitiated)
    private var engine: Engine?
    /// Work that has been handed to the queue and answers on their way back.
    private(set) var underWay = 0

    public init(files: StudioFiles) { self.files = files }

    public func tellFiller(_ text: String) { run { $0.hear(text) } }
    public func lookUp(_ letters: String) { run { $0.look(letters) } }
    public func end() { engine = nil }

    /// A test's own word list, before anything is asked: words and their scores as JSON.
    func loadWords(_ json: String) { run { $0.loadWords(json) } }
    /// A word list that never comes.
    func holdWords() { run { $0.holdWords() } }

    private func run(_ work: @escaping @Sendable (Engine) -> Void) {
        let engine = self.engine ?? start()
        underWay += 1
        queue.async { [weak self] in
            work(engine)
            onMain { self?.underWay -= 1 }
        }
    }
    private func start() -> Engine {
        let made = Engine(files: files, queue: queue)
        made.say = { [weak self, weak made] answer in
            // The engine that said it may have been let go since.
            onMain {
                guard let self, let made, self.engine === made else { return }
                self.heard?(answer)
            }
        }
        made.count = { [weak self] by in onMain { self?.underWay += by } }
        engine = made
        return made
    }

    /// Touched on the queue alone, but for its closures, which are set before the first work.
    private final class Engine: @unchecked Sendable {
        var say: (@Sendable (BesideAnswer) -> Void)?
        var count: (@Sendable (Int) -> Void)?
        private let files: StudioFiles
        private let queue: DispatchQueue
        private var context: JSContext?
        private var isLoaded = false

        init(files: StudioFiles, queue: DispatchQueue) {
            self.files = files
            self.queue = queue
        }

        func hear(_ text: String) {
            let context = running()
            if !isLoaded {
                isLoaded = true
                load(context)
            }
            call("filler", "hear", [text])
        }
        func look(_ letters: String) { call("definitions", "look", [letters]) }
        func loadWords(_ json: String) {
            isLoaded = true
            call("filler", "loadWords", [json])
        }

        func holdWords() { isLoaded = true }

        private func call(_ program: String, _ name: String, _ arguments: [Any]) {
            _ = running().objectForKeyedSubscript(program)?.invokeMethod(name, withArguments: arguments)
        }
        private func load(_ context: JSContext) {
            guard let words = files.words(), let bytes = Self.array(words, context) else {
                return call("filler", "loadFailed", [])
            }
            call("filler", "load", [bytes])
        }
        private static func array(_ data: Data, _ context: JSContext) -> JSValue? {
            let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: max(1, data.count))
            data.copyBytes(to: buffer, count: data.count)
            let made = JSObjectMakeTypedArrayWithBytesNoCopy(
                context.jsGlobalContextRef, kJSTypedArrayTypeUint8Array, buffer, data.count,
                { bytes, _ in bytes?.assumingMemoryBound(to: UInt8.self).deallocate() }, nil, nil)
            return made.map { JSValue(jsValueRef: $0, in: context) }
        }

        /// Once what is running has finished.
        private func soon(_ work: @escaping @Sendable (Engine) -> Void) {
            count?(1)
            queue.async { [self] in
                work(self)
                count?(-1)
            }
        }
        private func running() -> JSContext {
            if let context { return context }
            let made = JSContext()!
            context = made
            made.exceptionHandler = { [weak self] _, _ in self?.say?(.stopped("exception")) }
            // The context keeps these for as long as it lives, and this engine keeps the context.
            let send: @convention(block) (String) -> Void = { [unowned self] in say?(.filler($0)) }
            let answer: @convention(block) (String) -> Void = { [unowned self] in say?(.definition($0)) }
            let elapsed: @convention(block) () -> Double = { ProcessInfo.processInfo.systemUptime * 1000 }
            let later: @convention(block) (JSValue) -> Void = { [unowned self] run in
                nonisolated(unsafe) let run = run
                soon { _ in run.call(withArguments: []) }
            }
            let want: @convention(block) (String) -> Void = { [unowned self] path in
                soon { engine in
                    let text = engine.files.definitions(path).map { String(decoding: $0, as: UTF8.self) }
                    engine.call("definitions", "file", [path, text as Any? ?? NSNull()])
                }
            }
            let given: [(String, Any)] = [
                ("send", send), ("answer", answer), ("elapsed", elapsed), ("later", later), ("want", want),
            ]
            for (name, block) in given { made.setObject(block, forKeyedSubscript: name as NSString) }
            made.evaluateScript(files.program)
            // `const` leaves nothing on the global object, where they are looked for.
            made.evaluateScript(BesideProgram.start + "globalThis.filler = filler; globalThis.definitions = definitions;")
            return made
        }
    }
}

/// In the order they were asked for, which tasks do not promise.
private func onMain(_ run: @escaping @MainActor @Sendable () -> Void) {
    DispatchQueue.main.async { MainActor.assumeIsolated(run) }
}
