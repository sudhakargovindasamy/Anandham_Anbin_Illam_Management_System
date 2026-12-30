from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from typing import Iterable

from app.schemas import (
    BillCategory,
    ExtractedField,
    ExtractedLineItem,
    OcrLineToken,
    ReceiptType,
)


CATEGORY_KEYWORDS: list[tuple[BillCategory, tuple[str, ...]]] = [
    (
        "VEGETABLES",
        (
            "tomato",
            "onion",
            "small onion",
            "garlic",
            "chilli",
            "chili",
            "potato",
            "carrot",
            "cabbage",
            "beans",
            "brinjal",
            "spinach",
            "coriander",
            "vegetable",
            "greens",
            "ginger",
            "drumstick",
            "ladies finger",
            "okra",
        ),
    ),
    (
        "FLOUR_GRAINS",
        (
            "flour",
            "atta",
            "wheat",
            "rice",
            "basmati",
            "ponni",
            "maida",
            "rava",
            "semolina",
            "dal",
            "lentil",
            "grain",
            "idli",
            "idly",
            "dosa",
        ),
    ),
    (
        "MASALA_SPICES",
        (
            "masala",
            "spice",
            "turmeric",
            "jeera",
            "cumin",
            "pepper",
            "garam",
            "cardamom",
            "mustard",
            "curry powder",
        ),
    ),
    (
        "DAIRY_BEVERAGES",
        (
            "milk",
            "curd",
            "yogurt",
            "paneer",
            "butter",
            "ghee",
            "cheese",
            "aavin",
            "amul",
            "tea",
            "coffee",
            "buttermilk",
        ),
    ),
    (
        "GAS_UTILITIES",
        (
            "gas",
            "lpg",
            "cylinder",
            "indane",
            "bharatgas",
            "hp gas",
            "water can",
            "electricity",
            "refill",
        ),
    ),
    (
        "GROCERIES",
        (
            "supermarket",
            "super market",
            "grocery",
            "groceries",
            "kirana",
            "provision",
            "mart",
            "oil",
            "sugar",
            "salt",
            "soap",
            "store",
        ),
    ),
]


@dataclass
class BoxLine:
    text: str
    confidence: float
    x_min: float
    y_min: float
    x_max: float
    y_max: float

    @property
    def y_center(self) -> float:
        return (self.y_min + self.y_max) / 2.0

    @property
    def height(self) -> float:
        return max(1.0, self.y_max - self.y_min)


def group_tokens_into_rows(tokens: Iterable[OcrLineToken]) -> list[list[BoxLine]]:
    """Cluster OCR boxes into reading-order visual rows using bbox Y-overlap."""
    items: list[BoxLine] = []
    for t in tokens:
        text = (t.text or "").strip()
        if not text:
            continue
        if t.bbox and len(t.bbox) >= 4:
            xs = [pt[0] for pt in t.bbox]
            ys = [pt[1] for pt in t.bbox]
            items.append(
                BoxLine(
                    text=text,
                    confidence=float(t.confidence),
                    x_min=float(min(xs)),
                    y_min=float(min(ys)),
                    x_max=float(max(xs)),
                    y_max=float(max(ys)),
                )
            )
        else:
            idx = float(len(items) * 20)
            items.append(BoxLine(text=text, confidence=float(t.confidence), x_min=0.0, y_min=idx, x_max=100.0, y_max=idx + 16.0))

    if not items:
        return []

    items.sort(key=lambda b: (b.y_center, b.x_min))
    rows: list[list[BoxLine]] = []
    for box in items:
        placed = False
        for row in reversed(rows[-4:]):
            row_center = sum(r.y_center for r in row) / len(row)
            row_h = max(sum(r.height for r in row) / len(row), box.height)
            if abs(box.y_center - row_center) <= row_h * 0.55:
                row.append(box)
                placed = True
                break
        if not placed:
            rows.append([box])

    for row in rows:
        row.sort(key=lambda b: b.x_min)
    rows.sort(key=lambda row: sum(r.y_center for r in row) / len(row))
    return rows


