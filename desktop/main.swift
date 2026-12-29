// Personal OS for macOS: one WKWebView window over the same web app the phone uses.
// It loads a remote server (UserDefaults "serverURL") or runs the bundled one on this Mac.
// Test overrides (launch arguments): -serverURL, -localPort, -dataDir, -downloadDir, -dropAfter.
import AppKit
import Network
import UserNotifications
import WebKit

let defaults = UserDefaults.standard
/// The web sends the language chosen in Settings; English until then.
func tx(_ es: String, _ en: String) -> String { defaults.string(forKey: "lang") == "es" ? es : en }
let localPort = defaults.object(forKey: "localPort") == nil ? 48620 : defaults.integer(forKey: "localPort")
let loopback: Set<String> = ["localhost", "127.0.0.1"]

/// https anywhere; plain http only on this computer.
func serverAddress(_ text: String) -> URL? {
    let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard let url = URL(string: s), let host = url.host?.lowercased(), !host.isEmpty, url.user == nil else { return nil }
    switch url.scheme?.lowercased() {
    case "https": return url
    case "http" where loopback.contains(host): return url
    default: return nil
    }
}

func origin(_ scheme: String?, _ host: String?, _ port: Int?) -> String {
    let s = (scheme ?? "").lowercased()
    let p = port.flatMap { $0 == 0 ? nil : $0 } ?? (s == "https" ? 443 : 80)
    return "\(s)://\((host ?? "").lowercased()):\(p)"
}

func origin(_ url: URL) -> String { origin(url.scheme, url.host, url.port) }

/// "#rrggbb" as a number; nil for anything else.
func rgb(_ hex: String?) -> Int? {
    guard let hex, hex.utf8.count == 7, hex.hasPrefix("#"), hex.dropFirst().allSatisfy({ $0.isASCII && $0.isHexDigit }) else { return nil }
    return Int(hex.dropFirst(), radix: 16)
}

/// The background of the web app's theme, or the original one if it isn't known.
func background(_ hex: String?, dark: Bool) -> NSColor {
    let v = rgb(hex) ?? (dark ? 0x0b0b0c : 0xf5f5f4)
    return NSColor(srgbRed: CGFloat(v >> 16) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
}

// MARK: - Bundled server

/// Uses whatever already answers on the local port, otherwise runs Resources/fabian-os and keeps it alive.
@MainActor
final class LocalServer {
    private var child: Process?
    private var stopped = true
    private var delay: TimeInterval = 1
    private var generation = 0

    var running: Bool { child?.isRunning == true }

    func answers() async -> Bool {
        for path in ["api/session", "api/state"] {
            var request = URLRequest(url: URL(string: "http://127.0.0.1:\(localPort)/\(path)")!)
            request.timeoutInterval = 2
            request.cachePolicy = .reloadIgnoringLocalCacheData
            if let (_, response) = try? await URLSession.shared.data(for: request),
               let http = response as? HTTPURLResponse, http.statusCode == 200,
               http.mimeType == "application/json" { return true }
        }
        return false
    }

    /// Returns once something answers, or false after ten seconds.
    func start() async -> Bool {
        stopped = false
        if await answers() { return true }
        if !running { spawn() }
        for _ in 0..<100 where running && !stopped {
            if await answers() { return true }
            try? await Task.sleep(for: .milliseconds(100))
        }
        return await answers()
    }

    private func spawn() {
        guard !stopped, !running, let binary = Bundle.main.url(forResource: "fabian-os", withExtension: nil) else { return }
        // The app was called Fabian OS: a folder with that name keeps being used. Same rule in server/src/db.rs.
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let old = support.appendingPathComponent("Fabian OS")
        let data = defaults.string(forKey: "dataDir").map { URL(fileURLWithPath: $0) }
            ?? (FileManager.default.fileExists(atPath: old.path) ? old : support.appendingPathComponent("Personal OS"))
        try? FileManager.default.createDirectory(at: data, withIntermediateDirectories: true,
                                                 attributes: [.posixPermissions: 0o700])
        var env = ProcessInfo.processInfo.environment
        env["PORT"] = String(localPort)
        env["PORTFOLIO_DATA_DIR"] = data.path
        env["OS_HOST"] = nil  // never cloud mode here
        env["OS_PASSWORD"] = nil
        let process = Process()
        process.executableURL = binary
        process.environment = env
        process.currentDirectoryURL = data
        let started = Date()
        generation += 1
        let mine = generation
        process.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { self?.died(mine, after: Date().timeIntervalSince(started)) }
        }
        do {
            try process.run()
            child = process
        } catch {
            NSLog("could not start the server: \(error)")
        }
    }

    private func died(_ which: Int, after uptime: TimeInterval) {
        guard which == generation, !stopped else { return }
        child = nil
        if uptime > 60 { delay = 1 }
        let wait = delay
        delay = min(delay * 2, 60)
        Task {
            try? await Task.sleep(for: .seconds(wait))
            if !stopped, !(await answers()) { spawn() }
        }
    }

    func stop() {
        stopped = true
        guard let process = child, process.isRunning else { return }
        child = nil
        process.terminate()
        process.waitUntilExit()
    }
}

