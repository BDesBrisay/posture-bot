import AppKit
import Vision

final class FixtureCamera: CameraInput {
    var authorization: ((Bool) -> Void)?
    var deliver: ((Frame, Double) -> Void)?
    var failure: ((String) -> Void)?
    var starts = 0
    var stops = 0

    func authorize(_ respond: @escaping (Bool) -> Void) { authorization = respond }
    func start(frame: @escaping (Frame, Double) -> Void, failure: @escaping (String) -> Void) {
        starts += 1
        self.deliver = frame
        self.failure = failure
    }
    func stop() { stops += 1; deliver = nil; failure = nil }
}

@main
struct MacChecks {
    static func check(_ condition: @autoclosure () -> Bool, _ message: String) {
        if !condition() {
            FileHandle.standardError.write(Data(("FAIL " + message + "\n").utf8))
            exit(1)
        }
    }

    static func wait(_ seconds: Double, for condition: () -> Bool) {
        let deadline = Date().addingTimeInterval(seconds)
        while !condition() && Date() < deadline {
            RunLoop.main.run(until: Date().addingTimeInterval(0.04))
        }
        check(condition(), "timed out waiting for status")
    }

    static func main() throws {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        app.finishLaunching()
        let engine = try Engine(script: Bundle.main.url(forResource: "posture", withExtension: "js")!)
        let camera = FixtureCamera()
        let defaults = UserDefaults(suiteName: "posture-tests-" + UUID().uuidString)!
        let companion = Companion(engine: engine, camera: camera, defaults: defaults)
        let menu = companion.item.menu!
        func click(_ title: String, in menu: NSMenu) {
            let index = menu.indexOfItem(withTitle: title)
            check(index >= 0, "missing menu item " + title)
            let item = menu.items[index]
            check(item.isEnabled && !item.isHidden, "unavailable menu item " + title)
            menu.performActionForItem(at: index)
        }

        check(camera.authorization == nil && companion.status == .idle, "launch must leave the camera off")
        check(menu.indexOfItem(withTitle: "Check for Updates…") >= 0, "update menu item")
        check(Updater.isNewer("v2.10.0", than: "2.9.1") && Updater.isNewer("3", than: "2.9.9"), "newer versions")
        check(!Updater.isNewer("v2.3.0", than: "2.3.0") && !Updater.isNewer("2.2.9", than: "2.3"), "same or older versions")
        check(companion.item.button?.image != nil, "menu bar brand image")
        check(companion.item.button?.attributedTitle.attribute(.attachment, at: 0, effectiveRange: nil) != nil, "menu bar color badge")

        click("Try Demo", in: menu)
        wait(6) { companion.status == .good }
        check(companion.item.button?.toolTip == "Posture Bot · Demo · Good posture", "green demo label")
        wait(7) { companion.status == .pending }
        wait(7) { companion.status == .bad }
        check(companion.item.button?.toolTip == "Posture Bot · Demo · Lift your head", "nudge names the correction")
        wait(16) { companion.status == .move }
        check(engine.sittingMinutes() == 45, "movement reminder after 45 minutes")
        click("Remind Me in 10 Minutes", in: menu)
        check(companion.status == .good, "snoozed movement reminder")
        check(camera.authorization == nil && camera.starts == 0, "demo requested camera access")
        check(engine.stats(breakMinutes: 15)?.sample == true, "demo shows sample history")
        check(engine.stats(breakMinutes: 15)?.days.count == 7, "week chart data")
        click("End Demo", in: menu)
        check(companion.status == .idle, "demo stop")
        check(defaults.string(forKey: "history") == nil, "demo kept out of saved history")
        check(engine.stats(breakMinutes: 15)?.sample == false, "real history after demo")
        print("PASS native demo, green/amber/red transitions and camera-free startup")

        click("30 minutes", in: menu.item(withTitle: "Remind Me to Move After")!.submenu!)
        check(defaults.integer(forKey: "moveMinutes") == 30, "saved movement reminder")
        click("Start Monitoring", in: menu)
        camera.authorization?(false)
        check(companion.status == .error && camera.starts == 0, "camera permission denial")
        click("Start Monitoring", in: menu)
        let cancelledRequest = camera.authorization
        click("Stop Monitoring", in: menu)
        cancelledRequest?(true)
        check(companion.status == .idle && camera.starts == 0, "cancelled permission callback")

        click("2 seconds", in: menu.item(withTitle: "Alert After")!.submenu!)
        check(defaults.integer(forKey: "delay") == 2000, "saved alert delay")
        click("Start Monitoring", in: menu)
        camera.authorization?(true)
        let liveFrame = camera.deliver!
        let neutral = Frame(points: [
            ["x": 0.5, "y": 0.35, "visibility": 1], ["x": 0.35, "y": 0.55, "visibility": 1],
            ["x": 0.65, "y": 0.55, "visibility": 1],
        ], aspect: 4.0 / 3)
        let start = ProcessInfo.processInfo.systemUptime * 1000
        for i in 0...32 { liveFrame(neutral, start + Double(i * 125)) }
        check(companion.status == .good, "live calibration")
        let beforePause = camera.stops
        click("Pause for 5 Minutes", in: menu)
        check(companion.status == .paused && camera.stops == beforePause + 1, "pause releases camera")
        liveFrame(neutral, start + 5000)
        check(companion.status == .paused, "old camera callback while paused")
        click("Resume Now", in: menu)
        camera.authorization?(true)
        check(camera.starts == 2, "resume reacquires the camera")
        let resumedFrame = camera.deliver!
        resumedFrame(neutral, start + 6000)
        check(companion.status == .good, "baseline retained across pause")
        click("Recalibrate", in: menu)
        check(companion.status == .calibrating, "recalibration")
        resumedFrame(Frame(points: [], aspect: 1), start + 6100)
        check(companion.status == .waiting, "out of view")
        camera.failure?("Test disconnect")
        check(companion.status == .error, "disconnect clears latest judgment")
        click("Start Monitoring", in: menu)
        camera.authorization?(true)
        wait(3) { companion.status == .waiting }
        click("Stop Monitoring", in: menu)
        resumedFrame(neutral, start + 6200)
        check(companion.status == .idle, "old camera callback after stop")
        check(defaults.string(forKey: "history")?.contains("\"t\":") == true, "session history saved")
        let stats = engine.stats(breakMinutes: 15)
        check(stats?.session?.contains("upright") == true, "stats summarise the session")
        click("Clear History", in: menu)
        check(engine.stats(breakMinutes: 15)?.session == nil, "history cleared")
        check(defaults.string(forKey: "history") == "[]", "cleared history saved")
        print("PASS permissions, cancellation, camera lifecycle, settings, recalibration, missing frames and session history")

        if let photo = Bundle.main.url(forResource: "person", withExtension: "jpg") {
            let image = NSImage(contentsOf: photo)!
            let frame = try estimatePose(VNImageRequestHandler(url: photo, orientation: .up),
                                         aspect: Double(image.size.width / image.size.height))
            engine.reset()
            var state = ""
            for i in 0...32 {
                state = engine.state(for: frame, time: Double(i * 125), sensitivity: 1, delay: 4000)
            }
            check(state == "good", "Vision photo landmarks calibrate in shared engine")
            print("PASS Apple Vision inference and positive calibration on supplied photo")
        }
    }
}
