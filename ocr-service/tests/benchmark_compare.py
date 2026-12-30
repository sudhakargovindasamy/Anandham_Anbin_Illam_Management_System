from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.engines import OcrOrchestrator, TesseractAdapter  # noqa: E402
from app.parser import parse_receipt  # noqa: E402
from app.preprocessing import (  # noqa: E402
    detect_receipt_roi,
    enhance_for_printed_ocr,
    load_image_from_bytes,
    resize_for_ocr,
    rotate_image,
)


def run_rapid_sample(orch: OcrOrchestrator, path: Path, mode: str) -> dict:
    t0 = time.perf_counter()
    img = load_image_from_bytes(path.read_bytes())
    tokens, rot, engine, rtype, hw, w, h, eng_warn = orch.scan(img, mode=mode)
    parsed = parse_receipt(tokens, rtype)
    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    return {
        "engine": engine,
        "rotationAppliedDeg": rot,
        "processingMs": elapsed_ms,
        "overallConfidence": parsed["overallConfidence"],
        "receiptType": rtype,
        "vendorName": parsed["vendorName"].value,
        "billDate": parsed["billDate"].value,
        "totalAmount": parsed["totalAmount"].value,
        "category": parsed["category"].value,
        "itemsCount": len(parsed["items"]),
        "items": [it.model_dump() for it in parsed["items"]],
        "uncertainFields": parsed["uncertainFields"],
        "rawText": parsed["rawText"],
    }


def run_tesseract_sample(tess: TesseractAdapter, path: Path, rot_deg: int, lang: str, rtype: str) -> dict:
    t0 = time.perf_counter()
    img = load_image_from_bytes(path.read_bytes())
    cropped, _ = detect_receipt_roi(img)
    work = resize_for_ocr(cropped, max_dim=1800, min_dim=900)
    rotated = rotate_image(work, rot_deg)
    prepared = enhance_for_printed_ocr(rotated) if rtype == "PRINTED" else rotated
    tokens = tess.run(prepared, lang=lang, psm=6)
    parsed = parse_receipt(tokens, rtype)
    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    return {
        "engine": f"tesseract ({lang})",
        "rotationAppliedDeg": rot_deg,
        "processingMs": elapsed_ms,
        "overallConfidence": parsed["overallConfidence"],
        "receiptType": rtype,
        "vendorName": parsed["vendorName"].value,
        "billDate": parsed["billDate"].value,
        "totalAmount": parsed["totalAmount"].value,
        "category": parsed["category"].value,
        "itemsCount": len(parsed["items"]),
        "items": [it.model_dump() for it in parsed["items"]],
        "uncertainFields": parsed["uncertainFields"],
        "rawText": parsed["rawText"],
    }


def main() -> None:
    orch = OcrOrchestrator()
    tess = orch.tesseract
    print("Engines:", [e.model_dump() for e in orch.health()])

    samples = [
        (Path(r"C:\Users\PBT0167\Downloads\IMG_20261213_212600615.jpg"), "printed", 0, "PRINTED"),
        (Path(r"C:\Users\PBT0167\Downloads\IMG_20261213_212528245.jpg"), "auto", 270, "STAMP_HANDWRITTEN"),
    ]

    for path, mode, expected_rot, rtype in samples:
        print(f"\n================ {path.name} ================")
        print("--- RAPIDOCR (PP-OCRv4) ---")
        print(json.dumps(run_rapid_sample(orch, path, mode), indent=2, ensure_ascii=False))
        if tess.available:
            langs = ["eng"]
            if "tam" in tess.available_langs():
                langs.append("eng+tam")
            for lang in langs:
                print(f"--- TESSERACT ({lang}) ---")
                print(json.dumps(run_tesseract_sample(tess, path, expected_rot, lang, rtype), indent=2, ensure_ascii=False))
        else:
            print("Tesseract not available.")


if __name__ == "__main__":
    main()
