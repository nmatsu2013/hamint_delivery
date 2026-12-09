import Foundation
import PDFKit
import AppKit

let input = URL(fileURLWithPath: "spec/meet.pdf")
let output = URL(fileURLWithPath: "answer.pdf")

guard let document = PDFDocument(url: input),
      let page = document.page(at: document.pageCount - 1) else {
    fatalError("spec/meet.pdf を開けません")
}

// 最終ページの回答欄。値はページ上端からの座標（pt）。
let answers: [Int: String] = [
    1: "当社（自社）が地方厚生局へ\n輸入確認申請を行う",
    2: "見積機能は作らない\n（業務は受注起点）",
    4: "在庫・入庫管理は対象外\n（メーカーから直送）",
    6: "顧客ごとに複数名義を登録し、\n名称パターンで照合する",
    8: "止めない。未入金で配達日を\n入れる場合は警告のみ",
    13: "可。月締め顧客は入金前でも\n発注・配達を止めない",
    15: "顧客別単価を優先。なければ\n標準単価×顧客別割引率（年1回）",
    16: "決済手数料は請求計算に含めない\n（送料等は引き続き要確認）",
    19: "手数料差引は扱わず、請求額面と\n同額が入金される前提",
    24: "決済手数料はシステムで扱わない",
    29: "営業担当には仕入価格を表示しない",
    30: "管理者・事務・営業の3役割。\nExcel管理表は廃止しシステム管理"
]

let pageHeight = page.bounds(for: .mediaBox).height
let rowTop: CGFloat = 101.0
let rowHeight: CGFloat = 24.0
let answerLeftX: CGFloat = 229.0
let answerRightX: CGFloat = 622.0
let answerWidth: CGFloat = 181.0

for (number, text) in answers {
    let rightColumn = number >= 16
    let row = rightColumn ? number - 16 : number - 1
    let top = rowTop + CGFloat(row) * rowHeight + 1.5
    let height: CGFloat = rowHeight - 3.0
    let rect = CGRect(
        x: rightColumn ? answerRightX : answerLeftX,
        y: pageHeight - top - height,
        width: answerWidth,
        height: height
    )
    let annotation = PDFAnnotation(bounds: rect, forType: .freeText, withProperties: nil)
    annotation.contents = text
    annotation.font = NSFont(name: "HiraginoSans-W5", size: 6.4)
        ?? NSFont.systemFont(ofSize: 6.4, weight: .medium)
    annotation.fontColor = .black
    annotation.color = .clear
    annotation.interiorColor = .clear
    annotation.alignment = .left
    page.addAnnotation(annotation)
}

guard document.write(to: output) else {
    fatalError("answer.pdf を保存できません")
}
print(output.path)
