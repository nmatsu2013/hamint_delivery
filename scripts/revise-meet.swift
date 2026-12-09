import Foundation
import PDFKit
import AppKit

let input = URL(fileURLWithPath: "spec/meet.pdf")
let output = URL(fileURLWithPath: "spec/meet_revised.pdf")

guard let document = PDFDocument(url: input) else {
    fatalError("spec/meet.pdf を開けません")
}

let fontName = "HiraginoSans-W5"
let textColor = NSColor(calibratedRed: 0.10, green: 0.14, blue: 0.22, alpha: 1)

func topRect(page: PDFPage, x: CGFloat, top: CGFloat, width: CGFloat, height: CGFloat) -> CGRect {
    let pageHeight = page.bounds(for: .mediaBox).height
    return CGRect(x: x, y: pageHeight - top - height, width: width, height: height)
}

func cover(_ page: PDFPage, rect: CGRect, color: NSColor = .white) {
    let background = PDFAnnotation(bounds: rect, forType: .square, withProperties: nil)
    let border = PDFBorder()
    border.lineWidth = 0
    background.border = border
    background.color = color
    background.interiorColor = color
    page.addAnnotation(background)
}

func write(
    _ page: PDFPage,
    text: String,
    rect: CGRect,
    size: CGFloat,
    color: NSColor = textColor,
    alignment: NSTextAlignment = .left
) {
    let annotation = PDFAnnotation(bounds: rect, forType: .freeText, withProperties: nil)
    annotation.contents = text
    annotation.font = NSFont(name: fontName, size: size)
        ?? NSFont.systemFont(ofSize: size, weight: .medium)
    annotation.fontColor = color
    annotation.color = .clear
    annotation.interiorColor = .clear
    annotation.alignment = alignment
    page.addAnnotation(annotation)
}

// --- 2ページ目「全体の流れ」 ---
guard let flowPage = document.page(at: 1) else { fatalError("2ページ目がありません") }

// ⑥ 薬監 → ⑥ 輸入確認
var rect = topRect(page: flowPage, x: 638, top: 106, width: 58, height: 18)
cover(flowPage, rect: rect)
write(flowPage, text: "⑥ 輸入確認", rect: rect, size: 8.0, alignment: .center)

// 薬監書類を送付 → 輸入確認申請
rect = topRect(page: flowPage, x: 619, top: 279, width: 76, height: 25)
cover(flowPage, rect: rect)
write(flowPage, text: "輸入確認申請", rect: rect, size: 8.0, alignment: .center)

// 確認して返送 → 申請内容の審査・輸入確認証の交付
rect = topRect(page: flowPage, x: 619, top: 337, width: 78, height: 28)
cover(flowPage, rect: rect)
write(flowPage, text: "申請内容を審査\n輸入確認証を交付", rect: rect, size: 6.2, alignment: .center)

// 薬監提出 → 輸入確認証の提出（地方厚生局レーンの背景色に合わせる）
let bureauBackground = NSColor(calibratedRed: 0.956, green: 0.966, blue: 0.978, alpha: 1)
rect = topRect(page: flowPage, x: 748, top: 350, width: 47, height: 22)
cover(flowPage, rect: rect, color: bureauBackground)
write(flowPage, text: "輸入確認証\nを提出", rect: rect, size: 6.0, color: NSColor.darkGray, alignment: .left)

// Q9 の縦矢印（事務担当 → 韓国メーカー）へラベルを追加。
rect = topRect(page: flowPage, x: 565, top: 350, width: 50, height: 16)
write(flowPage, text: "AWBを通知", rect: rect, size: 7.0, color: NSColor.darkGray, alignment: .left)

func patch(
    pageIndex: Int,
    x: CGFloat,
    top: CGFloat,
    width: CGFloat,
    height: CGFloat,
    text: String,
    size: CGFloat,
    background: NSColor = .white,
    alignment: NSTextAlignment = .left
) {
    guard let page = document.page(at: pageIndex) else { return }
    let area = topRect(page: page, x: x, top: top, width: width, height: height)
    cover(page, rect: area, color: background)
    write(page, text: text, rect: area, size: size, alignment: alignment)
}

// --- 3ページ目「Excelに合わせて決めたこと」 ---
let arrowBackground = NSColor(calibratedRed: 0.935, green: 0.950, blue: 0.970, alpha: 1)
patch(pageIndex: 2, x: 548, top: 127, width: 78, height: 43,
      text: "輸入確認", size: 7.8, background: arrowBackground, alignment: .center)
patch(pageIndex: 2, x: 157, top: 382, width: 285, height: 39,
      text: "輸入確認申請を行い、交付された輸入確認証を\n輸送業者へ提出（AF〜AI）。通関は宅配業者", size: 7.2)
patch(pageIndex: 2, x: 626, top: 382, width: 178, height: 39,
      text: "輸入確認の記録に置き換える", size: 7.5)
let noteBackground = NSColor(calibratedRed: 0.925, green: 0.950, blue: 0.995, alpha: 1)
patch(pageIndex: 2, x: 300, top: 456, width: 290, height: 24,
      text: "残る確認：輸入確認申請の申請者（輸入者）は誰か", size: 6.8, background: noteBackground)

// --- 5ページ目「工程ごとの確認」 ---
patch(pageIndex: 4, x: 214, top: 27, width: 280, height: 28,
      text: "発注・輸入確認・直送配達・月締め", size: 11.0)
patch(pageIndex: 4, x: 275, top: 88, width: 115, height: 25,
      text: "⑥ 輸入確認", size: 9.0)
let cardBackground = NSColor(calibratedRed: 0.955, green: 0.965, blue: 0.980, alpha: 1)
patch(pageIndex: 4, x: 243, top: 139, width: 160, height: 57,
      text: "輸入確認申請 → 審査・交付 →\n輸入確認証を輸送業者へ提出。\n提出しないと通関できない。", size: 7.6, background: cardBackground)
patch(pageIndex: 4, x: 274, top: 209, width: 126, height: 39,
      text: "輸入確認が不要な製品は\nあるか。どれか", size: 7.4)

// --- 6ページ目「請求額の計算」 ---
let feeBackground = NSColor(calibratedRed: 1.0, green: 0.965, blue: 0.965, alpha: 1)
patch(pageIndex: 5, x: 494, top: 91, width: 98, height: 41,
      text: "輸入確認・\n代行手数料", size: 9.0, background: feeBackground, alignment: .center)
patch(pageIndex: 5, x: 77, top: 315, width: 342, height: 24,
      text: "送料・輸入確認や輸入代行の手数料を請求に入れるか。入れるなら金額の決め方", size: 7.2)

// --- 9〜11ページ目 ---
patch(pageIndex: 8, x: 110, top: 248, width: 135, height: 23,
      text: "発注書の● ／ 輸入確認の●", size: 8.0)
patch(pageIndex: 9, x: 388, top: 335, width: 228, height: 25,
      text: "□ 輸入確認申請書類一式（見本）", size: 8.2)
patch(pageIndex: 10, x: 84, top: 107, width: 146, height: 20,
      text: "輸入確認申請の申請者（輸入者）", size: 7.2)
patch(pageIndex: 10, x: 84, top: 326, width: 145, height: 20,
      text: "輸入確認が不要な製品", size: 8.0)

guard document.write(to: output) else {
    fatalError("spec/meet_revised.pdf を保存できません")
}
print(output.path)
