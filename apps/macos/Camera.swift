import AVFoundation
import Vision

struct Frame {
    let points: [[String: Double]]
    let aspect: Double
}

/// Vision uses a bottom-left origin. The shared geometry expects top-left normalized coordinates.
func estimatePose(_ handler: VNImageRequestHandler, aspect: Double) throws -> Frame {
    let request = VNDetectHumanBodyPoseRequest()
    try handler.perform([request])
    guard let body = request.results?.first else { return Frame(points: [], aspect: aspect) }
    let joints = try body.recognizedPoints(.all)
    let names: [VNHumanBodyPoseObservation.JointName] = [.nose, .leftShoulder, .rightShoulder]
    let points = names.compactMap { name -> [String: Double]? in
        guard let joint = joints[name] else { return nil }
        return ["x": joint.x, "y": 1 - joint.y, "visibility": Double(joint.confidence)]
    }
    return Frame(points: points.count == 3 ? points : [], aspect: aspect)
}

protocol CameraInput {
    func authorize(_ respond: @escaping (Bool) -> Void)
    func start(frame: @escaping (Frame, Double) -> Void, failure: @escaping (String) -> Void)
    func stop()
}

final class Camera: NSObject, CameraInput, AVCaptureVideoDataOutputSampleBufferDelegate {
    private let queue = DispatchQueue(label: "PostureBot.camera", qos: .userInitiated)
    private var session: AVCaptureSession?
    private var observer: NSObjectProtocol?
    private var deliver: ((Frame, Double) -> Void)?
    private var reportFailure: ((String) -> Void)?
    private var lastSample = -Double.infinity

    func authorize(_ respond: @escaping (Bool) -> Void) {
        AVCaptureDevice.requestAccess(for: .video) { allowed in
            DispatchQueue.main.async { respond(allowed) }
        }
    }

    func start(frame: @escaping (Frame, Double) -> Void, failure: @escaping (String) -> Void) {
        queue.async {
            self.clearSession()
            guard let device = AVCaptureDevice.default(for: .video) else {
                DispatchQueue.main.async { failure("Connect a camera, then try again.") }
                return
            }
            do {
                let session = AVCaptureSession()
                if session.canSetSessionPreset(.vga640x480) { session.sessionPreset = .vga640x480 }
                let input = try AVCaptureDeviceInput(device: device)
                let output = AVCaptureVideoDataOutput()
                output.alwaysDiscardsLateVideoFrames = true
                output.setSampleBufferDelegate(self, queue: self.queue)
                guard session.canAddInput(input) else { throw CameraError.setup }
                session.addInput(input)
                guard session.canAddOutput(output) else { throw CameraError.setup }
                session.addOutput(output)
                self.session = session
                self.deliver = frame
                self.reportFailure = failure
                self.lastSample = -.infinity
                self.observer = NotificationCenter.default.addObserver(
                    forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: nil
                ) { note in
                    let message = (note.userInfo?[AVCaptureSessionErrorKey] as? Error)?.localizedDescription
                    DispatchQueue.main.async { failure(message ?? "Camera disconnected. Start again to reconnect.") }
                }
                session.startRunning()
                if !session.isRunning { throw CameraError.setup }
            } catch {
                self.clearSession()
                DispatchQueue.main.async { failure(error.localizedDescription) }
            }
        }
    }

    private enum CameraError: LocalizedError {
        case setup
        var errorDescription: String? { "Couldn’t start the camera. Check the connection and try again." }
    }

    func stop() { queue.async { self.clearSession() } }

    private func clearSession() {
        if let observer { NotificationCenter.default.removeObserver(observer) }
        observer = nil
        deliver = nil
        reportFailure = nil
        session?.stopRunning()
        session = nil
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        let time = ProcessInfo.processInfo.systemUptime * 1000
        guard let deliver, time - lastSample >= 120,
              let pixel = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        lastSample = time
        do {
            let aspect = Double(CVPixelBufferGetWidth(pixel)) / Double(CVPixelBufferGetHeight(pixel))
            let handler = VNImageRequestHandler(cvPixelBuffer: pixel, orientation: .up)
            let frame = try estimatePose(handler, aspect: aspect)
            DispatchQueue.main.async { deliver(frame, time) }
        } catch {
            guard let failure = reportFailure else { return }
            reportFailure = nil
            DispatchQueue.main.async { failure("Pose tracking stopped. Try starting a new session.") }
        }
    }
}