def row_text(row: list[BoxLine]) -> str:
    return " ".join(b.text for b in row).strip()


def row_confidence(row: list[BoxLine]) -> float:
    if not row:
        return 0.0
    total_chars = sum(max(1, len(b.text)) for b in row)
    return sum(b.confidence * max(1, len(b.text)) for b in row) / total_chars


def _parse_float(raw: str) -> float | None:
    cleaned = raw.replace(",", "").replace(" ", "").replace("..", ".")
    # Common OCR digit fixes inside numeric tokens only.
    cleaned = cleaned.replace("O", "0").replace("o", "0").replace("l", "1").replace("I", "1")
    cleaned = re.sub(r"[^0-9.]", "", cleaned)
    if not cleaned or cleaned.count(".") > 1:
        return None
    try:
        val = float(cleaned)
    except ValueError:
        return None
    if val < 0 or val >= 1_000_000:
        return None
    return val


def _extract_vendor(rows: list[list[BoxLine]]) -> ExtractedField:
    skip_re = re.compile(
        r"(tax\s*invoice|cash\s*bill|bill\s*no|inv\s*no|invoice|gstin|tin\s*no|date\s*:|time\s*:|"
        r"land\s*line|ph\s*:|phone|tel\s*:|thank\s*you|visit\s*again|cashier|description|"
        r"mrp|qty|rate|amount|no\.\s*\d|road|nagar|chennai|puliyur|apartments|lane)",
        re.IGNORECASE,
    )
    store_re = re.compile(
        r"(super\s*market|supermarket|flour\s*shop|mart|stores?|traders|provision|bakery|"
        r"hotel|pharmacy|dairy|agencies|enterprises|fruits|vegetables|mill|shop)",
        re.IGNORECASE,
    )

    candidates: list[tuple[str, float, bool]] = []
    for row in rows[:10]:
        txt = row_text(row)
        cleaned = re.sub(r"^[^A-Za-z0-9&]+", "", txt)
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        if len(cleaned) < 4 or len(cleaned) > 90:
            continue
        if re.match(r"^[\d\s./:-]+$", cleaned):
            continue
        if skip_re.search(cleaned):
            continue
        letters = len(re.findall(r"[A-Za-z]", cleaned))
        if letters < 4:
            continue
        # Reject fragmented vertical-edge noise like "tne n"
        if re.search(r"thank|again|visil|visit", cleaned, re.IGNORECASE):
            continue
        conf = row_confidence(row)
        candidates.append((cleaned, conf, bool(store_re.search(cleaned))))

    if not candidates:
        return ExtractedField(value=None, confidence=0.0, uncertain=True, reason="Vendor name not clearly detected")

    # Prefer lines matching known store words and higher OCR confidence.
    candidates.sort(key=lambda c: (1 if c[2] else 0, c[1], len(c[0])), reverse=True)
    name, conf, is_store = candidates[0]
    uncertain = conf < 0.72 or (not is_store and conf < 0.85)
    reason = None if not uncertain else "Low OCR confidence or generic header — please verify shop name"
    return ExtractedField(value=name, confidence=round(conf, 3), uncertain=uncertain, reason=reason)


