// ArteryStandaloneRunner.swift — Native macOS Universal Standalone Game Shell for Artery & Static Web Games
// Serves embedded `Contents/Resources/site/` over an in-process 127.0.0.1 loopback socket (W3C Secure Context
// for WebGL2, Bloodlang WebAssembly, Pointer Lock, Gamepad API & WebAudio), persists `localStorage` durably
// to `~/Library/Application Support/Artery/<slug>/localStorage.json`, unlocks frame-0 console boot audio,
// and eliminates accidental `Cmd+W` / `Cmd+R` browser tab closure during active WASD gameplay.

import Cocoa
import WebKit
import Network

struct ArteryAppConfig: Decodable {
    let title: String
    let slug: String
    let version: String
    let width: Int
    let height: Int
    let port: UInt16
}

final class LoopbackStaticServer {
    let siteRoot: URL
    private var listener: NWListener?
    private(set) var boundPort: UInt16 = 0
    private let queue = DispatchQueue(label: "ai.wynter.artery.loopback", qos: .userInteractive)

    init(siteRoot: URL) {
        self.siteRoot = siteRoot.standardizedFileURL
    }

    func start(preferredPort: UInt16, ready: @escaping (UInt16) -> Void) {
        let tryBind: (UInt16) -> Void = { [weak self] port in
            guard let self = self else { return }
            let params = NWParameters.tcp
            params.allowLocalEndpointReuse = true
            if let endpointPort = NWEndpoint.Port(rawValue: port), port > 0 {
                params.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: endpointPort)
            }
            do {
                let l = try NWListener(using: params)
                l.stateUpdateHandler = { [weak self] state in
                    guard let self = self else { return }
                    switch state {
                    case .ready:
                        let actual = l.port?.rawValue ?? port
                        self.boundPort = actual
                        DispatchQueue.main.async { ready(actual) }
                    case .failed:
                        l.cancel()
                        if port != 0 {
                            let fallback = try? NWListener(using: NWParameters.tcp)
                            fallback?.newConnectionHandler = { [weak self = self] conn in self?.handle(conn) }
                            fallback?.stateUpdateHandler = { [weak self = self] st in
                                if case .ready = st, let p = fallback?.port?.rawValue {
                                    self?.listener = fallback
                                    self?.boundPort = p
                                    DispatchQueue.main.async { ready(p) }
                                }
                            }
                            fallback?.start(queue: self.queue)
                        }
                    default:
                        break
                    }
                }
                l.newConnectionHandler = { [weak self] conn in
                    self?.handle(conn)
                }
                self.listener = l
                l.start(queue: self.queue)
            } catch {
                if port != 0 {
                    self.start(preferredPort: 0, ready: ready)
                }
            }
        }
        tryBind(preferredPort)
    }

    private func handle(_ conn: NWConnection) {
        conn.start(queue: queue)
        conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, _, _ in
            guard let self = self,
                  let data = data,
                  let req = String(data: data, encoding: .utf8),
                  let firstLine = req.split(separator: "\r\n", maxSplits: 1).first else {
                conn.cancel()
                return
            }
            let parts = firstLine.split(separator: " ")
            let method = parts.count > 0 ? String(parts[0]) : "GET"
            let rawTarget = parts.count > 1 ? String(parts[1]) : "/"
            let cleanPath = rawTarget.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
            let decoded = cleanPath.removingPercentEncoding ?? cleanPath

            let response = self.buildResponse(method: method, urlPath: decoded)
            conn.send(content: response, completion: .contentProcessed { _ in
                conn.cancel()
            })
        }
    }

    private func mimeType(for ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs":   return "text/javascript; charset=utf-8"
        case "css":         return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json; charset=utf-8"
        case "wasm":        return "application/wasm"
        case "glb":         return "model/gltf-binary"
        case "png":         return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp":        return "image/webp"
        case "svg":         return "image/svg+xml"
        case "ico":         return "image/x-icon"
        case "webm":        return "audio/webm"
        case "mp3":         return "audio/mpeg"
        case "ogg":         return "audio/ogg"
        case "wav":         return "audio/wav"
        case "mp4":         return "video/mp4"
        case "woff2":       return "font/woff2"
        default:            return "application/octet-stream"
        }
    }

    private func resolveFile(_ urlPath: String) -> URL? {
        var rel = urlPath
        while rel.hasPrefix("/") { rel.removeFirst() }
        if rel.isEmpty { rel = "index.html" }

        let candidate = siteRoot.appendingPathComponent(rel).standardizedFileURL
        guard candidate.path.hasPrefix(siteRoot.path) else { return nil }

        var isDir: ObjCBool = false
        if FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDir) {
            if isDir.boolValue {
                let idx = candidate.appendingPathComponent("index.html")
                if FileManager.default.fileExists(atPath: idx.path) { return idx }
            } else {
                return candidate
            }
        }
        let htmlFallback = siteRoot.appendingPathComponent(rel + ".html").standardizedFileURL
        if htmlFallback.path.hasPrefix(siteRoot.path), FileManager.default.fileExists(atPath: htmlFallback.path) {
            return htmlFallback
        }
        let spa404 = siteRoot.appendingPathComponent("404.html")
        if FileManager.default.fileExists(atPath: spa404.path) { return spa404 }
        return nil
    }

    private func buildResponse(method: String, urlPath: String) -> Data {
        guard let fileURL = resolveFile(urlPath),
              let body = try? Data(contentsOf: fileURL) else {
            let msg = Data("Not Found".utf8)
            let hdr = "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: \(msg.count)\r\nConnection: close\r\n\r\n"
            var out = Data(hdr.utf8)
            if method != "HEAD" { out.append(msg) }
            return out
        }
        let mime = mimeType(for: fileURL.pathExtension)
        let hdr = [
            "HTTP/1.1 200 OK",
            "Content-Type: \(mime)",
            "Content-Length: \(body.count)",
            "Access-Control-Allow-Origin: *",
            "Cache-Control: no-cache",
            "Connection: close",
            "\r\n"
        ].joined(separator: "\r\n")
        var out = Data(hdr.utf8)
        if method != "HEAD" { out.append(body) }
        return out
    }
}

