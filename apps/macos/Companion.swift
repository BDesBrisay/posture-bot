import AppKit

final class Companion: NSObject {
    enum Mode { case idle, starting, live, paused, demo }

    let item: NSStatusItem
    private let menu = NSMenu()
    private let heading = NSMenuItem()
    private let detail = NSMenuItem()
    private let startItem = NSMenuItem()
    private let demoItem = NSMenuItem()
    private let pauseItem = NSMenuItem()
    private let recalibrateItem = NSMenuItem()
    private let stopItem = NSMenuItem()
    private let sessionStat = NSMenuItem()
    private let todayStat = NSMenuItem()
    private let weekStat = NSMenuItem()
    private let chartItem = NSMenuItem()
    private let chart = WeekChart(frame: NSRect(x: 0, y: 0, width: 280, height: 84))
    private let insightItems = [NSMenuItem(), NSMenuItem()]
    private let snoozeItem = NSMenuItem()
    private let soundItem = NSMenuItem()
    private let clearItem = NSMenuItem()
    private let updateItem = NSMenuItem()
    private let updater: Updater
    private var menuOpen = false
    private var statsAt = 0.0
    private var breakMinutes: Int
    private let engine: Engine
    private let camera: CameraInput
    private let defaults: UserDefaults
    private var mode = Mode.idle
    private(set) var status = Indicator.idle
    private var generation = 0
    private var timer: Timer?
    private var activity: NSObjectProtocol?
    private var lastFrame = 0.0
    private var demoStart = 0.0
    private var resumeAt = Date.distantFuture
    private var sensitivity: Double
    private var delay: Int
    private var moveMinutes: Int
    private var sound: Bool
    private var moveAnnounced = false
    private var now: Double { ProcessInfo.processInfo.systemUptime * 1000 }

