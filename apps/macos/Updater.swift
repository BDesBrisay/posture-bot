import AppKit
import CryptoKit

/// Checks GitHub for a newer release only when asked. An update is installed only after its
/// SHA-256 matches the digest GitHub publishes for the release asset and the new app verifies.
final class Updater {
    struct Release {
        let version: String
        let download: URL
        let digest: String
        let page: URL
    }

    enum Failure: LocalizedError {
        case network, missingAsset, digest, invalidApp, tool(String)

        var errorDescription: String? {
            switch self {
            case .network: return "Couldn’t reach GitHub. Check your connection and try again."
            case .missingAsset: return "The latest release doesn’t include a Mac download yet."
            case .digest: return "The download didn’t match the checksum GitHub published, so nothing was changed."
            case .invalidApp: return "The download didn’t contain a valid copy of Posture Bot, so nothing was changed."
            case .tool(let name): return "The update couldn’t be installed (" + name + " failed). Download it from GitHub instead."
            }
        }
    }

    static let api = URL(string: "https://api.github.com/repos/BDesBrisay/posture-bot/releases/latest")!
    static let asset = "posture-bot-macos.zip"
    let current: String
    let bundle: URL
    private let session: URLSession

    init(current: String = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0",
         bundle: URL = Bundle.main.bundleURL, session: URLSession = .shared) {
        self.current = current
        self.bundle = bundle
        self.session = session
    }

    private static func parts(_ version: String) -> [Int] {
        let plain = version.hasPrefix("v") ? String(version.dropFirst()) : version
        return plain.split(separator: ".").map { Int($0) ?? 0 }
    }

    static func isNewer(_ candidate: String, than current: String) -> Bool {
        let a = parts(candidate)
        let b = parts(current)
        for i in 0..<max(a.count, b.count) {
            let x = i < a.count ? a[i] : 0
            let y = i < b.count ? b[i] : 0
            if x != y { return x > y }
        }
        return false
    }

    /// Calls back on the main queue with the newer release, or nil when this copy is current.
    func check(_ done: @escaping (Result<Release?, Error>) -> Void) {
        var request = URLRequest(url: Self.api, timeoutInterval: 20)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        session.dataTask(with: request) { data, response, error in
            let result: Result<Release?, Error> = Result {
                guard error == nil, let data, (response as? HTTPURLResponse)?.statusCode == 200,
                      let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw Failure.network }
                let tag = json["tag_name"] as? String ?? ""
                guard Self.isNewer(tag, than: self.current) else { return nil }
                let assets = json["assets"] as? [[String: Any]] ?? []
                guard let asset = assets.first(where: { $0["name"] as? String == Self.asset }),
                      let link = asset["browser_download_url"] as? String, let download = URL(string: link),
                      let digest = asset["digest"] as? String, digest.hasPrefix("sha256:") else { throw Failure.missingAsset }
                return Release(version: tag.hasPrefix("v") ? String(tag.dropFirst()) : tag, download: download,
                               digest: String(digest.dropFirst(7)).lowercased(),
                               page: URL(string: json["html_url"] as? String ?? "") ?? download)
            }
            DispatchQueue.main.async { done(result) }
        }.resume()
    }

    /// Downloads, verifies and swaps in the new app. Calls back on the main queue.
    func install(_ release: Release, _ done: @escaping (Result<Void, Error>) -> Void) {
        session.downloadTask(with: release.download) { file, response, error in
            let result: Result<Void, Error> = Result {
                guard error == nil, let file, (response as? HTTPURLResponse)?.statusCode == 200 else { throw Failure.network }
                let data = try Data(contentsOf: file, options: .mappedIfSafe)
                let hash = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
                guard hash == release.digest else { throw Failure.digest }
                let folder = FileManager.default.temporaryDirectory.appendingPathComponent("PostureBotUpdate-" + UUID().uuidString)
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try Self.run("/usr/bin/ditto", ["-x", "-k", file.path, folder.path])
                let app = folder.appendingPathComponent("Posture Bot.app")
                guard let info = NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist")),
                      info["CFBundleIdentifier"] as? String == Bundle.main.bundleIdentifier,
                      info["CFBundleShortVersionString"] as? String == release.version else { throw Failure.invalidApp }
                try Self.run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app.path])
                _ = try FileManager.default.replaceItemAt(self.bundle, withItemAt: app)
                try? FileManager.default.removeItem(at: folder)
            }
            DispatchQueue.main.async { done(result) }
        }.resume()
    }

    private static func run(_ tool: String, _ arguments: [String]) throws {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: tool)
        process.arguments = arguments
        try process.run()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else { throw Failure.tool(URL(fileURLWithPath: tool).lastPathComponent) }
    }

    /// Opens the new copy as soon as this process has quit, then quits.
    func relaunch() {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/sh")
        process.arguments = ["-c", "while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; /usr/bin/open \"$2\"",
                             "sh", String(ProcessInfo.processInfo.processIdentifier), bundle.path]
        try? process.run()
        NSApp.terminate(nil)
    }
}
