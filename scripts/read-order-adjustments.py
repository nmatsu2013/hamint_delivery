#!/usr/bin/env python3
"""製品台帳.xlsx の送料・値引きシートを受注調整項目のJSONへ変換する。"""

import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
TARGET_SHEETS = {
    "送料": ("shipping", "SHIP"),
    "カニューレ値引き": ("discount", "DISC-CAN"),
    "りんかす送料値引き": ("discount", "DISC-LINKUS"),
}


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
        raise SystemExit("usage: read-order-adjustments.py <xlsx>")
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
        items = []
        for sheet in workbook.find(f"{{{MAIN_NS}}}sheets"):
            sheet_name = sheet.attrib.get("name", "")
            if sheet_name not in TARGET_SHEETS:
                continue
            line_type, prefix = TARGET_SHEETS[sheet_name]
            target = targets[sheet.attrib[f"{{{REL_NS}}}id"]]
            sheet_path = target if target.startswith("xl/") else f"xl/{target.lstrip('/')}"
            worksheet = ET.fromstring(archive.read(sheet_path))
            sequence = 0
            for row in worksheet.findall(f".//{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row"):
                values = {}
                for cell in row.findall(f"{{{MAIN_NS}}}c"):
                    column = re.match(r"[A-Z]+", cell.attrib["r"]).group(0)
                    values[column] = cell_text(cell, shared).strip()
                raw_amount = values.get("C", "").replace(",", "").replace("，", "").strip()
                if not re.fullmatch(r"-?\d+(?:\.\d+)?", raw_amount):
                    continue
                amount = float(raw_amount)
                if (line_type == "shipping" and amount < 0) or (line_type == "discount" and amount > 0):
                    continue
                sequence += 1
                range_label = values.get("A", "")
                base_name = values.get("B", "") or ("送料" if line_type == "shipping" else "値引き")
                description = values.get("D", "").replace("\n", " ").strip()
                if sheet_name == "カニューレ値引き":
                    name = f"{base_name.strip()} {description or range_label}".strip()
                elif sheet_name == "りんかす送料値引き":
                    name = f"{description or base_name}（{range_label}種類）".strip()
                else:
                    name = base_name.strip()
                items.append({
                    "productCode": f"{prefix}-{sequence:03d}",
                    "productName": name,
                    "productNameEn": values.get("D", "") if line_type == "shipping" else values.get("E", ""),
                    "amount": int(amount) if amount.is_integer() else amount,
                    "orderLineType": line_type,
                    "sourceSheet": sheet_name,
                    "sourceRow": int(row.attrib["r"]),
                    "rangeLabel": range_label,
                    "description": description,
                })
        json.dump(items, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
