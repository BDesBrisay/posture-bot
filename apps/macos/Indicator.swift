import AppKit

enum Indicator: String {
    case idle, starting, calibrating, good, move, pending, bad, waiting, paused, error

    var label: String {
        switch self {
        case .idle: return "Camera off"
        case .starting: return "Starting camera"
        case .calibrating: return "Sit comfortably for 3 seconds"
        case .good: return "Good posture"
        case .move: return "Time to move"
        case .pending: return "Posture changing"
        case .bad: return "Ease back to neutral"
        case .waiting: return "Head and shoulders out of view"
        case .paused: return "Paused for 5 minutes"
        case .error: return "Monitoring stopped"
        }
    }

    private var color: NSColor {
        switch self {
        case .good: return NSColor(srgbRed: 0.29, green: 0.86, blue: 0.51, alpha: 1)
        case .move: return NSColor(srgbRed: 0.45, green: 0.72, blue: 1, alpha: 1)
        case .calibrating, .pending, .starting: return NSColor(srgbRed: 1, green: 0.77, blue: 0.29, alpha: 1)
        case .bad: return NSColor(srgbRed: 1, green: 0.41, blue: 0.40, alpha: 1)
        case .idle, .waiting, .paused, .error: return NSColor(white: 0.76, alpha: 1)
        }
    }

    static let brand: NSImage = {
        let image = NSImage(size: NSSize(width: 13, height: 16), flipped: false) { _ in
            NSColor.black.setFill()
            for i in 0..<3 {
                let rect = NSRect(x: 1 + CGFloat(i), y: 2 + 4.5 * CGFloat(i), width: 9, height: 3)
                NSBezierPath(roundedRect: rect, xRadius: 1.5, yRadius: 1.5).fill()
            }
            return true
        }
        image.isTemplate = true
        return image
    }()

    func badge() -> NSImage {
        NSImage(size: NSSize(width: 14, height: 14), flipped: false) { _ in
            let circle = NSBezierPath(ovalIn: NSRect(x: 1, y: 1, width: 12, height: 12))
            self.color.setFill()
            circle.fill()
            NSColor(white: 0.16, alpha: 0.75).setStroke()
            circle.lineWidth = 0.8
            circle.stroke()
            let mark = NSBezierPath()
            func stroke(_ points: [(CGFloat, CGFloat)]) {
                for (i, p) in points.enumerated() {
                    let point = NSPoint(x: p.0, y: p.1)
                    if i == 0 { mark.move(to: point) } else { mark.line(to: point) }
                }
            }
            switch self {
            case .good: stroke([(3.8, 7), (6.1, 4.9), (10.1, 9.2)])
            case .move: stroke([(7, 4.2), (7, 9.8)]); stroke([(4.6, 7.6), (7, 9.9), (9.4, 7.6)])
            case .bad, .error: stroke([(7, 10), (7, 6.6)]); stroke([(7, 4.1), (7, 4.3)])
            case .starting, .pending, .calibrating: stroke([(4.4, 6.8), (7, 9.2), (9.6, 6.8)])
            case .paused: stroke([(5.4, 9.2), (5.4, 4.8)]); stroke([(8.6, 9.2), (8.6, 4.8)])
            case .idle, .waiting: stroke([(4.7, 7), (9.3, 7)])
            }
            mark.lineWidth = 1.5
            mark.lineCapStyle = .round
            mark.lineJoinStyle = .round
            mark.stroke()
            return true
        }
    }
}