def _extract_date(
    rows: list[list[BoxLine]],
    raw_text: str,
    receipt_type: ReceiptType = "UNKNOWN",
) -> ExtractedField:
    patterns = [
        # DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
        (re.compile(r"\b(0?[1-9]|[12]\d|3[01])\s*[/|.\-]\s*(0?[1-9]|1[0-2])\s*[/|.\-]\s*(20\d{2})\b"), "DMY"),
        # YYYY-MM-DD
        (re.compile(r"\b(20\d{2})\s*[/\-]\s*(0[1-9]|1[0-2])\s*[/\-]\s*(0[1-9]|[12]\d|3[01])\b"), "YMD"),
        # DD/MM/YY
        (re.compile(r"\b(0?[1-9]|[12]\d|3[01])\s*[/.\-]\s*(0?[1-9]|1[0-2])\s*[/.\-]\s*(\d{2})\b"), "DMY2"),
    ]

    for row in rows:
        txt = row_text(row)
        conf = row_confidence(row)
        for pat, kind in patterns:
            m = pat.search(txt)
            if not m:
                continue
            try:
                if kind == "DMY":
                    d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
                elif kind == "YMD":
                    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
                else:
                    d, mo, y = int(m.group(1)), int(m.group(2)), 2000 + int(m.group(3))
                dt = datetime(y, mo, d)
                iso = dt.strftime("%Y-%m-%d")
                uncertain = conf < 0.72
                reason = None if not uncertain else "Low OCR confidence on bill date — verify DD/MM/YYYY"
                return ExtractedField(value=iso, confidence=round(conf, 3), uncertain=uncertain, reason=reason)
            except ValueError:
                continue

    # Fallback scan on full text.
    for pat, kind in patterns:
        m = pat.search(raw_text)
        if not m:
            continue
        try:
            if kind == "DMY":
                d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
            elif kind == "YMD":
                y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
            else:
                d, mo, y = int(m.group(1)), int(m.group(2)), 2000 + int(m.group(3))
            dt = datetime(y, mo, d)
            return ExtractedField(
                value=dt.strftime("%Y-%m-%d"),
                confidence=0.6,
                uncertain=True,
                reason="Date matched heuristically across lines — please verify",
            )
        except ValueError:
            continue

    # Handwritten bills often have slash strokes OCR'd as '1' (e.g., 13112/2026 -> 13/12/2026).
    if receipt_type in ("STAMP_HANDWRITTEN", "HANDWRITTEN"):
        hw_re = re.compile(r"\b(0[1-9]|[12]\d|3[01])1(0[1-9]|1[0-2])\s*[/|.\-]\s*(20\d{2})\b")
        for row in rows:
            m = hw_re.search(row_text(row))
            if not m:
                continue
            try:
                d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
                dt = datetime(y, mo, d)
                return ExtractedField(
                    value=dt.strftime("%Y-%m-%d"),
                    confidence=round(min(row_confidence(row), 0.68), 3),
                    uncertain=True,
                    reason=f"Handwritten date normalized from '{m.group(0)}' — please verify DD/MM/YYYY",
                )
            except ValueError:
                continue

    return ExtractedField(value=None, confidence=0.0, uncertain=True, reason="Bill date not found — enter manually")


def _extract_bill_meta(rows: list[list[BoxLine]]) -> tuple[ExtractedField | None, ExtractedField | None]:
    bill_no: ExtractedField | None = None
    bill_time: ExtractedField | None = None

    no_re = re.compile(r"bill\s*no\.?\s*[:\-]?\s*([A-Za-z0-9/\-]+)", re.IGNORECASE)
    time_re = re.compile(r"\b(\d{1,2}\s*:\s*\d{2}(?:\s*:\s*(?:AM|PM))?)\b", re.IGNORECASE)

    for row in rows:
        txt = row_text(row)
        conf = round(row_confidence(row), 3)
        if bill_no is None:
            m = no_re.search(txt)
            if m:
                bill_no = ExtractedField(value=m.group(1).strip(), confidence=conf, uncertain=conf < 0.7)
        if bill_time is None:
            m = time_re.search(txt)
            if m and ("time" in txt.lower() or "am" in txt.lower() or "pm" in txt.lower()):
                bill_time = ExtractedField(value=m.group(1).replace(" ", ""), confidence=conf, uncertain=conf < 0.7)
    return bill_no, bill_time