final class ArterySaveBridge: NSObject, WKScriptMessageHandler {
    let saveFileURL: URL

    init(slug: String) {
        let appSup = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let dir = appSup.appendingPathComponent("Artery", isDirectory: true)
            .appendingPathComponent(slug, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        self.saveFileURL = dir.appendingPathComponent("localStorage.json")
        super.init()
    }

    func loadInitialJson() -> String {
        guard let data = try? Data(contentsOf: saveFileURL),
              let str = String(data: data, encoding: .utf8),
              !str.isEmpty else {
            return "{}"
        }
        return str
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "arterySave",
              let dict = message.body as? [String: String],
              let data = try? JSONSerialization.data(withJSONObject: dict, options: [.prettyPrinted, .sortedKeys]) else {
            return
        }
        try? data.write(to: saveFileURL, options: .atomic)
    }
}

final class ArteryGameWebView: WKWebView {
    // Swallow accidental Cmd+W / Cmd+R key equivalents at the AppKit view layer!
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if event.modifierFlags.contains(.command) {
            let ch = event.charactersIgnoringModifiers?.lowercased() ?? ""
            if ch == "w" || ch == "r" {
                return true
            }
            if ch == "f" && event.modifierFlags.contains(.control) {
                self.window?.toggleFullScreen(nil)
                return true
            }
        }
        return super.performKeyEquivalent(with: event)
    }
}

@MainActor
final class ArteryAppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate {
    var window: NSWindow!
    var webView: ArteryGameWebView!
    var server: LoopbackStaticServer!
    var saveBridge: ArterySaveBridge!
    var config: ArteryAppConfig!
    var allowImmediateQuit = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let resURL = Bundle.main.resourceURL ?? URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        let cfgURL = resURL.appendingPathComponent("artery-app.json")
        if let data = try? Data(contentsOf: cfgURL),
           let decoded = try? JSONDecoder().decode(ArteryAppConfig.self, from: data) {
            self.config = decoded
        } else {
            self.config = ArteryAppConfig(title: "Artery Game", slug: "artery-game", version: "1.0.0", width: 1440, height: 900, port: 44190)
        }

        buildSafeGameMenu(title: config.title)

        let rect = NSRect(x: 0, y: 0, width: CGFloat(config.width), height: CGFloat(config.height))
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = config.title
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(calibratedRed: 0.02, green: 0.03, blue: 0.05, alpha: 1.0)
        window.collectionBehavior = [.fullScreenPrimary]
        window.minSize = NSSize(width: 960, height: 600)
        window.center()
        window.delegate = self

        saveBridge = ArterySaveBridge(slug: config.slug)
        let initialSaveJson = saveBridge.loadInitialJson()

        let wkConfig = WKWebViewConfiguration()
        wkConfig.mediaTypesRequiringUserActionForPlayback = []
        let ucc = WKUserContentController()
        ucc.add(saveBridge, name: "arterySave")

