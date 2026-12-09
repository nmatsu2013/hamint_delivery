import Foundation
import PDFKit
import AppKit

let inputURL = URL(fileURLWithPath: "spec/meet_revised.pdf")
let outputURL = URL(fileURLWithPath: "spec/send_for_hamint.pdf")

guard let source = PDFDocument(url: inputURL) else {
    fatalError("spec/meet_revised.pdf を開けません")
}

let pageSize = CGSize(width: 841.92, height: 594.96)
var mediaBox = CGRect(origin: .zero, size: pageSize)

guard let consumer = CGDataConsumer(url: outputURL as CFURL),
      let context = CGContext(consumer: consumer, mediaBox: &mediaBox, nil) else {
    fatalError("出力PDFを作成できません")
}

struct Mask {
    let rect: CGRect // source page coordinates, top-left origin
    let color: NSColor
}

struct Line {
    let from: CGPoint // source page coordinates, top-left origin
    let to: CGPoint
    let color: NSColor
    let width: CGFloat
}

struct Extract {
    let pageIndex: Int
    let crop: CGRect // source page coordinates, top-left origin
    let masks: [Mask]
    let lines: [Line]
}

let white = NSColor.white
let sales = NSColor(calibratedRed: 242/255, green: 246/255, blue: 254/255, alpha: 1)
let office = NSColor(calibratedRed: 246/255, green: 242/255, blue: 252/255, alpha: 1)
let bureau = NSColor(calibratedRed: 241/255, green: 243/255, blue: 246/255, alpha: 1)
let clinic = NSColor(calibratedRed: 253/255, green: 242/255, blue: 247/255, alpha: 1)
let maker = NSColor(calibratedRed: 240/255, green: 249/255, blue: 248/255, alpha: 1)
let shipping = NSColor(calibratedRed: 255/255, green: 246/255, blue: 236/255, alpha: 1)
let palePink = NSColor(calibratedRed: 253/255, green: 236/255, blue: 236/255, alpha: 1)
let darkBox = NSColor(calibratedRed: 29/255, green: 36/255, blue: 51/255, alpha: 1)
let timeline = NSColor(calibratedRed: 0.75, green: 0.78, blue: 0.82, alpha: 1)

let extracts: [Extract] = [
    // 1. 全体フロー。Qバッジだけを非表示。
    Extract(
        pageIndex: 1,
        crop: CGRect(x: 22, y: 86, width: 798, height: 425),
        masks: [
            Mask(rect: CGRect(x: 757, y: 124, width: 48, height: 17), color: clinic),
            Mask(rect: CGRect(x: 757, y: 141, width: 48, height: 12), color: white),
            Mask(rect: CGRect(x: 188, y: 199, width: 40, height: 19), color: sales),
            Mask(rect: CGRect(x: 188, y: 218, width: 40, height: 10), color: white),
            Mask(rect: CGRect(x: 281, y: 199, width: 40, height: 19), color: sales),
            Mask(rect: CGRect(x: 281, y: 218, width: 40, height: 10), color: white),
            Mask(rect: CGRect(x: 281, y: 242, width: 40, height: 29), color: office),
            Mask(rect: CGRect(x: 479, y: 260, width: 41, height: 19), color: office),
            Mask(rect: CGRect(x: 479, y: 279, width: 41, height: 10), color: white),
            Mask(rect: CGRect(x: 672, y: 260, width: 41, height: 19), color: office),
            Mask(rect: CGRect(x: 672, y: 279, width: 41, height: 10), color: white),
            Mask(rect: CGRect(x: 670, y: 321, width: 47, height: 22), color: bureau),
            Mask(rect: CGRect(x: 670, y: 343, width: 47, height: 7), color: white),
            Mask(rect: CGRect(x: 576, y: 380, width: 41, height: 20), color: maker),
            Mask(rect: CGRect(x: 576, y: 400, width: 41, height: 9), color: white),
            Mask(rect: CGRect(x: 762, y: 440, width: 50, height: 17), color: shipping),
            Mask(rect: CGRect(x: 762, y: 457, width: 50, height: 12), color: white)
        ],
        lines: []
    ),

    // 2. Excelの工程列。
    Extract(pageIndex: 2, crop: CGRect(x: 20, y: 20, width: 802, height: 202), masks: [], lines: []),

    // 3. Excelで確定している項目だけ（要件定義・確認列は除外）。
    Extract(pageIndex: 2, crop: CGRect(x: 30, y: 224, width: 410, height: 232), masks: [], lines: []),

    // 4. 請求額。Qバッジと「確認したいこと」欄を非表示。
    Extract(
        pageIndex: 5,
        crop: CGRect(x: 20, y: 20, width: 802, height: 552),
        masks: [
            Mask(rect: CGRect(x: 206, y: 72, width: 47, height: 18), color: white),
            Mask(rect: CGRect(x: 206, y: 90, width: 30, height: 11), color: palePink),
            Mask(rect: CGRect(x: 236, y: 90, width: 17, height: 11), color: white),
            Mask(rect: CGRect(x: 434, y: 72, width: 47, height: 18), color: white),
            Mask(rect: CGRect(x: 434, y: 90, width: 32, height: 11), color: palePink),
            Mask(rect: CGRect(x: 466, y: 90, width: 15, height: 11), color: white),
            Mask(rect: CGRect(x: 548, y: 72, width: 48, height: 18), color: white),
            Mask(rect: CGRect(x: 548, y: 90, width: 46, height: 11), color: palePink),
            Mask(rect: CGRect(x: 594, y: 90, width: 2, height: 11), color: white),
            Mask(rect: CGRect(x: 662, y: 72, width: 48, height: 18), color: white),
            Mask(rect: CGRect(x: 662, y: 90, width: 48, height: 11), color: palePink),
            Mask(rect: CGRect(x: 402, y: 147, width: 48, height: 17), color: white),
            Mask(rect: CGRect(x: 402, y: 164, width: 38, height: 12), color: palePink),
            Mask(rect: CGRect(x: 440, y: 164, width: 10, height: 12), color: white),
            Mask(rect: CGRect(x: 580, y: 147, width: 48, height: 17), color: white),
            Mask(rect: CGRect(x: 580, y: 164, width: 34, height: 12), color: darkBox),
            Mask(rect: CGRect(x: 614, y: 164, width: 14, height: 12), color: white),
            Mask(rect: CGRect(x: 31, y: 228, width: 394, height: 344), color: white)
        ],
        lines: [
            Line(from: CGPoint(x: 206, y: 91), to: CGPoint(x: 236, y: 91), color: NSColor(calibratedRed: 0.88, green: 0.18, blue: 0.18, alpha: 1), width: 1.2),
            Line(from: CGPoint(x: 434, y: 91), to: CGPoint(x: 466, y: 91), color: NSColor(calibratedRed: 0.88, green: 0.18, blue: 0.18, alpha: 1), width: 1.2),
            Line(from: CGPoint(x: 548, y: 91), to: CGPoint(x: 594, y: 91), color: NSColor(calibratedRed: 0.88, green: 0.18, blue: 0.18, alpha: 1), width: 1.2),
            Line(from: CGPoint(x: 662, y: 91), to: CGPoint(x: 710, y: 91), color: NSColor(calibratedRed: 0.88, green: 0.18, blue: 0.18, alpha: 1), width: 1.2),
            Line(from: CGPoint(x: 402, y: 165), to: CGPoint(x: 440, y: 165), color: NSColor(calibratedRed: 0.88, green: 0.18, blue: 0.18, alpha: 1), width: 1.2),
            Line(from: CGPoint(x: 580, y: 165), to: CGPoint(x: 614, y: 165), color: darkBox, width: 1.2)
        ]
    ),

    // 5. 月締めの期間。赤い確認質問とQ番号を非表示。
    Extract(
        pageIndex: 6,
        crop: CGRect(x: 20, y: 20, width: 802, height: 222),
        masks: [
            Mask(rect: CGRect(x: 465, y: 138, width: 126, height: 39), color: white),
            Mask(rect: CGRect(x: 615, y: 138, width: 140, height: 39), color: white),
            Mask(rect: CGRect(x: 525, y: 194, width: 245, height: 34), color: white)
        ],
        lines: [
            Line(from: CGPoint(x: 480, y: 144), to: CGPoint(x: 750, y: 144), color: timeline, width: 1.3),
            Line(from: CGPoint(x: 510, y: 194), to: CGPoint(x: 750, y: 194), color: timeline, width: 1.3)
        ]
    ),

    // 6. Excel列のうち、見出しと仮の解釈だけ。確認質問列は含めない。
    Extract(pageIndex: 8, crop: CGRect(x: 108, y: 70, width: 300, height: 386), masks: [], lines: [])
]

