import AppKit

/// Seven days of tracked time in the menu. The filled part of each bar is time spent upright.
final class WeekChart: NSView {
    var days: [Engine.Stats.Day] = [] {
        didSet { needsDisplay = true; setAccessibilityValue(summary) }
    }

    private static let upright = NSColor(srgbRed: 0.29, green: 0.72, blue: 0.47, alpha: 1)

    override init(frame: NSRect) {
        super.init(frame: frame)
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel("Daily tracked time for the last seven days")
    }

    required init?(coder: NSCoder) { nil }

    private var summary: String {
        days.map { day in
            let minutes = Int((day.tracked / 60000).rounded())
            let score = day.tracked >= 1000 ? Int((100 * day.upright / day.tracked).rounded()) : 0
            return day.label + ": " + (minutes > 0 ? "\(minutes) minutes, \(score)% upright" : "no tracking")
        }.joined(separator: ", ")
    }

    override func draw(_ dirtyRect: NSRect) {
        guard !days.isEmpty else { return }
        let inset: CGFloat = 21
        let labelHeight: CGFloat = 13
        let base = labelHeight + 5
        let height = bounds.height - base - 6
        let slot = (bounds.width - inset * 2) / CGFloat(days.count)
        let barWidth = min(18, slot - 10)
        let most = max(days.map(\.tracked).max() ?? 0, 30 * 60000)
        for (i, day) in days.enumerated() {
            let x = inset + slot * CGFloat(i) + (slot - barWidth) / 2
            let total = height * CGFloat(day.tracked / most)
            if total >= 1 {
                NSColor.secondaryLabelColor.withAlphaComponent(0.28).setFill()
                NSBezierPath(roundedRect: NSRect(x: x, y: base, width: barWidth, height: total), xRadius: 3, yRadius: 3).fill()
                let upright = total * CGFloat(day.upright / max(day.tracked, 1)) - 1.5
                if upright > 0 {
                    Self.upright.setFill()
                    NSBezierPath(roundedRect: NSRect(x: x, y: base, width: barWidth, height: upright), xRadius: 2.5, yRadius: 2.5).fill()
                }
            } else {
                NSColor.tertiaryLabelColor.setFill()
                NSBezierPath(roundedRect: NSRect(x: x, y: base, width: barWidth, height: 2), xRadius: 1, yRadius: 1).fill()
            }
            let label = NSAttributedString(string: day.label, attributes: [
                .font: day.today ? NSFont.systemFont(ofSize: 10, weight: .semibold) : NSFont.systemFont(ofSize: 10),
                .foregroundColor: day.today ? NSColor.labelColor : NSColor.secondaryLabelColor,
            ])
            let size = label.size()
            label.draw(at: NSPoint(x: x + (barWidth - size.width) / 2, y: 1))
        }
    }
}