def _extract_amounts(
    rows: list[list[BoxLine]],
    receipt_type: ReceiptType = "UNKNOWN",
) -> tuple[ExtractedField, float | None, float | None]:
    gross: float | None = None
    coinage: float | None = None

    ignore_re = re.compile(
        r"(total\s*qty|no\.?\s*of\s*items|saving|cash\s*tender|cash\s*receiver|receiver|"
        r"change|balance|mrp|gstin|tin\s*no|ph\s*:|phone|land\s*line|bill\s*no|date|time)",
        re.IGNORECASE,
    )
    net_re = re.compile(
        r"(net\s*amount|net\s*amt|net\s*total|grand\s*total|amount\s*payable|bill\s*amount|total\s*payable)",
        re.IGNORECASE,
    )
    generic_total_re = re.compile(r"(sub\s*total|\btotal\b)", re.IGNORECASE)
    gross_re = re.compile(r"(gross\s*amount|gross\s*amt|sub\s*total)", re.IGNORECASE)
    coinage_re = re.compile(r"(coinage|round\s*off|rounding)", re.IGNORECASE)
    num_re = re.compile(r"(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)", re.IGNORECASE)

    best_net: tuple[float, float, str] | None = None
    best_generic: tuple[float, float, str] | None = None

    for row in rows:
        txt = row_text(row)
        conf = row_confidence(row)
        nums = [_parse_float(m.group(1)) for m in num_re.finditer(txt)]
        nums = [n for n in nums if n is not None and n > 0]

        if gross_re.search(txt) and nums:
            gross = round(nums[-1], 2)
        if coinage_re.search(txt):
            c_nums = [_parse_float(m.group(1)) for m in num_re.finditer(txt)]
            c_nums = [n for n in c_nums if n is not None and n < 5.0]
            if c_nums:
                coinage = round(c_nums[-1], 2)

        if ignore_re.search(txt):
            continue
        if net_re.search(txt) and nums:
            best_net = (round(nums[-1], 2), conf, txt)
        elif generic_total_re.search(txt) and nums:
            best_generic = (round(nums[-1], 2), conf, txt)

    if best_net is not None:
        amt, conf, _ = best_net
        # Cross-check against gross + coinage when available.
        uncertain = conf < 0.72
        reason = None
        if gross is not None and abs((gross + (coinage or 0.0)) - amt) > 1.0:
            uncertain = True
            reason = f"Net amount ({amt:.2f}) differs from gross ({gross:.2f}) + coinage — verify"
        elif uncertain:
            reason = "Low OCR confidence on Net Amount — please verify"
        return (
            ExtractedField(value=f"{amt:.2f}", confidence=round(conf, 3), uncertain=uncertain, reason=reason),
            gross,
            coinage,
        )

    if best_generic is not None:
        amt, conf, _ = best_generic
        return (
            ExtractedField(
                value=f"{amt:.2f}",
                confidence=round(conf, 3),
                uncertain=conf < 0.78,
                reason="Matched generic Total label — please verify" if conf < 0.78 else None,
            ),
            gross,
            coinage,
        )

    # Handwritten amount pattern like "200/-" or "-200/-"
    slash_re = re.compile(r"[-–—]?\s*(\d{1,6}(?:\.\d{1,2})?)\s*/\s*[-–—]")
    for row in reversed(rows):
        txt = row_text(row)
        if ignore_re.search(txt):
            continue
        m = slash_re.search(txt)
        if m:
            val = _parse_float(m.group(1))
            if val is not None and val > 0:
                conf = row_confidence(row)
                return (
                    ExtractedField(
                        value=f"{val:.2f}",
                        confidence=round(min(conf, 0.72), 3),
                        uncertain=True,
                        reason="Handwritten /- amount detected — confirm exact total",
                    ),
                    gross,
                    coinage,
                )

    # Stamp/handwritten fallback: trailing/standalone amount below header/address/date lines.
    if receipt_type in ("STAMP_HANDWRITTEN", "HANDWRITTEN"):
        addr_re = re.compile(r"(no\.|road|lane|nagar|chennai|pin|ph|phone|tel|street|floor|cross)", re.IGNORECASE)
        date_like_re = re.compile(r"\d{1,2}\s*[/|.\-1]\s*\d{1,2}\s*[/|.\-]\s*20\d{2}")
        trailing_re = re.compile(r"(?:^|\s)[-–—]?\s*([1-9]\d{1,5}(?:\.\d{1,2})?)\s*(?:/\s*[-–—]?)?\s*$")
        for row in reversed(rows):
            txt = row_text(row).strip()
            if ignore_re.search(txt) or addr_re.search(txt) or date_like_re.search(txt):
                continue
            m = trailing_re.search(txt)
            if not m:
                continue
            val = _parse_float(m.group(1))
            if val is None or val <= 0 or (2000 <= val <= 2099 and "." not in m.group(1) and len(m.group(1)) == 4):
                continue
            conf = row_confidence(row)
            return (
                ExtractedField(
                    value=f"{val:.2f}",
                    confidence=round(min(conf, 0.70), 3),
                    uncertain=True,
                    reason=f"Handwritten amount '{m.group(1)}' detected — confirm exact total",
                ),
                gross,
                coinage,
            )

    return ExtractedField(value=None, confidence=0.0, uncertain=True, reason="Total amount not detected — enter manually"), gross, coinage


