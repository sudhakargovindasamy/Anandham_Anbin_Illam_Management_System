from __future__ import annotations

import math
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


def estimate_skew_from_tokens(tokens: Iterable[OcrLineToken], max_deg: float = 12.0) -> float:
    """Estimate receipt text-line tilt angle (degrees) directly from OCR token bounding boxes."""
    angles: list[float] = []
    for t in tokens:
        if not t.bbox or len(t.bbox) < 4 or len((t.text or "").strip()) < 3:
            continue
        p0, p1 = t.bbox[0], t.bbox[1]
        dx = float(p1[0]) - float(p0[0])
        dy = float(p1[1]) - float(p0[1])
        seg_len = math.hypot(dx, dy)
        if seg_len < 30.0:
            continue
        ang = math.degrees(math.atan2(dy, dx))
        if abs(ang) <= max_deg:
            angles.append(ang)
    if len(angles) < 3:
        return 0.0
    angles.sort()
    mid = len(angles) // 2
    median = angles[mid] if len(angles) % 2 == 1 else (angles[mid - 1] + angles[mid]) / 2.0
    return float(median) if abs(median) >= 0.4 else 0.0


def group_tokens_into_rows(tokens: Iterable[OcrLineToken]) -> list[list[BoxLine]]:
    """Cluster OCR boxes into reading-order visual rows using bbox-deskewed Y-overlap.

    Virtually de-rotates token coordinates using the median angle of detected text boxes
    so tilted phone photos align left-side item names with right-side prices on the same row.
    """
    token_list = list(tokens)
    skew_deg = estimate_skew_from_tokens(token_list)
    cos_a = math.cos(math.radians(-skew_deg))
    sin_a = math.sin(math.radians(-skew_deg))

    items: list[BoxLine] = []
    for t in token_list:
        text = (t.text or "").strip()
        if not text:
            continue
        if t.bbox and len(t.bbox) >= 4:
            if abs(skew_deg) >= 0.4:
                rot_pts = [
                    (float(pt[0]) * cos_a - float(pt[1]) * sin_a, float(pt[0]) * sin_a + float(pt[1]) * cos_a)
                    for pt in t.bbox
                ]
                xs = [p[0] for p in rot_pts]
                ys = [p[1] for p in rot_pts]
            else:
                xs = [float(pt[0]) for pt in t.bbox]
                ys = [float(pt[1]) for pt in t.bbox]
            items.append(
                BoxLine(
                    text=text,
                    confidence=float(t.confidence),
                    x_min=min(xs),
                    y_min=min(ys),
                    x_max=max(xs),
                    y_max=max(ys),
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
        r"(tax\s*invo\s*[i1l]?\s*ce|taxinvo\s*[i1l]?\s*ce|cash\s*bill|cash\s*memo|memo\s*no|bill\s*no|bill\s*dt|"
        r"inv\s*no|invoice|gstin|gst\s*no|fssai|tin\s*no|cin\s*:|pan\s*:|reg\s*no|outlet\s*:|till\s*no|"
        r"order\s*no|token\s*no|table\s*no|consumer\s*no|status\s*:|waiter|steward|operator|customer\s*no|payment\s*method|"
        r"grand\s*total|net\s*amount|net\s*payable|sub\s*total|amount\s*paid|delivery\s*fee|round\s*off|rounding|"
        r"date\s*:|time\s*:|land\s*line|ph\s*:|phone|tel\s*:|email|www\.|\.com\b|\.in\b|"
        r"thank\s*you|visit\s*again|cashier|welcome|download|description|mrp|qty|rate|amount|"
        r"no\.\s*\d|main\s*rd|road|street|cross|floor|block|opp\.|near\s+|nagar|chennai|colony|"
        r"puliyur|apartments|lane|united\s*india|pincode|pin\s*code|tamil\s*nadu|tamilnadu)",
        re.IGNORECASE,
    )
    store_re = re.compile(
        r"(super\s*market|supermarket|flour\s*shop|mart|stores?|traders|provision|bakery|"
        r"hotel|restaurant|cafe|pharmacy|medicals?|dairy|agencies|enterprises|fruits|vegetables|mill|shop|fresh|bazaar|hyper|gas)",
        re.IGNORECASE,
    )
    invoice_marker_re = re.compile(r"(tax\s*invo\s*[i1l]?\s*ce|taxinvo\s*[i1l]?\s*ce|cash\s*bill|cash\s*memo|gstin|fssai)", re.IGNORECASE)

    # Combine short stacked brand-logo rows ONLY when an explicit invoice/bill marker appears below them (e.g., "KPN" + "fresh" before "TAX INVOICE").
    header_stop = -1
    for idx, row in enumerate(rows[:6]):
        if invoice_marker_re.search(row_text(row)):
            header_stop = idx
            break
    if 2 <= header_stop <= 3:
        parts = []
        confs = []
        for row in rows[:header_stop]:
            txt = re.sub(r"^[^A-Za-z0-9&]+", "", row_text(row))
            txt = re.sub(r"\s+", " ", txt).strip()
            if 2 <= len(txt) <= 24 and not skip_re.search(txt) and re.search(r"[A-Za-z]{2,}", txt):
                parts.append(txt)
                confs.append(row_confidence(row))
        if len(parts) >= 2:
            combined = re.sub(r"\b([A-Z])\.(?=[A-Z])", r"\1", " ".join(parts)).strip()
            combined = re.sub(r"\s+", " ", combined)
            avg_conf = sum(confs) / len(confs)
            if 4 <= len(combined) <= 60 and store_re.search(combined):
                return ExtractedField(value=combined, confidence=round(avg_conf, 3), uncertain=avg_conf < 0.72, reason=None)

    candidates: list[tuple[str, float, bool, int]] = []
    for row_idx, row in enumerate(rows[:10]):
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
        digits = len(re.findall(r"\d", cleaned))
        if letters < 4 or digits >= 6:
            continue
        # Reject fragmented vertical-edge noise like "tne n"
        if re.search(r"thank|again|visil|visit", cleaned, re.IGNORECASE):
            continue
        conf = row_confidence(row)
        candidates.append((cleaned, conf, bool(store_re.search(cleaned)), row_idx))

    if not candidates:
        return ExtractedField(value=None, confidence=0.0, uncertain=True, reason="Vendor name not clearly detected")

    # Prefer known store keywords, higher confidence, and topmost header row.
    candidates.sort(key=lambda c: (1 if c[2] else 0, round(c[1], 2), -c[3]), reverse=True)
    name, conf, is_store, _ = candidates[0]
    uncertain = conf < 0.72 or (not is_store and conf < 0.85)
    reason = None if not uncertain else "Low OCR confidence or generic header — please verify shop name"
    return ExtractedField(value=name, confidence=round(conf, 3), uncertain=uncertain, reason=reason)


_MONTH_MAP = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}


