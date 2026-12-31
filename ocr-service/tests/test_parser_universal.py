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


def test_zepto_online_invoice():
    parsed = parse_receipt(
        make_tokens(
            [
                "ZEPTO MARKETPLACE PVT LTD",
                "Tax Invoice",
                "Invoice Number: ZPT-998812",
                "Order Date: 2026-12-30",
                "Item Name Qty Rate Total",
                "Fresh Coriander 100g 1 15.00 15.00",
                "Green Chilli 100g 1 18.00 18.00",
                "Curd 500g 2 35.00 70.00",
                "Delivery Fee 15.00",
                "Grand Total ₹118.00",
            ]
        ),
        "PRINTED",
    )
    assert parsed["isBill"] is True
    assert parsed["vendorName"].value == "ZEPTO MARKETPLACE PVT LTD"
    assert parsed["billNo"].value == "ZPT-998812"
    assert parsed["billDate"].value == "2026-12-30"
    assert parsed["totalAmount"].value == "118.00"
    assert len(parsed["items"]) == 3


def test_tneb_electricity_bill():
    parsed = parse_receipt(
        make_tokens(
            [
                "TANGEDCO - TNEB",
                "ELECTRICITY BILL RECEIPT",
                "Receipt No: EB-551209",
                "Bill Date: 28/12/2026",
                "Consumer No: 09-123-456-789",
                "Amount Paid: Rs. 3,420.00",
                "Status: PAID",
            ]
        ),
        "PRINTED",
    )
    assert parsed["isBill"] is True
    assert parsed["vendorName"].value == "TANGEDCO - TNEB"
    assert parsed["billNo"].value == "EB-551209"
    assert parsed["billDate"].value == "2026-12-28"
    assert parsed["totalAmount"].value == "3420.00"
    assert parsed["category"].value == "GAS_UTILITIES"


def test_provision_store_and_dairy_stop_rules():
    prov = parse_receipt(
        make_tokens(
            [
                "LAKSHMI PROVISION STORES",
                "Ph: 9840123456",
                "Date: 30.12.26",
                "Sugar 2kg 90.00",
                "Tea Powder 250g 120.00",
                "TOTAL : RS 210.00",
            ]
        ),
        "PRINTED",
    )
    assert prov["isBill"] is True
    assert prov["billDate"].value == "2026-12-30"
    assert prov["totalAmount"].value == "210.00"
    assert prov["category"].value == "GROCERIES"

    dairy = parse_receipt(
        make_tokens(
            [
                "AAVIN MILK PARLOUR",
                "CASH BILL",
                "Bill No: 308",
                "Date: 31/12/2026",
                "Item Qty Rate Amt",
                "Aavin Blue Milk 500ml 6 20.00 120.00",
                "Curd 500g 2 35.00 70.00",
                "Amount Paid 200.00",
                "Change 10.00",
                "Total Amount 190.00",
            ]
        ),
        "PRINTED",
    )
    assert dairy["isBill"] is True
    assert dairy["totalAmount"].value == "190.00"
    assert dairy["category"].value == "DAIRY_BEVERAGES"
    assert len(dairy["items"]) == 2


def test_tilted_receipt_virtual_bbox_deskew_aligns_prices():
    import math

    angle = math.radians(4.5)  # 4.5 deg phone tilt across a generic supermarket bill
    cos_a, sin_a = math.cos(angle), math.sin(angle)

    def rot_box(x0, y0, w, h):
        pts = [(x0, y0), (x0 + w, y0), (x0 + w, y0 + h), (x0, y0 + h)]
        return [[px * cos_a - py * sin_a, px * sin_a + py * cos_a] for px, py in pts]

    # Split left-side names and right-side prices into separate tilted tokens!
    rows_spec = [
        ("METRO FRESH SUPERMARKET", None),
        ("TAX INVOICE", None),
        ("Date: 31/12/2026", None),
        ("Item", "Qty Rate Amount"),
        ("1 Rice Bag 5kg", "1 320.00 320.00"),
        ("2 Cooking Oil 1L", "2 145.00 290.00"),
        ("3 Tomato Country", "1 40.00 40.00"),
        ("Total", "650.00"),
    ]
    tokens = []
    for idx, (left, right) in enumerate(rows_spec):
        y = idx * 28.0
        tokens.append(OcrLineToken(text=left, confidence=0.96, bbox=rot_box(20.0, y, 220.0, 18.0)))
        if right:
            tokens.append(OcrLineToken(text=right, confidence=0.96, bbox=rot_box(360.0, y, 160.0, 18.0)))

    parsed = parse_receipt(tokens, "PRINTED")
    assert parsed["isBill"] is True
    assert parsed["totalAmount"].value == "650.00"
    assert len(parsed["items"]) == 3
    assert round(sum(i.amount for i in parsed["items"] if i.amount is not None), 2) == 650.00


