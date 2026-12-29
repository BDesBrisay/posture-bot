import Foundation
import JavaScriptCore

/// The JavaScript context stays on the main thread. Camera buffers never enter it.
final class Engine {
    private let context: JSContext
    private let api: JSValue

    init(script: URL) throws {
        let source = try String(contentsOf: script, encoding: .utf8)
        guard let context = JSContext() else { throw EngineError.unavailable }
        context.evaluateScript(source, withSourceURL: script)
        guard context.exception == nil, let api = context.objectForKeyedSubscript("Posture"),
              !api.isUndefined else { throw EngineError.unavailable }
        self.context = context
        self.api = api
    }

    enum EngineError: Error { case unavailable }

    struct Stats: Decodable {
        struct Day: Decodable {
            let label: String
            let tracked: Double
            let upright: Double
            let today: Bool
        }
        let sample: Bool
        let session: String?
        let today: String
        let week: String?
        let days: [Day]
        let insights: [String]
    }

    func reset() { api.invokeMethod("reset", withArguments: []) }
    func begin() { api.invokeMethod("begin", withArguments: []) }
    func beginDemo() { api.invokeMethod("beginDemo", withArguments: []) }
    func end() { api.invokeMethod("end", withArguments: []) }
    func clearHistory() { api.invokeMethod("clearHistory", withArguments: []) }
    func loadHistory(_ json: String) { api.invokeMethod("loadHistory", withArguments: [json]) }

    /// Returns the history to save when it changed since the last call.
    func pendingHistory() -> String? {
        guard let value = api.invokeMethod("pendingHistory", withArguments: []), value.isString else { return nil }
        return value.toString()
    }

    func stats(breakMinutes: Int) -> Stats? {
        context.exception = nil
        guard let json = api.invokeMethod("stats", withArguments: [breakMinutes])?.toString(),
              context.exception == nil, let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Stats.self, from: data)
    }
    /// The correction for the current nudge, such as "Lift your head".
    func cue() -> String? {
        guard let value = api.invokeMethod("cue", withArguments: []), value.isString else { return nil }
        return value.toString()
    }
    func sittingMinutes() -> Int { Int(api.invokeMethod("sittingMinutes", withArguments: [])?.toInt32() ?? 0) }
    func setMoveMinutes(_ minutes: Int) { api.invokeMethod("setMoveMinutes", withArguments: [minutes]) }
    func snoozeMove() { api.invokeMethod("snoozeMove", withArguments: []) }
    func interrupt() { api.invokeMethod("interrupt", withArguments: []) }
    func calibrate() { api.invokeMethod("calibrate", withArguments: []) }

    func state(for frame: Frame, time: Double, sensitivity: Double, delay: Int) -> String {
        result("observe", [frame.points, frame.aspect, time, sensitivity, delay])
    }

    func demo(elapsed: Double, time: Double, sensitivity: Double, delay: Int) -> String {
        result("demo", [elapsed, time, sensitivity, delay])
    }

    private func result(_ method: String, _ arguments: [Any]) -> String {
        context.exception = nil
        let state = api.invokeMethod(method, withArguments: arguments)?.toString()
        return context.exception == nil ? (state ?? "error") : "error"
    }
}