    init(engine: Engine, camera: CameraInput, defaults: UserDefaults = .standard, updater: Updater = Updater()) {
        self.engine = engine
        self.updater = updater
        self.camera = camera
        self.defaults = defaults
        defaults.register(defaults: ["sensitivity": 1.0, "delay": 4000, "breakMinutes": 15, "moveMinutes": 45, "sound": false])
        sensitivity = defaults.double(forKey: "sensitivity")
        delay = defaults.integer(forKey: "delay")
        breakMinutes = defaults.integer(forKey: "breakMinutes")
        moveMinutes = defaults.integer(forKey: "moveMinutes")
        sound = defaults.bool(forKey: "sound")
        engine.setMoveMinutes(moveMinutes)
        if let saved = defaults.string(forKey: "history") { engine.loadHistory(saved) }
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        super.init()
        menu.autoenablesItems = false
        heading.isEnabled = false
        detail.isEnabled = false
        menu.addItem(heading)
        menu.addItem(detail)
        menu.addItem(.separator())
        // Stats sit under the status so a glance at the menu answers "how am I doing?"
        for entry in [sessionStat, todayStat, weekStat] {
            entry.isEnabled = false
            menu.addItem(entry)
        }
        chartItem.view = chart
        menu.addItem(chartItem)
        for entry in insightItems {
            entry.isEnabled = false
            menu.addItem(entry)
        }
        menu.addItem(.separator())
        add(startItem, "Start Monitoring", #selector(start))
        add(demoItem, "Try Demo", #selector(demo))
        add(pauseItem, "Pause for 5 Minutes", #selector(pauseOrResume))
        add(snoozeItem, "Remind Me in 10 Minutes", #selector(snoozeMove))
        add(recalibrateItem, "Recalibrate", #selector(recalibrate))
        add(stopItem, "Stop Monitoring", #selector(stop))
        menu.addItem(.separator())
        options("Sensitivity", ["Relaxed", "Balanced", "Sensitive"], [135, 100, 75],
                selected: Int((sensitivity * 100).rounded()), action: #selector(changeSensitivity(_:)))
        options("Alert After", ["2 seconds", "4 seconds", "7 seconds", "10 seconds"], [2000, 4000, 7000, 10000],
                selected: delay, action: #selector(changeDelay(_:)))
        options("Remind Me to Move After", ["Off", "30 minutes", "45 minutes", "60 minutes"], [0, 30, 45, 60],
                selected: moveMinutes, action: #selector(changeMove(_:)))
        options("New Session After a Break Of", ["10 minutes", "15 minutes", "20 minutes", "30 minutes"], [10, 15, 20, 30],
                selected: breakMinutes, action: #selector(changeBreak(_:)))
        add(soundItem, "Play a Soft Sound", #selector(toggleSound))
        soundItem.state = sound ? .on : .off
        add(clearItem, "Clear History", #selector(clearHistory))
        menu.addItem(.separator())
        add(updateItem, "Check for Updates…", #selector(checkForUpdates))
        updateItem.toolTip = "Posture Bot " + updater.current
        add(NSMenuItem(), "Quit Posture Bot", #selector(quit))
        menu.delegate = self
        item.menu = menu
        item.button?.image = Indicator.brand
        item.button?.imagePosition = .imageLeading
        present(.idle)
        refreshStats()
    }

    private func add(_ entry: NSMenuItem, _ title: String, _ action: Selector) {
        entry.title = title
        entry.action = action
        entry.target = self
        menu.addItem(entry)
    }

    private func options(_ title: String, _ labels: [String], _ values: [Int], selected: Int, action: Selector) {
        let parent = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        let submenu = NSMenu(title: title)
        for (label, value) in zip(labels, values) {
            let entry = submenu.addItem(withTitle: label, action: action, keyEquivalent: "")
            entry.target = self
            entry.tag = value
            entry.state = value == selected ? .on : .off
        }
        parent.submenu = submenu
        menu.addItem(parent)
    }

    private func select(_ sender: NSMenuItem) {
        sender.menu?.items.forEach { $0.state = $0 === sender ? .on : .off }
    }

    @objc private func changeSensitivity(_ sender: NSMenuItem) {
        sensitivity = Double(sender.tag) / 100
        defaults.set(sensitivity, forKey: "sensitivity")
        select(sender)
    }

    @objc private func changeDelay(_ sender: NSMenuItem) {
        delay = sender.tag
        defaults.set(delay, forKey: "delay")
        select(sender)
    }

    @objc private func changeBreak(_ sender: NSMenuItem) {
        breakMinutes = sender.tag
        defaults.set(breakMinutes, forKey: "breakMinutes")
        select(sender)
        refreshStats()
    }

    @objc private func changeMove(_ sender: NSMenuItem) {
        moveMinutes = sender.tag
        defaults.set(moveMinutes, forKey: "moveMinutes")
        engine.setMoveMinutes(moveMinutes)
        select(sender)
    }

    @objc private func toggleSound() {
        sound.toggle()
        defaults.set(sound, forKey: "sound")
        soundItem.state = sound ? .on : .off
        if sound { play(.bad) }
    }

    @objc private func snoozeMove() {
        engine.snoozeMove()
        moveAnnounced = false
        if status == .move { present(.good) }
    }

    private func play(_ indicator: Indicator) {
        NSSound(named: indicator == .move ? "Glass" : "Tink")?.play()
    }

    @objc private func clearHistory() {
        engine.clearHistory()
        saveHistory()
        refreshStats()
    }

    private func saveHistory() {
        if let json = engine.pendingHistory() { defaults.set(json, forKey: "history") }
    }

    private func line(_ entry: NSMenuItem, _ text: String?, secondary: Bool = false) {
        entry.isHidden = text == nil
        guard let text else { return }
        entry.attributedTitle = NSAttributedString(string: text, attributes: [
            .font: NSFont.monospacedDigitSystemFont(ofSize: secondary ? 12 : 13, weight: .regular),
            .foregroundColor: secondary ? NSColor.secondaryLabelColor : NSColor.labelColor,
        ])
    }

    private func refreshStats() {
        statsAt = now
        guard let stats = engine.stats(breakMinutes: breakMinutes) else { return }
        line(sessionStat, stats.session)
        line(todayStat, stats.today)
        line(weekStat, stats.week)
        let tracked = stats.days.contains { $0.tracked > 0 }
        chartItem.isHidden = !tracked
        chart.days = stats.days
        for (i, entry) in insightItems.enumerated() {
            line(entry, i < stats.insights.count ? "· " + stats.insights[i] : nil, secondary: true)
        }
        clearItem.isEnabled = !stats.sample && (tracked || stats.session != nil)
    }

    private func present(_ next: Indicator, note: String? = nil) {
        status = next
        let title = (mode == .demo ? "Demo · " : "") + (next == .bad ? engine.cue() ?? next.label : next.label)
        heading.title = title
        detail.title = note ?? ""
        detail.isHidden = note == nil
        let badge = NSTextAttachment()
        badge.image = next.badge()
        badge.bounds = NSRect(x: 0, y: -2.5, width: 14, height: 14)
        item.button?.attributedTitle = NSAttributedString(attachment: badge)
        item.button?.toolTip = "Posture Bot · " + title
        item.button?.setAccessibilityLabel("Posture Bot, " + title)
        let idle = mode == .idle
        startItem.isHidden = !idle
        demoItem.isHidden = !idle
        stopItem.isHidden = idle
        stopItem.title = mode == .demo ? "End Demo" : "Stop Monitoring"
        pauseItem.isHidden = mode != .live && mode != .paused
        pauseItem.title = mode == .paused ? "Resume Now" : "Pause for 5 Minutes"
        snoozeItem.isHidden = next != .move
        recalibrateItem.isHidden = mode != .live
    }

    private func schedule(every seconds: Double, _ tick: @escaping () -> Void) {
        timer?.invalidate()
        let timer = Timer(timeInterval: seconds, repeats: true) { _ in tick() }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    @objc private func start() {
        guard mode == .idle else { return }
        engine.reset()
        requestCamera()
    }

    private func requestCamera() {
        generation += 1
        let token = generation
        mode = .starting
        present(.starting)
        camera.authorize { [weak self] allowed in
            guard let self, self.generation == token else { return }
            guard allowed else {
                self.finish(error: "Allow Posture Bot in System Settings → Privacy & Security → Camera.")
                return
            }
            self.mode = .live
            self.engine.begin()
            self.activity = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep,
                reason: "Updating the live posture indicator in the menu bar")
            self.present(.starting)
            self.lastFrame = self.now
            self.camera.start(frame: { [weak self] frame, time in
                guard let self, self.generation == token, self.mode == .live else { return }
                // A delayed main queue must not present a stale frame as current posture.
                guard self.now - time <= 1500 else { return }
                self.lastFrame = time
                self.update(self.engine.state(for: frame, time: time, sensitivity: self.sensitivity, delay: self.delay))
            }, failure: { [weak self] message in
                guard let self, self.generation == token else { return }
                self.finish(error: message)
            })
            self.schedule(every: 0.5) { [weak self] in
                guard let self, self.mode == .live, self.now - self.lastFrame > 1500 else { return }
                self.lastFrame = .infinity // One interruption until a fresh frame arrives.
                self.engine.interrupt()
                self.present(.waiting, note: "Waiting for a fresh camera frame.")
            }
        }
    }

    @objc private func pauseOrResume() {
        if mode == .paused {
            timer?.invalidate()
            requestCamera()
        } else if mode == .live {
            generation += 1
            camera.stop()
            endActivity()
            engine.interrupt()
            engine.end()
            saveHistory()
            mode = .paused
            present(.paused)
            resumeAt = Date().addingTimeInterval(300)
            schedule(every: 1) { [weak self] in
                guard let self, Date() >= self.resumeAt else { return }
                self.pauseOrResume()
            }
        }
    }

    @objc private func recalibrate() {
        guard mode == .live else { return }
        engine.calibrate()
        present(.calibrating)
    }

    @objc private func demo() {
        guard mode == .idle else { return }
        engine.reset()
        engine.beginDemo()
        mode = .demo
        demoStart = now
        present(.calibrating)
        schedule(every: 0.125) { [weak self] in
            guard let self else { return }
            let time = self.now
            self.update(self.engine.demo(elapsed: time - self.demoStart, time: time, sensitivity: self.sensitivity, delay: self.delay))
        }
    }

    private func update(_ value: String) {
        guard let next = Indicator(rawValue: value), next != .error else {
            finish(error: "Couldn’t evaluate posture. Try starting again.")
            return
        }
        // Good posture without a reminder means the clock was reset or snoozed.
        if next == .good { moveAnnounced = false }
        if next == .move {
            let note = "Sitting for " + String(engine.sittingMinutes()) + " minutes. Stand up and stretch."
            if status != .move || detail.title != note { announce(next); present(next, note: note) }
        } else if next != status || !detail.isHidden {
            announce(next)
            present(next)
        }
        saveHistory()
        if menuOpen && now - statsAt >= 1000 { refreshStats() }
    }

    /// Plays once when a nudge or movement reminder begins, if the sound is on.
    private func announce(_ next: Indicator) {
        guard sound, next != status, next == .bad || next == .move else { return }
        // Returning to a movement reminder after a posture nudge is not a new reminder.
        if next == .move {
            guard !moveAnnounced else { return }
            moveAnnounced = true
        }
        play(next)
    }

    @objc func stop() { finish(error: nil) }

    private func endActivity() {
        moveAnnounced = false
        if let activity { ProcessInfo.processInfo.endActivity(activity) }
        activity = nil
    }

    private func finish(error: String?) {
        generation += 1
        timer?.invalidate()
        timer = nil
        camera.stop()
        endActivity()
        engine.end()
        saveHistory()
        mode = .idle
        present(error == nil ? .idle : .error, note: error)
        refreshStats()
    }

    @objc private func checkForUpdates() {
        updateItem.isEnabled = false
        updateItem.title = "Checking for Updates…"
        updater.check { [weak self] result in
            guard let self else { return }
            self.updateItem.isEnabled = true
            self.updateItem.title = "Check for Updates…"
            switch result {
            case .failure(let error):
                self.alert("Couldn’t check for updates", error.localizedDescription)
            case .success(nil):
                self.alert("Posture Bot is up to date", "You have version " + self.updater.current + ", the latest release.")
            case .success(let release?):
                let answer = self.alert("Posture Bot " + release.version + " is available",
                    "You have " + self.updater.current + ". Posture Bot will download the update, check it against GitHub’s checksum, replace this copy and reopen. macOS may ask for camera access again.",
                    buttons: ["Update and Reopen", "Later"])
                if answer == .alertFirstButtonReturn { self.install(release) }
            }
        }
    }

    private func install(_ release: Updater.Release) {
        stop()
        updateItem.isEnabled = false
        updateItem.title = "Updating to " + release.version + "…"
        updater.install(release) { [weak self] result in
            guard let self else { return }
            switch result {
            case .success:
                self.updater.relaunch()
            case .failure(let error):
                self.updateItem.isEnabled = true
                self.updateItem.title = "Check for Updates…"
                let answer = self.alert("Couldn’t install the update", error.localizedDescription + " Make sure Posture Bot is in your Applications folder.",
                                        buttons: ["Open Download Page", "Close"])
                if answer == .alertFirstButtonReturn { NSWorkspace.shared.open(release.page) }
            }
        }
    }

    @discardableResult
    private func alert(_ title: String, _ message: String, buttons: [String] = ["OK"]) -> NSApplication.ModalResponse {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        buttons.forEach { alert.addButton(withTitle: $0) }
        NSApp.activate(ignoringOtherApps: true)
        return alert.runModal()
    }

    @objc private func quit() {
        stop()
        NSApp.terminate(nil)
    }
}

extension Companion: NSMenuDelegate {
    func menuWillOpen(_ menu: NSMenu) {
        menuOpen = true
        refreshStats()
    }

    func menuDidClose(_ menu: NSMenu) { menuOpen = false }
}
