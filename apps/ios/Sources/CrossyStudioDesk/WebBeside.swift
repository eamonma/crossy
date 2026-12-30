// The filler and the definitions in a web view's own process, which has WebKit's compiler: on a phone the
// difference between a hundredth of a second and most of one. The view shows nothing. It has to be in a
// window, or the system slows it down.
#if canImport(WebKit)
import Foundation
import WebKit

@MainActor
public final class WebBeside: NSObject, BesideDesk {
    public var heard: ((BesideAnswer) -> Void)?
    /// Put this somewhere in the window. It draws nothing and takes no touches.
    public let view: WKWebView
    private let files: StudioFiles
    private var page = Page.none
    /// Asked before the page could hear, in order.
    private var waiting: [String] = []
    private enum Page { case none, opening, open }

    private static let home = "studio://desk/"

    public init(files: StudioFiles) {
        self.files = files
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let relay = Relay()
        configuration.setURLSchemeHandler(relay, forURLScheme: "studio")
        configuration.userContentController.add(relay, name: "desk")
        view = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: configuration)
        super.init()
        relay.to = self
        view.navigationDelegate = self
        #if os(iOS)
        view.isUserInteractionEnabled = false
        view.accessibilityElementsHidden = true
        #endif
    }

    public func tellFiller(_ text: String) { call("filler.hear", text) }
    public func lookUp(_ letters: String) { call("definitions.look", letters) }
    public func end() {
        page = .none
        waiting = []
        view.stopLoading()
    }

    private func call(_ name: String, _ text: String) {
        // JSON is JavaScript's own way to write a string.
        guard let data = try? JSONEncoder().encode(text) else { return }
        let script = "\(name)(\(String(decoding: data, as: UTF8.self)));0"
        guard page == .open else {
            waiting.append(script)
            return open()
        }
        view.evaluateJavaScript(script)
    }
    private func open() {
        guard page == .none else { return }
        page = .opening
        view.load(URLRequest(url: URL(string: Self.home)!))
    }
    private func stopped(_ how: String) {
        guard page != .none else { return }
        end()
        heard?(.stopped(how))
    }

    /// A timer waits four milliseconds at the least, and a message waits for nothing.
    private static let document = """
        <!doctype html><meta charset="utf-8"><script src="program.js"></script><script>
        const say = (kind) => (text) => webkit.messageHandlers.desk.postMessage([kind, text]);
        const send = say("filler"), answer = say("definition");
        const elapsed = () => performance.now();
        const turns = [], turn = new MessageChannel();
        turn.port1.onmessage = () => turns.shift()();
        const later = (run) => { turns.push(run); turn.port2.postMessage(0); };
        const read = (path) => fetch(path).then((r) => { if (!r.ok) throw r.status; return r; });
        const want = (path) => read("definitions/" + path).then((r) => r.text()).catch(() => null)
          .then((text) => definitions.file(path, text));
        \(BesideProgram.start)
        read("words").then((r) => r.arrayBuffer())
          .then((bytes) => filler.load(new Uint8Array(bytes)), () => filler.loadFailed());
        </script>
        """

    fileprivate func file(_ path: String) -> (Data, kind: String)? {
        switch path {
        case "": return (Data(Self.document.utf8), "text/html")
        case "program.js": return (Data(files.program.utf8), "text/javascript")
        case "words": return files.words().map { ($0, "application/octet-stream") }
        default:
            let folder = "definitions/"
            guard path.hasPrefix(folder) else { return nil }
            return files.definitions(String(path.dropFirst(folder.count))).map { ($0, "application/json") }
        }
    }
    fileprivate func said(_ kind: String, _ text: String) {
        guard page != .none else { return }
        heard?(kind == "filler" ? .filler(text) : .definition(text))
    }
}

extension WebBeside: WKNavigationDelegate {
    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard page == .opening else { return }
        page = .open
        let scripts = waiting
        waiting = []
        for script in scripts { view.evaluateJavaScript(script) }
    }
    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) {
        stopped("navigation")
    }
    public func webView(
        _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error
    ) {
        // A page that was let go before it opened says so too.
        if (error as? URLError)?.code != .cancelled { stopped("navigation") }
    }
    /// The system ends a web view's process when it needs the memory.
    public func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { stopped("process") }
}

/// The configuration keeps its handlers for good, so this keeps nothing.
@MainActor
private final class Relay: NSObject, WKURLSchemeHandler, WKScriptMessageHandler {
    weak var to: WebBeside?

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let found = to?.file(String(url.path.drop { $0 == "/" }))
        let body = found?.0 ?? Data()
        let headers = ["Content-Type": found?.kind ?? "text/plain", "Content-Length": "\(body.count)"]
        guard
            let response = HTTPURLResponse(
                url: url, statusCode: found == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: headers)
        else { return }
        task.didReceive(response)
        task.didReceive(body)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let said = message.body as? [String], said.count == 2 else { return }
        to?.said(said[0], said[1])
    }
}
#endif