        let bootstrapJs = """
        (function() {
          window.__ARTERY_STANDALONE__ = true;
          window.__ARTERY_STANDALONE_VERSION__ = \(String(reflecting: config.version));
          try {
            const seed = \(initialSaveJson);
            if (seed && typeof seed === 'object') {
              for (const [k, v] of Object.entries(seed)) {
                if (typeof v === 'string' && localStorage.getItem(k) === null) {
                  localStorage.setItem(k, v);
                }
              }
            }
            const syncDisk = () => {
              try {
                const dump = {};
                for (let i = 0; i < localStorage.length; i++) {
                  const key = localStorage.key(i);
                  if (key) dump[key] = localStorage.getItem(key);
                }
                if (window.webkit?.messageHandlers?.arterySave) {
                  window.webkit.messageHandlers.arterySave.postMessage(dump);
                }
              } catch (_) {}
            };
            const origSet = Storage.prototype.setItem;
            const origRem = Storage.prototype.removeItem;
            Storage.prototype.setItem = function(k, v) {
              origSet.call(this, k, v);
              if (this === window.localStorage) syncDisk();
            };
            Storage.prototype.removeItem = function(k) {
              origRem.call(this, k);
              if (this === window.localStorage) syncDisk();
            };
            window.addEventListener('pagehide', syncDisk);
          } catch (_) {}
        })();
        """
        ucc.addUserScript(WKUserScript(source: bootstrapJs, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        wkConfig.userContentController = ucc

        webView = ArteryGameWebView(frame: rect, configuration: wkConfig)
        webView.autoresizingMask = [.width, .height]
        webView.uiDelegate = self
        webView.setValue(false, forKey: "drawsBackground")
        window.contentView = webView
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        let siteDir = resURL.appendingPathComponent("site", isDirectory: true)
        server = LoopbackStaticServer(siteRoot: siteDir)
        server.start(preferredPort: config.port) { [weak self] actualPort in
            guard let self = self,
                  let url = URL(string: "http://127.0.0.1:\(actualPort)/") else { return }
            self.webView.load(URLRequest(url: url))
        }

        if ProcessInfo.processInfo.environment["ARTERY_SMOKE_TEST"] == "1" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
                self.allowImmediateQuit = true
                NSApp.terminate(nil)
            }
        }
    }

    // Notice: ZERO Cmd+W or Cmd+R menu bindings so WASD players can NEVER accidentally close or wipe their game!
    private func buildSafeGameMenu(title: String) {
        let mainMenu = NSMenu()

        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About \(title)", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Hide \(title)", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit \(title)", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let viewItem = NSMenuItem()
        mainMenu.addItem(viewItem)
        let viewMenu = NSMenu(title: "View")
        let fsItem = NSMenuItem(title: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fsItem.keyEquivalentModifierMask = [.command, .control]
        viewMenu.addItem(fsItem)
        viewItem.submenu = viewMenu

        NSApp.mainMenu = mainMenu
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if allowImmediateQuit { return true }
        confirmQuitIfGameplayActive {
            self.allowImmediateQuit = true
            NSApp.terminate(nil)
        }
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if allowImmediateQuit { return .terminateNow }
        webView.evaluateJavaScript("Boolean(window.__ARTERY_GAMEPLAY_ACTIVE__)") { [weak self] val, _ in
            guard let self = self else {
                sender.reply(toApplicationShouldTerminate: true)
                return
            }
            let active = (val as? Bool) ?? false
            if !active {
                self.allowImmediateQuit = true
                sender.reply(toApplicationShouldTerminate: true)
                return
            }
            let alert = NSAlert()
            alert.messageText = "Quit \(self.config.title)?"
            alert.informativeText = "An active match or raid is currently in progress."
            alert.alertStyle = .warning
            alert.addButton(withTitle: "Keep Playing")
            alert.addButton(withTitle: "Quit Game")
            let resp = alert.runModal()
            if resp == .alertSecondButtonReturn {
                self.allowImmediateQuit = true
                sender.reply(toApplicationShouldTerminate: true)
            } else {
                sender.reply(toApplicationShouldTerminate: false)
            }
        }
        return .terminateLater
    }

    private func confirmQuitIfGameplayActive(onConfirm: @escaping () -> Void) {
        webView.evaluateJavaScript("Boolean(window.__ARTERY_GAMEPLAY_ACTIVE__)") { [weak self] val, _ in
            guard let self = self else { return }
            let active = (val as? Bool) ?? false
            if !active {
                onConfirm()
                return
            }
            let alert = NSAlert()
            alert.messageText = "Quit \(self.config.title)?"
            alert.informativeText = "An active match or raid is currently in progress."
            alert.alertStyle = .warning
            alert.addButton(withTitle: "Keep Playing")
            alert.addButton(withTitle: "Quit Game")
            if alert.runModal() == .alertSecondButtonReturn {
                onConfirm()
            }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }
}

@main
@MainActor
struct ArteryRunnerEntry {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let delegate = ArteryAppDelegate()
        app.delegate = delegate
        app.run()
    }
}