func sourceRect(page: PDFPage, topRect: CGRect) -> CGRect {
    let h = page.bounds(for: .mediaBox).height
    return CGRect(x: topRect.minX, y: h - topRect.maxY, width: topRect.width, height: topRect.height)
}

for extract in extracts {
    guard let page = source.page(at: extract.pageIndex) else { continue }
    let cropPDF = sourceRect(page: page, topRect: extract.crop)
    let margin: CGFloat = 24
    let maxWidth = pageSize.width - margin * 2
    let maxHeight = pageSize.height - margin * 2
    let scale = min(maxWidth / cropPDF.width, maxHeight / cropPDF.height)
    let drawSize = CGSize(width: cropPDF.width * scale, height: cropPDF.height * scale)
    let origin = CGPoint(x: (pageSize.width - drawSize.width) / 2, y: (pageSize.height - drawSize.height) / 2)

    context.beginPDFPage(nil)
    context.setFillColor(NSColor.white.cgColor)
    context.fill(mediaBox)

    context.saveGState()
    context.clip(to: CGRect(origin: origin, size: drawSize))
    context.translateBy(x: origin.x, y: origin.y)
    context.scaleBy(x: scale, y: scale)
    context.translateBy(x: -cropPDF.minX, y: -cropPDF.minY)
    page.draw(with: .mediaBox, to: context)
    context.restoreGState()

    func mapped(_ topRect: CGRect) -> CGRect {
        let relativeX = topRect.minX - extract.crop.minX
        let relativeTop = topRect.minY - extract.crop.minY
        return CGRect(
            x: origin.x + relativeX * scale,
            y: origin.y + (extract.crop.height - relativeTop - topRect.height) * scale,
            width: topRect.width * scale,
            height: topRect.height * scale
        )
    }

    for mask in extract.masks {
        context.setFillColor(mask.color.cgColor)
        context.fill(mapped(mask.rect))
    }

    for line in extract.lines {
        let x1 = origin.x + (line.from.x - extract.crop.minX) * scale
        let y1 = origin.y + (extract.crop.height - (line.from.y - extract.crop.minY)) * scale
        let x2 = origin.x + (line.to.x - extract.crop.minX) * scale
        let y2 = origin.y + (extract.crop.height - (line.to.y - extract.crop.minY)) * scale
        context.setStrokeColor(line.color.cgColor)
        context.setLineWidth(line.width * scale)
        context.move(to: CGPoint(x: x1, y: y1))
        context.addLine(to: CGPoint(x: x2, y: y2))
        context.strokePath()
    }

    context.endPDFPage()
}

context.closePDF()
print(outputURL.path)