def _extract_table_items(rows: list[list[BoxLine]]) -> list[ExtractedLineItem]:
    header_re = re.compile(
        r"(description|item|particulars).*(mrp|qty|oty|rate|amount|amt)|(mrp|qty|oty)\s+(rate|amount)",
        re.IGNORECASE,
    )
    stop_re = re.compile(
        r"(gross\s*amount|net\s*amount|net\s*amt|net\s*total|grand\s*total|coinage|round\s*off|"
        r"no\.?\s*of\s*items|total\s*qty|today'?s?\s*saving|saving|cash\s*tender|cash\s*receiver|"
        r"sub\s*total|cgst|sgst|discount|thank\s*you)",
        re.IGNORECASE,
    )

    header_idx = -1
    for i, row in enumerate(rows):
        if header_re.search(row_text(row)):
            header_idx = i
            break

    if header_idx == -1:
        return []

    items: list[ExtractedLineItem] = []
    num_token_re = re.compile(r"^[0-9][0-9,]*(?:\.[0-9]{1,3})?$")

    for row in rows[header_idx + 1 :]:
        txt = row_text(row)
        if not txt or re.match(r"^[-_=*.\s]{3,}$", txt):
            continue
        if stop_re.search(txt):
            break

        # Split row into leading text tokens (item name) and trailing numeric tokens.
        flat_tokens = txt.split()
        nums: list[float] = []
        split_idx = len(flat_tokens)
        for idx in range(len(flat_tokens) - 1, -1, -1):
            tok = flat_tokens[idx]
            if num_token_re.match(tok):
                parsed = _parse_float(tok)
                if parsed is not None:
                    nums.append(parsed)
                    split_idx = idx
                    continue
            break
        nums.reverse()

        name = " ".join(flat_tokens[:split_idx]).strip(" -:|.")
        if len(name) < 2 or not re.search(r"[A-Za-z]{2,}", name):
            continue

        mrp = qty = rate = amount = None
        if len(nums) >= 4:
            mrp, qty, rate, amount = nums[-4], nums[-3], nums[-2], nums[-1]
        elif len(nums) == 3:
            qty, rate, amount = nums[0], nums[1], nums[2]
        elif len(nums) == 2:
            qty, amount = nums[0], nums[1]
        elif len(nums) == 1:
            amount = nums[0]

        conf = row_confidence(row)
        uncertain = conf < 0.72
        if qty is not None and rate is not None and amount is not None:
            expected = round(qty * rate, 2)
            if abs(expected - amount) > 0.75:
                uncertain = True

        items.append(
            ExtractedLineItem(
                name=name,
                mrp=round(mrp, 2) if mrp is not None else None,
                qty=round(qty, 3) if qty is not None else None,
                rate=round(rate, 2) if rate is not None else None,
                amount=round(amount, 2) if amount is not None else None,
                confidence=round(conf, 3),
                uncertain=uncertain,
            )
        )

    return items