def test_opposite_tilt_pending_name_and_sac_sku_prefix():
    parsed = parse_receipt(
        make_tokens(
            [
                "CITY HARDWARE & STORES",
                "TAX INVOICE",
                "Date: 31/12/2026",
                "S.No Item Qty Rate Amount",
                "1 Soap Pack",
                "SKU:9912 2 45.00 90.00",
                "2 Dish Wash Gel",
                "SAC:3402 1 110.00 110.00",
                "Total 200.00",
            ]
        ),
        "PRINTED",
    )
    assert parsed["isBill"] is True
    assert parsed["totalAmount"].value == "200.00"
    assert len(parsed["items"]) == 2
    assert round(sum(i.amount for i in parsed["items"] if i.amount is not None), 2) == 200.00


def test_gpay_and_phonepe_valid_payment_screenshots():
    gpay = parse_receipt(
        make_tokens(
            [
                "Google Pay",
                "Paid to Sri Murugan Stores",
                "srimurugan@okicici",
                "₹540.00",
                "Completed",
                "31 Dec 2026, 12:45 PM",
                "UPI transaction ID",
                "636512345678",
            ]
        ),
        "PRINTED",
    )
    assert gpay["isBill"] is True
    assert gpay["vendorName"].value == "Sri Murugan Stores"
    assert gpay["totalAmount"].value == "540.00"
    assert gpay["billDate"].value == "2026-12-31"
    assert gpay["billNo"].value == "636512345678"

    phonepe = parse_receipt(
        make_tokens(
            [
                "PhonePe",
                "Transaction Successful",
                "Paid to KPN Fresh",
                "kpnfresh@ybl",
                "₹ 223.63",
                "30 Dec 2026",
                "UTR: 412345678901",
            ]
        ),
        "PRINTED",
    )
    assert phonepe["isBill"] is True
    assert phonepe["vendorName"].value == "KPN Fresh"
    assert phonepe["totalAmount"].value == "223.63"
    assert phonepe["billDate"].value == "2026-12-30"
    assert phonepe["billNo"].value == "412345678901"


def test_failed_or_pending_upi_screenshot_rejected():
    failed = parse_receipt(
        make_tokens(
            [
                "Google Pay",
                "Paid to Sri Murugan Stores",
                "₹540.00",
                "Payment Failed",
                "31 Dec 2026",
            ]
        ),
        "PRINTED",
    )
    assert failed["isBill"] is False
    assert "FAILED" in (failed["notBillReason"] or "").upper()


if __name__ == "__main__":
    tests = [
        test_dmart_style_comma_total_and_total_items_guard,
        test_restaurant_bill_ignores_subtotal_and_tax_rows,
        test_gas_cylinder_receipt,
        test_non_bill_photo_rejected,
        test_handwritten_bill_flags_uncertain,
        test_zepto_online_invoice,
        test_tneb_electricity_bill,
        test_provision_store_and_dairy_stop_rules,
        test_tilted_receipt_virtual_bbox_deskew_aligns_prices,
        test_opposite_tilt_pending_name_and_sac_sku_prefix,
        test_gpay_and_phonepe_valid_payment_screenshots,
        test_failed_or_pending_upi_screenshot_rejected,
    ]
    for fn in tests:
        fn()
        print(f"PASS {fn.__name__}")
    print(f"ALL {len(tests)}/{len(tests)} UNIVERSAL PARSER TESTS PASSED")
