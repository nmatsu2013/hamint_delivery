#!/usr/bin/env python3
"""製品台帳.xlsx の「製品一覧」をJSONへ変換する（標準ライブラリのみ）。"""

import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"


def cell_text(cell, shared):
    cell_type = cell.attrib.get("t")
    if cell_type == "inlineStr":
        return "".join(node.text or "" for node in cell.iter(f"{{{MAIN_NS}}}t"))
    value = cell.find(f"{{{MAIN_NS}}}v")
    if value is None:
        return ""
    text = value.text or ""
    return shared[int(text)] if cell_type == "s" else text


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: read-product-ledger.py <xlsx>")
    with zipfile.ZipFile(sys.argv[1]) as archive:
        shared = []
        if "xl/sharedStrings.xml" in archive.namelist():
            root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            shared = [
                "".join(node.text or "" for node in item.iter(f"{{{MAIN_NS}}}t"))
                for item in root
            ]

        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        relationships = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        targets = {
            rel.attrib["Id"]: rel.attrib["Target"]
            for rel in relationships.findall(f"{{{PKG_REL_NS}}}Relationship")
        }
        sheet_path = None
        for sheet in workbook.find(f"{{{MAIN_NS}}}sheets"):
            if sheet.attrib.get("name") == "製品一覧":
                target = targets[sheet.attrib[f"{{{REL_NS}}}id"]]
                sheet_path = target if target.startswith("xl/") else f"xl/{target.lstrip('/')}"
                break
        if not sheet_path:
            raise RuntimeError("製品一覧シートが見つかりません")

        worksheet = ET.fromstring(archive.read(sheet_path))
        products = []
        for row in worksheet.findall(f".//{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row"):
            row_no = int(row.attrib["r"])
            if row_no == 1:
                continue
            values = {}
            for cell in row.findall(f"{{{MAIN_NS}}}c"):
                column = re.match(r"[A-Z]+", cell.attrib["r"]).group(0)
                values[column] = cell_text(cell, shared).strip()
            if not values.get("H"):
                continue
            products.append(
                {
                    "row": row_no,
                    "supplier": values.get("A", ""),
                    "category": values.get("E", ""),
                    "classification2": values.get("F", ""),
                    "ledgerProductNo": values.get("G", ""),
                    "productName": values.get("H", ""),
                    "newPrice": values.get("I", ""),
                    # B（在庫確認等）とJ（送付・送料の書き方）は依頼により取り込まない。
                    "unitPrice": values.get("K", ""),
                    "shippingFeeNote": values.get("L", ""),
                    "productSpec": values.get("M", ""),
                    "uspNeedle": values.get("N", ""),
                    "threadLength": values.get("O", ""),
                    "shelfLife": values.get("P", ""),
                    "unit": values.get("Q", ""),
                    "productNameEn": values.get("R", ""),
                    "note": values.get("S", ""),
                    "englishUnit": values.get("T", ""),
                    "piecesPerUnit": values.get("U", ""),
                    "priceNote": values.get("V", ""),
                    "quantityDiscount": values.get("W", ""),
                    "packagingNote": values.get("X", ""),
                    "manufacturer": values.get("Y", ""),
                    "annualQuantityDiscount": values.get("Z", ""),
                    "referencePrice": values.get("AA", ""),
                    "oldShippingFeeNote": values.get("AB", ""),
                    "revisedShippingFeeNote": values.get("AF", ""),
                    "alternateProductNameEn": values.get("AG", ""),
                    "revisedProductNo": values.get("AH", ""),
                    "annualQuantityCode": values.get("AI", ""),
                }
            )
        json.dump(products, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
