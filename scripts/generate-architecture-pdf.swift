import AppKit
import CoreGraphics
import Foundation

let outputPath = CommandLine.arguments.dropFirst().first ?? "api/アーキテクチャー.pdf"
let pageSize = CGSize(width: 842, height: 595) // A4 landscape, points
let data = NSMutableData()
var mediaBox = CGRect(origin: .zero, size: pageSize)
guard let consumer = CGDataConsumer(data: data as CFMutableData),
      let context = CGContext(consumer: consumer, mediaBox: &mediaBox, nil) else {
  fatalError("PDF context could not be created")
}

context.beginPDFPage(nil)
context.saveGState()
context.translateBy(x: 0, y: pageSize.height)
context.scaleBy(x: 1, y: -1)
let graphics = NSGraphicsContext(cgContext: context, flipped: true)
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = graphics

let navy = NSColor(calibratedRed: 0.08, green: 0.16, blue: 0.27, alpha: 1)
let teal = NSColor(calibratedRed: 0.00, green: 0.64, blue: 0.59, alpha: 1)
let tealDark = NSColor(calibratedRed: 0.00, green: 0.42, blue: 0.39, alpha: 1)
let blue = NSColor(calibratedRed: 0.20, green: 0.47, blue: 0.78, alpha: 1)
let orange = NSColor(calibratedRed: 0.91, green: 0.51, blue: 0.13, alpha: 1)
let purple = NSColor(calibratedRed: 0.42, green: 0.32, blue: 0.69, alpha: 1)
let gray = NSColor(calibratedWhite: 0.40, alpha: 1)
let lightGray = NSColor(calibratedWhite: 0.96, alpha: 1)
let border = NSColor(calibratedRed: 0.82, green: 0.86, blue: 0.90, alpha: 1)

func font(_ size: CGFloat, bold: Bool = false) -> NSFont {
  NSFont(name: bold ? "HiraginoSans-W6" : "HiraginoSans-W3", size: size)
    ?? NSFont.systemFont(ofSize: size, weight: bold ? .semibold : .regular)
}

func text(_ value: String, x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat,
          size: CGFloat = 10, color: NSColor = navy, bold: Bool = false,
          alignment: NSTextAlignment = .left) {
  let paragraph = NSMutableParagraphStyle()
  paragraph.alignment = alignment
  paragraph.lineBreakMode = .byWordWrapping
  paragraph.lineSpacing = 2
  (value as NSString).draw(in: CGRect(x: x, y: y, width: width, height: height), withAttributes: [
    .font: font(size, bold: bold),
    .foregroundColor: color,
    .paragraphStyle: paragraph,
  ])
}

func roundedBox(_ rect: CGRect, fill: NSColor, stroke: NSColor = border, radius: CGFloat = 10) {
  let path = NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius)
  fill.setFill(); path.fill()
  stroke.setStroke(); path.lineWidth = 1.2; path.stroke()
}

func componentBox(_ rect: CGRect, title: String, detail: String, accent: NSColor) {
  roundedBox(rect, fill: .white, stroke: accent, radius: 11)
  let accentRect = NSBezierPath(roundedRect: CGRect(x: rect.minX, y: rect.minY, width: 7, height: rect.height), xRadius: 4, yRadius: 4)
  accent.setFill(); accentRect.fill()
  text(title, x: rect.minX + 16, y: rect.minY + 13, width: rect.width - 26, height: 23, size: 13, color: navy, bold: true)
  text(detail, x: rect.minX + 16, y: rect.minY + 39, width: rect.width - 26, height: rect.height - 46, size: 8.5, color: gray)
}

func arrow(from: CGPoint, to: CGPoint, color: NSColor = tealDark) {
  let path = NSBezierPath()
  path.move(to: from); path.line(to: to)
  color.setStroke(); path.lineWidth = 2; path.stroke()
  let angle = atan2(to.y - from.y, to.x - from.x)
  let length: CGFloat = 8
  let a = CGPoint(x: to.x - length * cos(angle - .pi / 6), y: to.y - length * sin(angle - .pi / 6))
  let b = CGPoint(x: to.x - length * cos(angle + .pi / 6), y: to.y - length * sin(angle + .pi / 6))
  let head = NSBezierPath(); head.move(to: to); head.line(to: a); head.move(to: to); head.line(to: b)
  color.setStroke(); head.lineWidth = 2; head.stroke()
}