def _guess_category(vendor: str | None, items: list[ExtractedLineItem], raw_text: str) -> ExtractedField:
    # Check item names first (e.g., supermarket selling only vegetables should map to VEGETABLES).
    item_blob = " ".join(it.name for it in items).lower()
    if item_blob:
        counts: dict[BillCategory, int] = {}
        for cat, kws in CATEGORY_KEYWORDS:
            if cat == "GROCERIES":
                continue
            hits = sum(1 for kw in kws if kw in item_blob)
            if hits:
                counts[cat] = hits
        if counts:
            best_cat = max(counts, key=counts.get)
            return ExtractedField(
                value=best_cat,
                confidence=0.88 if counts[best_cat] >= 2 else 0.74,
                uncertain=counts[best_cat] < 2,
                reason=None if counts[best_cat] >= 2 else "Category guessed from single item keyword",
            )

    vendor_and_text = f"{vendor or ''}\n{raw_text}".lower()
    for cat, kws in CATEGORY_KEYWORDS:
        if any(kw in vendor_and_text for kw in kws):
            return ExtractedField(
                value=cat,
                confidence=0.72,
                uncertain=cat == "GROCERIES",
                reason="Matched vendor/receipt keywords — please confirm category",
            )

    return ExtractedField(value="GROCERIES", confidence=0.35, uncertain=True, reason="Defaulted to Groceries — verify category")


def build_items_summary(items: list[ExtractedLineItem]) -> str:
    if not items:
        return ""
    parts: list[str] = []
    for it in items:
        details: list[str] = []
        if it.qty is not None:
            details.append(f"{it.qty:g}")
        if it.amount is not None:
            details.append(f"Rs.{it.amount:.2f}")
        parts.append(f"{it.name} ({', '.join(details)})" if details else it.name)
    return ", ".join(parts)[:1000]


def _detect_is_bill(
    tokens: list[OcrLineToken],
    raw_text: str,
    receipt_type: ReceiptType,
    vendor: ExtractedField,
    bill_date: ExtractedField,
    total_amount: ExtractedField,
    items: list[ExtractedLineItem],
) -> tuple[bool, str | None]:
    stripped = (raw_text or "").strip()
    if len(tokens) < 2 or len(stripped) < 10:
        return False, "No readable bill text was detected. Please upload a clear receipt photo and scan again."

    lower = stripped.lower()
    score = 0

    strong_kws = (
        "cash bill",
        "tax invoice",
        "invoice",
        "receipt",
        "bill no",
        "bill:",
        "net amount",
        "gross amount",
        "grand total",
        "sub total",
        "amount payable",
        "total qty",
        "cash tender",
        "cash receiver",
        "cashier",
        "coinage",
        "today's saving",
        "gstin",
        "tin no",
        "mrp",
        "description",
        "qty",
    )
    strong_hits = sum(1 for kw in strong_kws if kw in lower)
    score += min(strong_hits, 4) * 3

    shop_kws = (
        "supermarket",
        "super market",
        "flour shop",
        "mart",
        "stores",
        "store",
        "traders",
        "provision",
        "bakery",
        "pharmacy",
        "dairy",
        "hotel",
        "agencies",
        "enterprises",
        "shop",
        "mill",
    )
    if any(kw in lower for kw in shop_kws):
        score += 2

    if total_amount.value is not None:
        score += 2
    if bill_date.value is not None:
        score += 2
    if items:
        score += 3
    if receipt_type == "STAMP_HANDWRITTEN" and vendor.value:
        score += 2

    if re.search(r"(ph\s*:|phone|tel\s*:|land\s*line|rs\.|inr|₹|\d+\s*/\s*-)", lower):
        if vendor.value or bill_date.value or total_amount.value:
            score += 1

    # Penalize obvious non-receipt documents (rosters, student lists, certificates, tables).
    non_bill_kws = (
        "female",
        "male",
        "college",
        "school",
        "student",
        "poverty",
        "do letter",
        "no parent",
        "single parent",
        "guardian",
        "aadhar",
        "aadhaar",
        "resume",
        "curriculum vitae",
        "certificate",
        "syllabus",
        "timetable",
        "attendance",
    )
    non_bill_hits = sum(1 for kw in non_bill_kws if kw in lower)
    if non_bill_hits >= 2 and strong_hits == 0:
        score -= 6

    if score >= 4:
        return True, None

    if non_bill_hits >= 2 and strong_hits == 0:
        return False, "This image looks like a list or document, not a purchase bill/receipt."
    return False, "Could not confirm this photo is a bill or receipt (missing shop, total, or bill keywords)."


