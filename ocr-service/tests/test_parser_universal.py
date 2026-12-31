from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from app.parser import parse_receipt
from app.schemas import OcrLineToken


def make_tokens(lines: list[str], conf: float = 0.96) -> list[OcrLineToken]:
    tokens: list[OcrLineToken] = []
    for idx, line in enumerate(lines):
        y = idx * 24.0
        tokens.append(
            OcrLineToken(
                text=line,
                confidence=conf,
                bbox=[[10.0, y], [500.0, y], [500.0, y + 18.0], [10.0, y + 18.0]],
            )
        )
    return tokens


def test_dmart_style_comma_total_and_total_items_guard():
    parsed = parse_receipt(
        make_tokens(
            [
                "AVENUE SUPERMARTS DMART",
                "TAX INVOICE",
                "Invoice No: DM/2026/4491",
                "Date: 30-Dec-2026",
                "Item Qty Rate Amount",
                "Ponni Rice 25kg 1 1150.00 1150.00",
                "Toor Dal 1kg 2 150.00 300.00",
                "Total Items: 2",
                "Total Qty: 3",
                "Total Savings: 120.00",
                "Grand Total: Rs.1,450.00",
                "Thank you visit again",
            ]
        ),
        "PRINTED",
    )
    assert parsed["isBill"] is True
    assert parsed["billDate"].value == "2026-12-30"
    assert parsed["billNo"].value == "DM/2026/4491"
    assert parsed["totalAmount"].value == "1450.00"
    assert parsed["category"].value == "FLOUR_GRAINS"
    assert len(parsed["items"]) == 2


def test_restaurant_bill_ignores_subtotal_and_tax_rows():
    parsed = parse_receipt(
        make_tokens(
            [
                "SRI SARAVANA BHAVAN HOTEL",
                "Cash Memo",
                "Order No: ORD-7781",
                "Bill Dt: 31 Dec 2026",
                "Description Qty Rate Amount",
                "Idli Sambar 4 40.00 160.00",
                "Filter Coffee 4 30.00 120.00",
                "Sub Total 280.00",
                "CGST @ 2.5% 7.00",
                "SGST @ 2.5% 7.00",
                "Total Tax 14.00",
                "Net Payable Rs. 294.00/-",
                "Amount in words: Rupees Two Hundred Ninety Four",
            ]
        ),
        "PRINTED",
    )
    assert parsed["isBill"] is True
    assert parsed["vendorName"].value == "SRI SARAVANA BHAVAN HOTEL"
    assert parsed["billDate"].value == "2026-12-31"
    assert parsed["billNo"].value == "ORD-7781"
    assert parsed["totalAmount"].value == "294.00"
    assert len(parsed["items"]) == 2


def test_gas_cylinder_receipt():
    parsed = parse_receipt(
        make_tokens(
            [
                "INDANE GAS AGENCIES",
                "CASH BILL",
                "Receipt No: IND-9021",
                "Date: Dec 28, 2026",
                "Particulars Qty Amount",
                "LPG Refill 19kg Commercial 1 1785.50",
                "Total Amount: ₹ 1,785.50",
            ]
        ),
        "PRINTED",
    )
    assert parsed["isBill"] is True
    assert parsed["billDate"].value == "2026-12-28"
    assert parsed["totalAmount"].value == "1785.50"
    assert parsed["category"].value == "GAS_UTILITIES"
    assert len(parsed["items"]) == 1


def test_non_bill_photo_rejected():
    parsed = parse_receipt(
        make_tokens(
            [
                "STUDENT ATTENDANCE LIST",
                "Name Female College",
                "Priya Single parent",
                "9585068022 Namakkal",
            ]
        ),
        "UNKNOWN",
    )
    assert parsed["isBill"] is False


def test_handwritten_bill_flags_uncertain():
    parsed = parse_receipt(
        make_tokens(
            [
                "RAMESH FLOUR SHOP",
                "13/12/2026",
                "maavu -200/-",
            ],
            conf=0.80,
        ),
        "STAMP_HANDWRITTEN",
    )
    assert parsed["isBill"] is True
    assert parsed["vendorName"].value == "RAMESH FLOUR SHOP"
    assert parsed["billDate"].value == "2026-12-13"
    assert parsed["totalAmount"].value == "200.00"
    assert parsed["totalAmount"].uncertain is True
    assert parsed["category"].value == "FLOUR_GRAINS"


if __name__ == "__main__":
    tests = [
        test_dmart_style_comma_total_and_total_items_guard,
        test_restaurant_bill_ignores_subtotal_and_tax_rows,
        test_gas_cylinder_receipt,
        test_non_bill_photo_rejected,
        test_handwritten_bill_flags_uncertain,
    ]
    for fn in tests:
        fn()
        print(f"PASS {fn.__name__}")
    print(f"ALL {len(tests)}/{len(tests)} UNIVERSAL PARSER TESTS PASSED")