// Header
teal.setFill()
NSBezierPath(rect: CGRect(x: 0, y: 0, width: pageSize.width, height: 7)).fill()
text("受発注管理システム　アーキテクチャー概要", x: 34, y: 25, width: 650, height: 34, size: 22, color: navy, bold: true)
text("本番環境の実装に基づく高レベル構成（2026年12月現在）", x: 35, y: 61, width: 500, height: 20, size: 9, color: gray)
roundedBox(CGRect(x: 679, y: 27, width: 128, height: 34), fill: NSColor(calibratedRed: 0.89, green: 0.97, blue: 0.95, alpha: 1), stroke: teal)
text("Vercel 中心構成", x: 687, y: 36, width: 112, height: 18, size: 10, color: tealDark, bold: true, alignment: .center)

// Main architecture flow
roundedBox(CGRect(x: 28, y: 96, width: 786, height: 236), fill: lightGray, stroke: border, radius: 14)
text("リクエストの流れ", x: 45, y: 108, width: 200, height: 22, size: 11, color: navy, bold: true)

componentBox(CGRect(x: 48, y: 148, width: 130, height: 92), title: "利用者", detail: "PC / ブラウザ\nHTTPSでアクセス", accent: navy)
componentBox(CGRect(x: 223, y: 136, width: 164, height: 116), title: "Vercel Frontend", detail: "React 18 + Vite SPA\nReact Router / TanStack Query\n静的ファイルをCDN配信", accent: teal)
componentBox(CGRect(x: 432, y: 136, width: 164, height: 116), title: "Vercel API", detail: "Serverless Function\nHono + TypeScript + Zod\n/api/* → api/index.ts", accent: blue)
componentBox(CGRect(x: 641, y: 136, width: 144, height: 116), title: "Supabase", detail: "PostgreSQL\n業務データ・監査ログ\nSession Pooler接続", accent: purple)

arrow(from: CGPoint(x: 178, y: 194), to: CGPoint(x: 223, y: 194))
arrow(from: CGPoint(x: 387, y: 194), to: CGPoint(x: 432, y: 194))
arrow(from: CGPoint(x: 596, y: 194), to: CGPoint(x: 641, y: 194))
text("HTTPS", x: 180, y: 176, width: 42, height: 14, size: 7.5, color: gray, alignment: .center)
text("/api/*", x: 390, y: 176, width: 40, height: 14, size: 7.5, color: gray, alignment: .center)
text("SQL/TLS", x: 598, y: 176, width: 42, height: 14, size: 7.5, color: gray, alignment: .center)

// Optional integrations
componentBox(CGRect(x: 432, y: 274, width: 164, height: 44), title: "DeepSeek API", detail: "AI受注登録（任意）", accent: orange)
componentBox(CGRect(x: 641, y: 274, width: 144, height: 44), title: "AWS DynamoDB", detail: "AIセッション保存（任意）", accent: orange)
arrow(from: CGPoint(x: 514, y: 252), to: CGPoint(x: 514, y: 274), color: orange)
arrow(from: CGPoint(x: 565, y: 252), to: CGPoint(x: 690, y: 274), color: orange)

// Lower explanation blocks
text("主要レイヤー", x: 35, y: 354, width: 200, height: 22, size: 12, color: navy, bold: true)
let rows: [(String, String)] = [
  ("Frontend", "Vercel CDN / React SPA。画面表示とAPI呼び出しを担当"),
  ("API", "Vercel Serverless Function。handler → service → repository の構成"),
  ("Database", "Supabase PostgreSQL。受注・発注・輸入・請求・マスタ・監査を保存"),
  ("External", "AI機能利用時のみ DeepSeek API と AWS DynamoDB（またはPostgreSQL）を使用"),
]
for (index, row) in rows.enumerated() {
  let y = CGFloat(382 + index * 34)
  roundedBox(CGRect(x: 35, y: y, width: 772, height: 28), fill: index % 2 == 0 ? .white : lightGray, stroke: border, radius: 5)
  text(row.0, x: 48, y: y + 7, width: 90, height: 16, size: 8.5, color: tealDark, bold: true)
  text(row.1, x: 145, y: y + 7, width: 646, height: 16, size: 8.5, color: navy)
}

roundedBox(CGRect(x: 35, y: 526, width: 772, height: 42), fill: NSColor(calibratedRed: 1.0, green: 0.97, blue: 0.89, alpha: 1), stroke: orange, radius: 7)
text("補足", x: 48, y: 537, width: 45, height: 18, size: 9, color: orange, bold: true)
text("現在の本番APIは AWS Lambda ではなく Vercel Serverless Function です。AWSはAIセッション用DynamoDBを選択した場合のみ使用します。", x: 96, y: 536, width: 695, height: 24, size: 8.5, color: navy)

NSGraphicsContext.restoreGraphicsState()
context.restoreGState()
context.endPDFPage()
context.closePDF()

let outputURL = URL(fileURLWithPath: outputPath)
try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)
try data.write(to: outputURL)
print(outputURL.path)