def parse_receipt(
    tokens: list[OcrLineToken],
    receipt_type: ReceiptType,
) -> dict:
    rows = group_tokens_into_rows(tokens)
    raw_lines = [row_text(r) for r in rows if row_text(r)]
    raw_text = "\n".join(raw_lines)

    vendor = _extract_vendor(rows)
    bill_date = _extract_date(rows, raw_text, receipt_type)
    bill_no, bill_time = _extract_bill_meta(rows)
    total_amount, gross, coinage = _extract_amounts(rows, receipt_type)
    items = _extract_table_items(rows)
    category = _guess_category(vendor.value, items, raw_text)
    items_summary = build_items_summary(items)
    is_bill, not_bill_reason = _detect_is_bill(
        tokens, raw_text, receipt_type, vendor, bill_date, total_amount, items
    )

    # Cross-check line-item sum against gross/net when items exist.
    warnings: list[str] = []
    if not is_bill and not_bill_reason:
        warnings.append(not_bill_reason)
    if items and total_amount.value is not None:
        item_sum = sum(it.amount for it in items if it.amount is not None)
        target = gross if gross is not None else float(total_amount.value)
        if item_sum > 0 and abs(item_sum - target) > 1.5:
            warnings.append(
                f"Sum of extracted items (Rs.{item_sum:.2f}) differs from receipt total (Rs.{target:.2f}). Please verify item rows and total."
            )
            total_amount.uncertain = True

    uncertain_fields: list[str] = []
    for key, field in (
        ("vendorName", vendor),
        ("billDate", bill_date),
        ("totalAmount", total_amount),
        ("category", category),
    ):
        if field.uncertain or not field.value:
            uncertain_fields.append(key)

    if any(it.uncertain for it in items):
        uncertain_fields.append("items")

    if is_bill and receipt_type in ("STAMP_HANDWRITTEN", "HANDWRITTEN"):
        warnings.append(
            "Handwritten text detected. Local OCR cannot reliably read cursive Tamil or unclear handwriting — verify item summary, date, and amount before saving."
        )

    confs = [t.confidence for t in tokens if t.text.strip()]
    overall_conf = round(sum(confs) / len(confs), 3) if confs else 0.0

    return {
        "isBill": is_bill,
        "notBillReason": not_bill_reason,
        "vendorName": vendor,
        "billDate": bill_date,
        "totalAmount": total_amount,
        "category": category,
        "billNo": bill_no,
        "billTime": bill_time,
        "grossAmount": gross,
        "coinage": coinage,
        "items": items,
        "itemsSummary": items_summary,
        "rawText": raw_text,
        "uncertainFields": uncertain_fields,
        "warnings": warnings,
        "overallConfidence": overall_conf,
    }
