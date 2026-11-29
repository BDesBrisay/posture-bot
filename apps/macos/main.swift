import AppKit

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var companion: Companion?

    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            guard let script = Bundle.main.url(forResource: "posture", withExtension: "js") else {
                throw Engine.EngineError.unavailable
            }
            companion = Companion(engine: try Engine(script: script), camera: Camera())
            NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(sleeping),
                name: NSWorkspace.willSleepNotification, object: nil)
            // Reveal the menu at launch so the new icon is easy to find, including on first use.
            DispatchQueue.main.async { [weak self] in self?.companion?.item.button?.performClick(nil) }
        } catch {
            let alert = NSAlert()
            alert.messageText = "Posture Bot couldn’t load its posture engine."
            alert.informativeText = "Download a fresh copy of the app and try again."
            alert.runModal()
            NSApp.terminate(nil)
        }
    }

    @objc private func sleeping() { companion?.stop() }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        companion?.item.button?.performClick(nil)
        return false
    }

    func applicationWillTerminate(_ notification: Notification) { companion?.stop() }
}

let application = NSApplication.shared
let delegate = AppDelegate()
application.setActivationPolicy(.accessory)
application.delegate = delegate
application.run()
