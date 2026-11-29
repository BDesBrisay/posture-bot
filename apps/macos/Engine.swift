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

    func reset() { api.invokeMethod("reset", withArguments: []) }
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