def _extract_date(
    rows: list[list[BoxLine]],
    raw_text: str,
    receipt_type: ReceiptType = "UNKNOWN",
) -> ExtractedField:
    # Allow date glued to label or trailing time (e.g., "InvoiceDate:30/12/2026659PM").
    patterns = [
        (re.compile(r"(?<!\d)(0?[1-9]|[12]\d|3[01])\s*[/|.\-]\s*(0?[1-9]|1[0-2])\s*[/|.\-]\s*(20[2-3]\d)(?!\d{3,4})"), "DMY"),
        (re.compile(r"(?<!\d)(20[2-3]\d)\s*[/\-]\s*(0[1-9]|1[0-2])\s*[/\-]\s*(0[1-9]|[12]\d|3[01])(?!\d)"), "YMD"),
        (re.compile(r"\b(0?[1-9]|[12]\d|3[01])\s*[\s\-/.]\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[\s,\-/.]+(20[2-3]\d|\d{2})\b", re.IGNORECASE), "DMONY"),
        (re.compile(r"\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[\s.\-]+(0?[1-9]|[12]\d|3[01])[\s,]+(20[2-3]\d)\b", re.IGNORECASE), "MONDY"),
        (re.compile(r"\b(0?[1-9]|[12]\d|3[01])\s*[/.\-]\s*(0?[1-9]|1[0-2])\s*[/.\-]\s*(\d{2})\b"), "DMY2"),
    ]
    time_glue_re = re.compile(r"(20[2-3]\d)(?:\s*\d{1,2}\s*:?\s*\d{2}\s*(?:AM|PM))", re.IGNORECASE)

    def _parse_match(m: re.Match[str], kind: str) -> tuple[int, int, int] | None:
        if kind == "DMY":
            return int(m.group(1)), int(m.group(2)), int(m.group(3))
        if kind == "YMD":
            return int(m.group(3)), int(m.group(2)), int(m.group(1))
        if kind == "DMONY":
            mo = _MONTH_MAP.get(m.group(2).lower())
            if not mo:
                return None
            yr_raw = int(m.group(3))
            return int(m.group(1)), mo, (2000 + yr_raw if yr_raw < 100 else yr_raw)
        if kind == "MONDY":
            mo = _MONTH_MAP.get(m.group(1).lower())
            if not mo:
                return None
            return int(m.group(2)), mo, int(m.group(3))
        return int(m.group(1)), int(m.group(2)), 2000 + int(m.group(3))

    for row in rows:
        raw_r = row_text(row)
        txt = time_glue_re.sub(r"\1 ", raw_r)
        conf = row_confidence(row)
        for pat, kind in patterns:
            m = pat.search(txt)
            if not m:
                continue
            try:
                parsed_dmy = _parse_match(m, kind)
                if not parsed_dmy:
                    continue
                d, mo, y = parsed_dmy
                dt = datetime(y, mo, d)
                # Guard against future bogus year from smeared pen ink (e.g., 2029659PM -> 2029).
                if y > datetime.now().year + 1:
                    continue
                iso = dt.strftime("%Y-%m-%d")
                stale_year = y < datetime.now().year - 1
                uncertain = conf < 0.72 or stale_year
                reason = (
                    f"Year '{y}' looks older than expected — please verify bill date"
                    if stale_year
                    else (None if not uncertain else "Low OCR confidence on bill date — verify DD/MM/YYYY")
                )
                return ExtractedField(value=iso, confidence=round(conf, 3), uncertain=uncertain, reason=reason)
            except ValueError:
                continue

    # Fallback scan on full text.
    norm_full = time_glue_re.sub(r"\1 ", raw_text)
    for pat, kind in patterns:
        m = pat.search(norm_full)
        if not m:
            continue
        try:
            parsed_dmy = _parse_match(m, kind)
            if not parsed_dmy:
                continue
            d, mo, y = parsed_dmy
            if y > datetime.now().year + 1:
                continue
            dt = datetime(y, mo, d)
            return ExtractedField(
                value=dt.strftime("%Y-%m-%d"),
                confidence=0.6,
                uncertain=True,
                reason="Date matched heuristically across lines — please verify",
            )
        except ValueError:
            continue

    # Fallback for pen-smudged last year digit glued to time (e.g. "30/12/2029659 PM" -> flag date uncertain).
    smudged_re = re.compile(r"(0?[1-9]|[12]\d|3[01])\s*[/|.\-]\s*(0?[1-9]|1[0-2])\s*[/|.\-]\s*(202\d)\d{2,3}\s*(?:AM|PM)", re.IGNORECASE)
    for row in rows:
        m = smudged_re.search(row_text(row))
        if m:
            try:
                d, mo = int(m.group(1)), int(m.group(2))
                y = min(int(m.group(3)), datetime.now().year)
                dt = datetime(y, mo, d)
                return ExtractedField(
                    value=dt.strftime("%Y-%m-%d"),
                    confidence=0.58,
                    uncertain=True,
                    reason=f"Year partially obscured near time ('{m.group(0)}') — verify exact year",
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

    no_re = re.compile(
        r"(?:bill|inv(?:oice)?|receipt|memo|cash\s*memo|order)\s*(?:number|num|no|#)\.?\s*[:\-]?\s*([A-Za-z0-9/\-]{2,32})",
        re.IGNORECASE,
    )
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
        r"(total\s*qty|total\s*items?|total\s*units?|total\s*nos?|total\s*pcs?|total\s*discount|"
        r"total\s*tax|total\s*gst|total\s*cgst|total\s*sgst|total\s*igst|total\s*savings?|no\.?\s*of\s*items|"
        r"saving|cash\s*tender|cash\s*receiver|receiver|change|balance|mrp|gstin|tin\s*no|ph\s*:|phone|"
        r"land\s*line|bill\s*no|date|time|taxable|cgst|sgst|igst|cess|tax\s*%)",
        re.IGNORECASE,
    )
    net_re = re.compile(
        r"(net\s*amount|net\s*amt|net\s*total|net\s*payable|grand\s*total|amount\s*payable|total\s*payable|"
        r"amount\s*paid|total\s*paid|paid\s*amount|bill\s*amount|bill\s*total|amount\s*due|total\s*amount)",
        re.IGNORECASE,
    )
    exact_total_re = re.compile(r"(?<!sub\s)(?<!sub)\btotal\b", re.IGNORECASE)
    sub_total_re = re.compile(r"sub\s*total", re.IGNORECASE)
    gross_re = re.compile(r"(gross\s*amount|gross\s*amt|sub\s*total)", re.IGNORECASE)
    coinage_re = re.compile(r"(coinage|round\s*off|rounding)", re.IGNORECASE)
    # Match clean standalone numeric tokens (with optional currency prefix & optional /-), never digits inside words like "IS9S" or "%81".
    num_re = re.compile(r"(?:^|[\s:₹天]|(?:rs\.?|inr)\s*)([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?=$|[\s/])", re.IGNORECASE)

    best_net: tuple[float, float, str] | None = None
    best_exact: tuple[float, float, str] | None = None
    best_subtotal: tuple[float, float, str] | None = None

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
        elif sub_total_re.search(txt) and nums:
            best_subtotal = (round(nums[-1], 2), conf, txt)
        elif exact_total_re.search(txt) and nums:
            best_exact = (round(nums[-1], 2), conf, txt)

    best_generic = best_exact if best_exact is not None else best_subtotal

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
        r"(description|l?items?|noltems|particulars|mkt\s*pric[eo]|unit\s*price|mrp).*(qty|oty|jty|rate|unit|gst|total|amount|amt)"
        r"|(mrp|qty|oty|jty)\s+(rate|unit|amount|total)",
        re.IGNORECASE,
    )
    stop_re = re.compile(
        r"(gross\s*amount|net\s*amount|net\s*amt|net\s*total|net\s*payable|grand\s*total|coinage|round\s*off|rounding|"
        r"amount\s*paid|paid\s*amount|total\s*paid|change\b|balance\s*due|delivery\s*fee|packing\s*charge|handling\s*fee|platform\s*fee|"
        r"no\.?\s*of\s*items|total\s*qty|total\s*items?|total\s*units?|total\s*pcs?|total\s*disc(?:ount)?|total\s*tax|total\s*gst|"
        r"today'?s?\s*saving|your\s*saving|saving|cash\s*tender|cash\s*receiver|tendered|"
        r"sub\s*total|tax\s*%|taxable|cgst|sgst|igst|discount|amount\s*in\s*words|in\s*words|^rupees\s+|"
        r"card\s*payment|upi\s*ref|paid\s*via|authorized|signature|e\.\s*&\s*o\.e|subject\s*to|thank\s*you)",
        re.IGNORECASE,
    )
    noise_re = re.compile(
        r"^(?:7?\s*mrp|i?\s*mrp|price|unit\s*price|(?:hsn|sac|sku|ean|barcode)\s*(?:no\.?|code)?\s*[:.\-]?\s*[\w.\-/]*|s\.?\s*no)$",
        re.IGNORECASE,
    )
    meta_prefix_re = re.compile(
        r"^(?:hsn|sac|sku|ean|barcode|item\s*code)\s*(?:no\.?|code)?\s*[:.\-]?\s*[\d.\-/]+\s*",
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
    # Match numeric token (allowing trailing GST % glued onto rate like "49.505%" or "33.000%").
    num_token_re = re.compile(r"^[(\[]?[0-9][0-9,]*(?:\.[0-9]{1,3})?%?[)\]]?$")
    pending_nums: list[tuple[list[float], bool, float]] = []
    pending_names: list[tuple[str, float]] = []

    def _split_trailing_nums(line_text: str) -> tuple[str, list[float], bool]:
        flat_tokens = line_text.split()
        parsed_nums: list[float] = []
        split_idx = len(flat_tokens)
        found_gst = False
        for idx in range(len(flat_tokens) - 1, -1, -1):
            tok = flat_tokens[idx]
            if tok.endswith("%") or re.match(r"^\d+\.\d{2}[05]%$", tok):
                found_gst = True
                if re.match(r"^\d+\.\d{2}[05]%$", tok):
                    rate_val = _parse_float(tok[:-2])
                    if rate_val is not None:
                        parsed_nums.append(rate_val)
                split_idx = idx
                continue
            if re.match(r"^[(\[]?\.\d{1,3}[)\]]?$", tok):
                parsed = _parse_float("0" + tok.strip("()[]"))
                if parsed is not None:
                    parsed_nums.append(parsed)
                    split_idx = idx
                    continue
            if num_token_re.match(tok):
                cleaned_tok = tok.strip("()[]%")
                parsed = _parse_float(cleaned_tok)
                if parsed is not None:
                    parsed_nums.append(parsed)
                    split_idx = idx
                    continue
            break
        parsed_nums.reverse()
        return " ".join(flat_tokens[:split_idx]).strip(" -:|."), parsed_nums, found_gst

    def _build_item(item_name: str, nums_list: list[float], gst_flag: bool, conf_val: float) -> ExtractedLineItem | None:
        mrp = qty = rate = amount = None
        if len(nums_list) >= 4:
            mrp, qty, rate, amount = nums_list[-4], nums_list[-3], nums_list[-2], nums_list[-1]
        elif len(nums_list) == 3:
            qty, rate, amount = nums_list[0], nums_list[1], nums_list[2]
        elif len(nums_list) == 2:
            qty, amount = nums_list[0], nums_list[1]
        elif len(nums_list) == 1:
            amount = nums_list[0]
        if amount is None or amount <= 0:
            return None
        unc = conf_val < 0.72
        if qty is not None and rate is not None and amount is not None and not gst_flag:
            if abs(round(qty * rate, 2) - amount) > 0.75:
                unc = True
        return ExtractedLineItem(
            name=item_name,
            mrp=round(mrp, 2) if mrp is not None else None,
            qty=round(qty, 3) if qty is not None else None,
            rate=round(rate, 2) if rate is not None else None,
            amount=round(amount, 2) if amount is not None else None,
            confidence=round(conf_val, 3),
            uncertain=unc,
        )

    for row in rows[header_idx + 1 :]:
        txt = row_text(row)
        if not txt or re.match(r"^[-_=*.\s]{3,}$", txt):
            continue
        if stop_re.search(txt):
            break
        if re.match(r"^total\b", txt, re.IGNORECASE):
            break
        if re.match(r"^[\d.]+\s*$", txt):
            continue

        # Handle merged metadata prefixes (HSN/SAC/SKU/EAN/Barcode) on item rows or tilted orphan prices.
        txt = meta_prefix_re.sub("", txt).strip()
        if not txt:
            continue
        if noise_re.match(txt):
            continue

        conf = row_confidence(row)
        name, nums, has_gst_pct = _split_trailing_nums(txt)
        is_numbered_row = bool(re.match(r"^\d{1,2}\s+[A-Za-z]", name))
        name_no_sno = re.sub(r"^\d{1,2}\s+(?=[A-Za-z])", "", name).strip()

        # Orphan numeric row shifted by tilt: pair with waiting numbered name (opposite tilt) or save for next name.
        if nums and (len(name_no_sno) < 2 or not re.search(r"[A-Za-z]{2,}", name_no_sno)):
            if pending_names:
                p_name, p_conf = pending_names.pop(0)
                built = _build_item(p_name, nums, has_gst_pct, min(conf, p_conf))
                if built is not None:
                    items.append(built)
            else:
                pending_nums.append((nums, has_gst_pct, conf))
            continue

        # Item-name-only row matching previously skewed orphan numbers -> pair them!
        if not nums and pending_nums and name_no_sno and re.search(r"[A-Za-z]{2,}", name_no_sno):
            p_nums, p_gst, p_conf = pending_nums.pop(0)
            built = _build_item(name_no_sno, p_nums, p_gst, min(conf, p_conf))
            if built is not None:
                items.append(built)
            continue

        # Numbered item row with missing prices (opposite tilt: name above, prices shifted down) -> queue name.
        if not nums and is_numbered_row and name_no_sno and re.search(r"[A-Za-z]{2,}", name_no_sno):
            pending_names.append((name_no_sno, conf))
            continue

        # Pure wrapped description line (no numbers, not a new numbered row) -> attach to previous item name.
        if not nums and not is_numbered_row and items and name_no_sno and re.search(r"[A-Za-z]{2,}", name_no_sno):
            if not re.match(r"^\d+g$", name_no_sno, re.IGNORECASE) or len(items[-1].name) < 60:
                items[-1].name = f"{items[-1].name} {name_no_sno}".strip()
            continue

        if len(name_no_sno) < 2 or not re.search(r"[A-Za-z]{2,}", name_no_sno):
            continue
        if not nums:
            continue

        built = _build_item(name_no_sno, nums, has_gst_pct, conf)
        if built is not None:
            items.append(built)

    return items


def _guess_category(vendor: str | None, items: list[ExtractedLineItem], raw_text: str) -> ExtractedField:
    # Score categories by spend/keyword hits across extracted items first.
    if items:
        scores: dict[BillCategory, float] = {}
        for it in items:
            name_lower = it.name.lower()
            weight = float(it.amount) if it.amount and it.amount > 0 else 1.0
            for cat, kws in CATEGORY_KEYWORDS:
                if cat == "GROCERIES":
                    continue
                if any(kw in name_lower for kw in kws):
                    scores[cat] = scores.get(cat, 0.0) + weight
                    break
        if scores:
            best_cat = max(scores, key=scores.get)
            total_w = sum(scores.values())
            dominant = scores[best_cat] / max(1.0, total_w)
            return ExtractedField(
                value=best_cat,
                confidence=0.88 if dominant >= 0.6 else 0.72,
                uncertain=dominant < 0.6,
                reason=None if dominant >= 0.6 else "Mixed-category bill — confirm primary category",
            )

    vendor_and_text = f"{vendor or ''}\n{raw_text}".lower()
    text_counts: dict[BillCategory, int] = {}
    for cat, kws in CATEGORY_KEYWORDS:
        hits = sum(1 for kw in kws if kw in vendor_and_text)
        if hits:
            text_counts[cat] = hits
    if text_counts:
        specific = {k: v for k, v in text_counts.items() if k != "GROCERIES"}
        groc_hits = text_counts.get("GROCERIES", 0)
        best_spec_cat = max(specific, key=specific.get) if specific else None
        best_spec_hits = specific[best_spec_cat] if best_spec_cat else 0
        if groc_hits >= 2 and groc_hits > best_spec_hits:
            best_cat = "GROCERIES"
            hits = groc_hits
        elif best_spec_cat is not None:
            best_cat = best_spec_cat
            hits = best_spec_hits
        else:
            best_cat = "GROCERIES"
            hits = groc_hits
        return ExtractedField(
            value=best_cat,
            confidence=0.72 if hits >= 2 else 0.62,
            uncertain=best_cat == "GROCERIES" or hits < 2,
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
        "cash memo",
        "tax invoice",
        "invoice",
        "receipt",
        "bill no",
        "bill dt",
        "bill:",
        "order no",
        "token no",
        "table no",
        "net amount",
        "net payable",
        "gross amount",
        "grand total",
        "sub total",
        "amount payable",
        "amount due",
        "total qty",
        "cash tender",
        "cash receiver",
        "cashier",
        "coinage",
        "today's saving",
        "gstin",
        "gst no",
        "fssai",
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


def _extract_upi_payment_info(rows: list[list[BoxLine]], raw_text: str) -> dict:
    """Detect and validate GPay / PhonePe / Paytm / BHIM / Bank UPI payment screenshots."""
    lower = (raw_text or "").lower()
    app_kws = (
        "google pay",
        "gpay",
        "g pay",
        "phonepe",
        "paytm",
        "bhim",
        "amazon pay",
        "cred pay",
        "upi transaction id",
        "google transaction id",
        "upi ref",
        "utr",
        "debited from",
        "banking name",
        "paid to",
        "money sent",
        "payment successful",
        "transaction successful",
        "paid successfully",
    )
    upi_handle_re = re.compile(r"[a-z0-9._\-]{2,}@(ok\w+|ybl|ibl|axl|paytm|upi|icici|hdfcbank|sbi|apl|axisbank)", re.IGNORECASE)
    app_hits = sum(1 for kw in app_kws if kw in lower)
    has_handle = bool(upi_handle_re.search(raw_text or ""))
    has_txn_kw = bool(re.search(r"(upi\s*(?:transaction|txn|ref)|google\s*transaction\s*id|\butr\b|ref\s*no\.?\s*:?\s*\d{10,})", lower))

    is_upi = (app_hits >= 2) or (app_hits >= 1 and (has_handle or has_txn_kw))
    if not is_upi:
        return {"is_upi": False}

    # Strictly block failed / pending / declined / cancelled payment screenshots!
    fail_re = re.compile(
        r"\b(failed|unsuccessful|declined|payment\s*pending|transaction\s*pending|status\s*:?\s*pending|"
        r"processing|cancelled|canceled|timed\s*out|could\s*not\s*complete|insufficient\s*funds|reversed|refunded)\b",
        re.IGNORECASE,
    )
    is_failed_or_pending = bool(fail_re.search(lower))

    success_re = re.compile(
        r"\b(completed|successful|successfully|paid\s*to|sent\s*to|money\s*sent|debited\s*from|payment\s*done|paid\s*successfully)\b",
        re.IGNORECASE,
    )
    has_success = bool(success_re.search(lower)) and not is_failed_or_pending

    # Extract UTR / UPI Transaction ID (critical for duplicate screenshot fraud blocking!)
    txn_id_field: ExtractedField | None = None
    txn_patterns = [
        re.compile(r"(?:upi\s*(?:transaction|txn|ref)\s*(?:id|no|num)?|google\s*transaction\s*id|\butr\b(?:\s*(?:no|number|id))?|ref\s*(?:no|id))\.?\s*[:\-]?\s*([A-Za-z0-9]{8,24})", re.IGNORECASE),
    ]
    for i, row in enumerate(rows):
        txt = row_text(row)
        conf = round(row_confidence(row), 3)
        for pat in txn_patterns:
            m = pat.search(txt)
            if m and re.search(r"\d{6,}", m.group(1)):
                txn_id_field = ExtractedField(value=m.group(1).strip(), confidence=conf, uncertain=conf < 0.72)
                break
        if txn_id_field is None and re.search(r"(upi\s*(?:transaction|txn|ref)|google\s*transaction|\butr\b)", txt, re.IGNORECASE) and i + 1 < len(rows):
            next_txt = row_text(rows[i + 1]).strip()
            m2 = re.match(r"^([A-Za-z0-9]{10,24})$", next_txt)
            if m2 and re.search(r"\d{8,}", m2.group(1)):
                txn_id_field = ExtractedField(value=m2.group(1), confidence=round(row_confidence(rows[i + 1]), 3), uncertain=False)
        if txn_id_field is not None:
            break

    # Extract Payee name (e.g., "Paid to Sri Murugan Stores", "Sent to KPN Fresh", "To: Ramesh").
    payee_val: str | None = None
    payee_conf = 0.0
    payee_skip_re = re.compile(r"^(google\s*pay|gpay|phonepe|paytm|bhim|completed|successful|paid|payment|transaction|₹|rs\.?)", re.IGNORECASE)
    for i, row in enumerate(rows):
        txt = row_text(row).strip()
        m = re.match(r"^(?:paid\s+to|sent\s+to|transfer\s+to|to|banking\s+name)\s*[:\-]?\s*(.+)$", txt, re.IGNORECASE)
        if m:
            cand = m.group(1).strip(" -:|")
            if len(cand) >= 2 and "@" not in cand and not payee_skip_re.match(cand) and not re.match(r"^[\d.,₹\s]+$", cand):
                payee_val = cand[:80]
                payee_conf = row_confidence(row)
                break
        elif re.match(r"^(?:paid\s+to|sent\s+to|to|banking\s+name)\s*:?\s*$", txt, re.IGNORECASE) and i + 1 < len(rows):
            cand = row_text(rows[i + 1]).strip(" -:|")
            if len(cand) >= 2 and "@" not in cand and not re.match(r"^[\d.,₹\s]+$", cand):
                payee_val = cand[:80]
                payee_conf = row_confidence(rows[i + 1])
                break
    payee_field = ExtractedField(
        value=payee_val,
        confidence=round(payee_conf, 3),
        uncertain=not payee_val or payee_conf < 0.78,
        reason="Verify payee/shop name from payment screenshot" if payee_val else "Payee name not detected — enter shop name manually",
    )

    # Extract paid amount (prefer prominent ₹ / Rs. / standalone decimal amount near top).
    best_amt: tuple[float, float] | None = None
    curr_re = re.compile(r"(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)", re.IGNORECASE)
    standalone_amt_re = re.compile(r"^([1-9][0-9,]{0,6}(?:\.[0-9]{1,2})?)$")
    for row in rows:
        txt = row_text(row).strip()
        if re.search(r"(transaction|utr|ref|account|debited|\d{10,}|20[2-3]\d)", txt, re.IGNORECASE) and not re.search(r"[₹]|rs\.?|inr", txt, re.IGNORECASE):
            continue
        conf = row_confidence(row)
        m = curr_re.search(txt)
        if m:
            val = _parse_float(m.group(1))
            if val is not None and 0 < val < 500_000:
                best_amt = (round(val, 2), conf)
                break
        m2 = standalone_amt_re.match(txt)
        if m2 and best_amt is None:
            val = _parse_float(m2.group(1))
            if val is not None and 1 <= val < 500_000 and not (2020 <= val <= 2035 and "." not in m2.group(1)):
                best_amt = (round(val, 2), conf)

    if best_amt is not None:
        amt_field = ExtractedField(
            value=f"{best_amt[0]:.2f}",
            confidence=round(best_amt[1], 3),
            uncertain=True,
            reason="Amount extracted from UPI payment screenshot — verify exact paid amount",
        )
    else:
        amt_field = ExtractedField(
            value=None,
            confidence=0.0,
            uncertain=True,
            reason="Payment amount not detected from screenshot — enter manually",
        )

    return {
        "is_upi": True,
        "is_failed_or_pending": is_failed_or_pending,
        "has_success": has_success,
        "payee": payee_field,
        "txn_id": txn_id_field,
        "amount": amt_field,
    }


def parse_receipt(
    tokens: list[OcrLineToken],
    receipt_type: ReceiptType,
) -> dict:
    rows = group_tokens_into_rows(tokens)
    raw_lines = [row_text(r) for r in rows if row_text(r)]
    raw_text = "\n".join(raw_lines)

    # UPI / GPay / PhonePe / Paytm payment screenshot extraction when detected.
    upi_info = _extract_upi_payment_info(rows, raw_text)
    if upi_info["is_upi"]:
        if upi_info["is_failed_or_pending"]:
            is_bill = False
            not_bill_reason = (
                "This payment screenshot shows a FAILED, PENDING, or DECLINED transaction. "
                "Only completed successful GPay/UPI payment screenshots are accepted."
            )
            vendor = upi_info["payee"]
            bill_date = _extract_date(rows, raw_text, receipt_type)
            total_amount = upi_info["amount"]
            bill_no = upi_info["txn_id"]
            bill_time = _extract_bill_meta(rows)[1]
            gross = coinage = None
            items = []
            category = ExtractedField(
                value="GROCERIES",
                confidence=0.3,
                uncertain=True,
                reason="Select purchase category manually for UPI screenshot",
            )
            items_summary = ""
        else:
            vendor = upi_info["payee"]
            bill_date = _extract_date(rows, raw_text, receipt_type)
            bill_no = upi_info["txn_id"]
            bill_time = _extract_bill_meta(rows)[1]
            total_amount = upi_info["amount"]
            gross = coinage = None
            items = []
            category = _guess_category(vendor.value, [], raw_text)
            category.uncertain = True
            category.reason = "Online payment screenshot has no item list — verify category"
            items_summary = (
                f"UPI Payment (Ref: {bill_no.value})" if bill_no and bill_no.value else "Online UPI Payment"
            )
            is_bill = bool(
                total_amount.value
                and (upi_info["has_success"] or (bill_no and bill_no.value))
            )
            not_bill_reason = (
                None
                if is_bill
                else "Could not confirm this UPI screenshot is a completed successful payment (missing amount, success status, or UTR/Transaction ID)."
            )
    else:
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
    if is_bill and upi_info["is_upi"]:
        warnings.append(
            "Online payment (GPay/UPI) screenshot detected — verify Payee, UTR/Transaction ID, Amount, Date, and Category before saving."
        )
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