// MARK: - Error screen

final class ErrorView: NSView {
    private let detail = NSTextField(wrappingLabelWithString: "")

    init(target: AnyObject, retry: Selector, server: Selector) {
        super.init(frame: .zero)
        let title = NSTextField(labelWithString: tx("No se pudo abrir Personal OS", "Couldn't open Personal OS"))
        title.font = .systemFont(ofSize: 17, weight: .semibold)
        detail.alignment = .center
        detail.textColor = .secondaryLabelColor
        let button = NSButton(title: tx("Reintentar", "Try again"), target: target, action: retry)
        button.keyEquivalent = "\r"
        let other = NSButton(title: tx("Servidor...", "Server..."), target: target, action: server)
        other.isBordered = false
        other.contentTintColor = .secondaryLabelColor
        let stack = NSStackView(views: [title, detail, button, other])
        stack.orientation = .vertical
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            detail.widthAnchor.constraint(lessThanOrEqualToConstant: 320),
        ])
    }

    required init?(coder: NSCoder) { nil }

    func show(_ message: String) {
        detail.stringValue = message
        isHidden = false
    }

    override var mouseDownCanMoveWindow: Bool { true }
}

// MARK: - App

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate,
    WKDownloadDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply,
    @preconcurrency UNUserNotificationCenterDelegate
{
    private var window: NSWindow!
    private var webView: WKWebView?
    private var errorView: ErrorView!
    private let server = LocalServer()
    private let monitor = NWPathMonitor()
    private var online = true
    private var base: URL?
    private var lastURL: URL?
    private var pendingPath: String?
    private var dropTimer: Timer?
    private var retryTimer: Timer?
    private var retryDelay: TimeInterval = 2
    private var connecting = 0
    private var lastMouseDown: NSEvent?
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var termSource: DispatchSourceSignal?

    private var remote: URL? { defaults.string(forKey: "serverURL").flatMap(serverAddress) }

    private var pageColor: NSColor { background(defaults.string(forKey: "background"), dark: dark) }
    private var dark: Bool {
        defaults.object(forKey: "dark") == nil
            ? NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            : defaults.bool(forKey: "dark")
    }

    // MARK: Lifecycle

    func applicationWillFinishLaunching(_ notification: Notification) {
        UNUserNotificationCenter.current().delegate = self
        NSWindow.allowsAutomaticWindowTabbing = false
        buildMenu()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 880),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = "Personal OS"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 380, height: 560)
        window.collectionBehavior = .fullScreenPrimary
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("main")

        errorView = ErrorView(target: self, retry: #selector(retry), server: #selector(chooseServer))
        errorView.frame = window.contentView!.bounds
        errorView.autoresizingMask = [.width, .height]
        errorView.isHidden = true
        window.contentView!.addSubview(errorView)
        applyTheme()
        window.makeKeyAndOrderFront(nil)

        NSEvent.addLocalMonitorForEvents(matching: .leftMouseDown) { [weak self] event in
            self?.lastMouseDown = event
            return event
        }
        // `kill` should also stop the child server.
        signal(SIGTERM, SIG_IGN)
        termSource = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
        termSource?.setEventHandler { [server] in
            MainActor.assumeIsolated { server.stop() }  // not NSApp.terminate: an open sheet would refuse it
            exit(0)
        }
        termSource?.resume()

        monitor.pathUpdateHandler = { [weak self] path in
            let now = path.status == .satisfied
            DispatchQueue.main.async { self?.network(now) }
        }
        monitor.start(queue: .global(qos: .utility))
        connect()
    }

    func applicationWillTerminate(_ notification: Notification) {
        server.stop()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showWindow()
        return false
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        // A server we did not start may have gone away while we were in the background.
        guard remote == nil, base != nil, !server.running else { return }
        Task {
            if !(await server.answers()), remote == nil { _ = await server.start() }
        }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender.styleMask.contains(.fullScreen) {
            // Hiding a full screen window leaves an empty space behind.
            NotificationCenter.default.addObserver(self, selector: #selector(hideAfterFullScreen),
                                                   name: NSWindow.didExitFullScreenNotification, object: sender)
            sender.toggleFullScreen(nil)
        } else {
            NSApp.hide(nil)
        }
        return false
    }

    @objc private func hideAfterFullScreen() {
        NotificationCenter.default.removeObserver(self, name: NSWindow.didExitFullScreenNotification, object: window)
        NSApp.hide(nil)
    }

    func applicationDidHide(_ notification: Notification) {
        dropTimer?.invalidate()
        let seconds = defaults.object(forKey: "dropAfter") == nil ? 600 : defaults.double(forKey: "dropAfter")
        dropTimer = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.dropWebView() }
        }
        dropTimer?.tolerance = seconds / 10
    }

    func applicationDidUnhide(_ notification: Notification) {
        dropTimer?.invalidate()
        if !errorView.isHidden { return retry() }  // the retry timer does not run while hidden
        if webView == nil, let url = lastURL ?? base { load(url) }
    }

    private func showWindow() {
        NSApp.unhide(nil)
        window.deminiaturize(nil)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    // MARK: Connecting

    private func connect() {
        retryTimer?.invalidate()
        connecting += 1
        let attempt = connecting
        if let url = remote {
            server.stop()
            base = url
            load(sameOrigin(lastURL) ?? url)
            return
        }
        let url = URL(string: "http://localhost:\(localPort)/")!
        base = url
        Task {
            let up = await server.start()
            guard attempt == connecting else { return }
            if up {
                load(sameOrigin(lastURL) ?? url)
            } else {
                fail(tx("El servidor de esta Mac no responde.", "This Mac's server isn't responding."))
            }
        }
    }

    private func sameOrigin(_ url: URL?) -> URL? {
        guard let url, let base, origin(url) == origin(base) else { return nil }
        return url
    }

    private func load(_ url: URL) {
        var target = url
        if let path = pendingPath, let base, let next = URL(string: path, relativeTo: base)?.absoluteURL,
           origin(next) == origin(base) {
            target = next
        }
        pendingPath = nil
        lastURL = target
        // The error screen, if up, stays until the new page arrives.
        makeWebView().load(URLRequest(url: target))
    }

    /// Only when there is nothing to show: a page already on screen (say, offline) is left alone.
    private func fail(_ message: String) {
        if let webView, !webView.isHidden { return NSSound.beep() }
        errorView.show(message)
        retryTimer?.invalidate()
        retryTimer = Timer.scheduledTimer(withTimeInterval: retryDelay, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated {
                // While hidden there is nobody to show it to; the network monitor still retries.
                if self?.errorView.isHidden == false, !NSApp.isHidden { self?.connect() }
            }
        }
        retryDelay = min(retryDelay * 2, 60)
    }

    @objc private func retry() {
        retryDelay = 2
        connect()
    }

    private func network(_ now: Bool) {
        defer { online = now }
        if now, !online, !errorView.isHidden { retry() }
    }

    // MARK: Web view

    private func makeWebView() -> WKWebView {
        if let webView { return webView }
        let configuration = WKWebViewConfiguration()
        // WebKit only offers service workers on app-bound domains (WKAppBoundDomains in Info.plist).
        // A server outside that list still works, just without them.
        let bound = Bundle.main.object(forInfoDictionaryKey: "WKAppBoundDomains") as? [String] ?? []
        configuration.limitsNavigationsToAppBoundDomains = bound.contains(base?.host?.lowercased() ?? "")
        configuration.preferences.isElementFullscreenEnabled = true
        configuration.applicationNameForUserAgent = "PersonalOS/1.0"

        let controller = configuration.userContentController
        controller.addUserScript(WKUserScript(source: "document.documentElement.classList.add(\"mac-app\")",
                                              injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // Window dragging lives in its own JavaScript world, out of the page's reach.
        let shell = WKContentWorld.world(name: "shell")
        controller.add(self, contentWorld: shell, name: "shell")
        controller.addUserScript(WKUserScript(source: """
            addEventListener("mousedown", e => {
              const t = e.target instanceof Element ? e.target : e.target.parentElement;
              if (e.button !== 0 || !t || t.closest("a,button,input,select,textarea,label,summary,video,audio," +
                "[role=button],[role=tab],[role=menuitem],[role=slider],[contenteditable],[draggable=true],.no-drag")) return;
              const drag = !!t.closest(".drag");
              if (!drag && e.clientY > 60) return;
              if (drag || e.clientY < 28) e.preventDefault();
              webkit.messageHandlers.shell.postMessage({ drag, clicks: e.detail });
            }, true);
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: shell))
        controller.addScriptMessageHandler(self, contentWorld: .page, name: "os")

        let view = WKWebView(frame: window.contentView!.bounds, configuration: configuration)
        view.autoresizingMask = [.width, .height]
        view.navigationDelegate = self
        view.uiDelegate = self
        view.underPageBackgroundColor = pageColor
        view.pageZoom = defaults.object(forKey: "zoom") == nil ? 1 : defaults.double(forKey: "zoom")
        view.isHidden = true  // until there is something to paint, so there is no white flash
        window.contentView!.addSubview(view, positioned: .below, relativeTo: errorView)
        webView = view
        return view
    }

    private func dropWebView() {
        guard let view = webView, NSApp.isHidden else { return }
        lastURL = sameOrigin(view.url) ?? lastURL
        view.stopLoading()
        view.configuration.userContentController.removeAllScriptMessageHandlers()
        view.navigationDelegate = nil
        view.uiDelegate = nil
        view.removeFromSuperview()
        webView = nil
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        webView.isHidden = false
        errorView.isHidden = true
        window.makeFirstResponder(webView)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        retryDelay = 2
        retryTimer?.invalidate()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loadFailed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        loadFailed(error)
    }

    private func loadFailed(_ error: Error) {
        let e = error as NSError
        // Cancelled, or turned into a download.
        if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled { return }
        if e.domain == "WebKitErrorDomain" && e.code == 102 { return }
        fail(tx("Revisa tu conexión y que el servidor esté encendido.", "Check your connection and that the server is on."))
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    private func openOutside(_ url: URL) {
        if ["http", "https", "mailto", "tel"].contains(url.scheme?.lowercased() ?? "") {
            NSWorkspace.shared.open(url)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void)
    {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        let own = base.map { origin($0) == origin(url) } ?? false
        let web = ["http", "https", "mailto", "tel"].contains(url.scheme?.lowercased() ?? "")
        if action.targetFrame == nil {  // target=_blank; our own pages (a backup, say) stay here
            if own { webView.load(action.request) } else { openOutside(url) }
            return decisionHandler(.cancel)
        }
        if action.targetFrame?.isMainFrame == true, web, !own {
            openOutside(url)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void)
    {
        let http = response.response as? HTTPURLResponse
        let attachment = http?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") == true
        if attachment || !response.canShowMIMEType { return decisionHandler(.download) }
        if response.isForMainFrame, let status = http?.statusCode, (502...504).contains(status) {
            decisionHandler(.cancel)
            return fail(tx("El servidor no está disponible (\(status)).", "The server is unavailable (\(status))."))
        }
        decisionHandler(.allow)
    }

    // MARK: Downloads

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping @MainActor (URL?) -> Void)
    {
        let folder = defaults.string(forKey: "downloadDir").map { URL(fileURLWithPath: $0) }
            ?? FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let name = (suggestedFilename as NSString).lastPathComponent
        let stem = (name as NSString).deletingPathExtension
        let ext = (name as NSString).pathExtension
        var file = folder.appendingPathComponent(name)
        var n = 2
        while FileManager.default.fileExists(atPath: file.path) {
            file = folder.appendingPathComponent(ext.isEmpty ? "\(stem) \(n)" : "\(stem) \(n).\(ext)")
            n += 1
        }
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        // Bounces the Downloads stack in the Dock.
        DistributedNotificationCenter.default().post(name: .init("com.apple.DownloadFileFinished"), object: file.path)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads[ObjectIdentifier(download)] = nil
        let alert = NSAlert()
        alert.messageText = tx("No se pudo descargar el archivo", "Couldn't download the file")
        alert.informativeText = error.localizedDescription
        alert.beginSheetModal(for: window)
    }

    // MARK: JavaScript dialogs and file inputs

    private func dialog(_ message: String, cancel: Bool, field: NSTextField? = nil, done: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: tx("Aceptar", "OK"))
        if cancel { alert.addButton(withTitle: tx("Cancelar", "Cancel")).keyEquivalent = "\u{1b}" }
        alert.accessoryView = field
        alert.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn) }
        if let field { alert.window.makeFirstResponder(field) }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void)
    {
        dialog(message, cancel: false) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void)
    {
        dialog(message, cancel: true, done: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void)
    {
        let field = NSTextField(string: defaultText ?? "")
        field.frame = NSRect(x: 0, y: 0, width: 260, height: 24)
        dialog(prompt, cancel: true, field: field) { completionHandler($0 ? field.stringValue : nil) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void)
    {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // MARK: Bridge

    /// Window dragging (the "shell" world).
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any],
              let event = lastMouseDown, NSEvent.pressedMouseButtons & 1 == 1 || (body["clicks"] as? Int) == 2,
              let height = window.contentView?.bounds.height
        else { return }
        let inStrip = height - event.locationInWindow.y <= 28
        guard inStrip || body["drag"] as? Bool == true else { return }
        if body["clicks"] as? Int == 2 {
            switch defaults.string(forKey: "AppleActionOnDoubleClick") {
            case "Minimize": window.performMiniaturize(nil)
            case "None": break
            default: window.performZoom(nil)
            }
        } else {
            window.performDrag(with: event)
        }
    }

    /// The page's `os` handler.
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor (Any?, String?) -> Void)
    {
        let from = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, let base,
              origin(from.protocol, from.host, from.port) == origin(base)
        else { return replyHandler(nil, "forbidden") }
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else {
            return replyHandler(nil, "bad message")
        }
        switch type {
        case "reminders":
            schedule(body["items"] as? [[String: Any]] ?? [])
        case "badge":
            let count = (body["count"] as? NSNumber)?.intValue ?? 0
            NSApp.dockTile.badgeLabel = count > 0 ? String(count) : nil
        case "theme":
            defaults.set(body["dark"] as? Bool ?? false, forKey: "dark")
            // Older web apps don't send the color.
            let color = body["background"] as? String
            defaults.set(rgb(color) == nil ? nil : color, forKey: "background")
            applyTheme()
        case "lang":
            guard let lang = body["lang"] as? String, ["en", "es"].contains(lang) else { return replyHandler(nil, "bad message") }
            if lang != defaults.string(forKey: "lang") {
                defaults.set(lang, forKey: "lang")
                defaults.set([lang], forKey: "AppleLanguages")  // system panels, from the next launch
                buildMenu()
            }
        case "notifyPermission":
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                DispatchQueue.main.async { replyHandler(granted ? "granted" : "denied", nil) }
            }
            return
        default:
            return replyHandler(nil, "unknown type")
        }
        replyHandler(true, nil)
    }

    private func applyTheme() {
        if defaults.object(forKey: "dark") != nil {
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        }
        window.backgroundColor = pageColor
        webView?.underPageBackgroundColor = pageColor
    }

    // MARK: Notifications

    private func schedule(_ items: [[String: Any]]) {
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        let now = Date().timeIntervalSince1970
        let upcoming = items
            .compactMap { item -> (at: Double, item: [String: Any])? in
                guard let ms = (item["at"] as? NSNumber)?.doubleValue, ms / 1000 > now + 1 else { return nil }
                return (ms / 1000, item)
            }
            .sorted { $0.at < $1.at }
            .prefix(60)  // the system keeps at most 64
        for (at, item) in upcoming {
            let content = UNMutableNotificationContent()
            content.title = item["title"] as? String ?? "Personal OS"
            content.body = item["body"] as? String ?? ""
            content.sound = .default
            content.userInfo = ["url": item["url"] as? String ?? "/"]
            let date = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second, .timeZone],
                                                       from: Date(timeIntervalSince1970: at))
            let trigger = UNCalendarNotificationTrigger(dateMatching: date, repeats: false)
            let id = "\(item["tag"] as? String ?? "")|\(Int(at))"
            center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void)
    {
        completionHandler([.banner, .list, .sound])
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void)
    {
        let path = response.notification.request.content.userInfo["url"] as? String
        completionHandler()
        DispatchQueue.main.async { MainActor.assumeIsolated { self.open(path) } }
    }

    private func open(_ path: String?) {
        pendingPath = path
        // At launch the window does not exist yet; connect() picks the path up.
        guard window != nil else { return }
        let hadView = webView != nil
        showWindow()  // unhiding recreates a dropped web view, which consumes the path
        if let base, pendingPath != nil, hadView, errorView.isHidden { load(webView?.url ?? base) }
    }

    // MARK: Server sheet

    private var serverField = NSTextField()
    private var radios: [NSButton] = []

    @objc private func chooseServer() { serverSheet(text: defaults.string(forKey: "serverURL") ?? "", error: nil) }

    private func serverSheet(text: String, error: String?) {
        showWindow()
        guard window.attachedSheet == nil else { return }
        let alert = NSAlert()
        alert.messageText = tx("Servidor", "Server")
        alert.informativeText = error ?? tx("Dónde viven tus datos.", "Where your data lives.")
        let here = NSButton(radioButtonWithTitle: tx("Esta Mac", "This Mac"), target: self, action: #selector(picked))
        let there = NSButton(radioButtonWithTitle: tx("Otro servidor (https)", "Another server (https)"), target: self, action: #selector(picked))
        radios = [here, there]
        serverField = NSTextField(string: text)
        serverField.placeholderString = "https://os.example.com"
        serverField.lineBreakMode = .byTruncatingTail
        (text.isEmpty ? here : there).state = .on
        serverField.isEnabled = !text.isEmpty
        let box = NSView(frame: NSRect(x: 0, y: 0, width: 300, height: 78))
        here.frame = NSRect(x: 0, y: 56, width: 300, height: 20)
        there.frame = NSRect(x: 0, y: 32, width: 300, height: 20)
        serverField.frame = NSRect(x: 0, y: 0, width: 300, height: 24)
        [here, there, serverField].forEach(box.addSubview)
        alert.accessoryView = box
        alert.addButton(withTitle: tx("Guardar", "Save"))
        alert.addButton(withTitle: tx("Cancelar", "Cancel")).keyEquivalent = "\u{1b}"
        alert.beginSheetModal(for: window) { [weak self] response in
            guard let self, response == .alertFirstButtonReturn else { return }
            let typed = serverField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if here.state == .on {
                use(server: nil)
            } else if let url = serverAddress(typed.contains("://") ? typed : "https://" + typed) {
                use(server: url)
            } else {
                DispatchQueue.main.async { self.serverSheet(text: typed, error: tx("Escribe una dirección https válida.", "Enter a valid https address.")) }
            }
        }
    }

    @objc private func picked(_ sender: NSButton) {
        serverField.isEnabled = sender == radios.last
        if serverField.isEnabled { serverField.window?.makeFirstResponder(serverField) }
    }

    private func use(server url: URL?) {
        if let url { defaults.set(url.absoluteString, forKey: "serverURL") } else { defaults.removeObject(forKey: "serverURL") }
        // Nothing from the previous server should linger.
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
        NSApp.dockTile.badgeLabel = nil
        lastURL = nil
        dropDown()
        retry()
    }

    /// A new web view, because app-bound limits are fixed per configuration.
    private func dropDown() {
        errorView.isHidden = true
        webView?.stopLoading()
        webView?.configuration.userContentController.removeAllScriptMessageHandlers()
        webView?.removeFromSuperview()
        webView = nil
    }

    // MARK: Menu

    @objc private func reload() {
        if !errorView.isHidden { return retry() }
        if let webView { webView.reload() }
    }

    private func zoom(_ value: Double) {
        let zoom = min(max(value, 0.5), 2)
        defaults.set(zoom, forKey: "zoom")
        webView?.pageZoom = zoom
    }

    @objc private func zoomIn() { zoom((webView?.pageZoom ?? 1) + 0.1) }
    @objc private func zoomOut() { zoom((webView?.pageZoom ?? 1) - 0.1) }
    @objc private func zoomReset() { zoom(1) }

    private func buildMenu() {
        let main = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let menu = NSMenu(title: title)
            items.forEach(menu.addItem)
            let holder = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            holder.submenu = menu
            main.addItem(holder)
            return menu
        }
        func item(_ title: String, _ action: Selector, _ key: String = "",
                  _ modifiers: NSEvent.ModifierFlags = .command, own: Bool = false) -> NSMenuItem
        {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.keyEquivalentModifierMask = modifiers
            if own { item.target = self }
            return item
        }
        _ = menu("Personal OS", [
            item(tx("Acerca de Personal OS", "About Personal OS"), #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            item(tx("Servidor...", "Server..."), #selector(chooseServer), ",", own: true),
            .separator(),
            item(tx("Ocultar Personal OS", "Hide Personal OS"), #selector(NSApplication.hide(_:)), "h"),
            item(tx("Ocultar otros", "Hide Others"), #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item(tx("Mostrar todo", "Show All"), #selector(NSApplication.unhideAllApplications(_:))),
            .separator(),
            item(tx("Salir de Personal OS", "Quit Personal OS"), #selector(NSApplication.terminate(_:)), "q"),
        ])
        _ = menu(tx("Edición", "Edit"), [
            item(tx("Deshacer", "Undo"), Selector(("undo:")), "z"),
            item(tx("Rehacer", "Redo"), Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item(tx("Cortar", "Cut"), #selector(NSText.cut(_:)), "x"),
            item(tx("Copiar", "Copy"), #selector(NSText.copy(_:)), "c"),
            item(tx("Pegar", "Paste"), #selector(NSText.paste(_:)), "v"),
            item(tx("Pegar con el mismo estilo", "Paste and Match Style"), #selector(NSTextView.pasteAsPlainText(_:)), "v", [.command, .option, .shift]),
            item(tx("Seleccionar todo", "Select All"), #selector(NSText.selectAll(_:)), "a"),
        ])
        let bigger = item(tx("Acercar", "Zoom In"), #selector(zoomIn), "+", own: true)
        let unshifted = item(tx("Acercar", "Zoom In"), #selector(zoomIn), "=", own: true)  // cmd+= without shift
        unshifted.isHidden = true
        unshifted.allowsKeyEquivalentWhenHidden = true
        _ = menu(tx("Visualización", "View"), [
            item(tx("Recargar", "Reload"), #selector(reload), "r", own: true),
            .separator(),
            bigger, unshifted,
            item(tx("Alejar", "Zoom Out"), #selector(zoomOut), "-", own: true),
            item(tx("Tamaño real", "Actual Size"), #selector(zoomReset), "0", own: true),
            .separator(),
            item(tx("Pantalla completa", "Full Screen"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ])
        NSApp.windowsMenu = menu(tx("Ventana", "Window"), [
            item(tx("Minimizar", "Minimize"), #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Zoom", #selector(NSWindow.performZoom(_:))),
            item(tx("Cerrar", "Close"), #selector(NSWindow.performClose(_:)), "w"),
        ])
        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = MainActor.assumeIsolated { AppDelegate() }
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
