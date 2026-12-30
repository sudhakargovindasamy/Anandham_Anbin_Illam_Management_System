from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.engines import OcrOrchestrator  # noqa: E402
from app.parser import parse_receipt  # noqa: E402
from app.preprocessing import load_image_from_bytes  # noqa: E402


def run_sample(orch: OcrOrchestrator, path: Path, mode: str = "auto") -> None:
    print(f"\n=== SAMPLE: {path.name} (mode={mode}) ===")
    if not path.exists():
        print("MISSING:", path)
        return
    t0 = time.perf_counter()
    img = load_image_from_bytes(path.read_bytes())
    tokens, rot, engine, rtype, hw, w, h, eng_warn = orch.scan(img, mode=mode)
    parsed = parse_receipt(tokens, rtype)
    elapsed_ms = int((time.perf_counter() - t0) * 1000)

    summary = {
        "engineUsed": engine,
        "receiptType": rtype,
        "handwritingDetected": hw,
        "rotationAppliedDeg": rot,
        "dims": f"{w}x{h}",
        "processingMs": elapsed_ms,
        "overallConfidence": parsed["overallConfidence"],
        "vendorName": parsed["vendorName"].model_dump(),
        "billDate": parsed["billDate"].model_dump(),
        "totalAmount": parsed["totalAmount"].model_dump(),
        "category": parsed["category"].model_dump(),
        "grossAmount": parsed["grossAmount"],
        "coinage": parsed["coinage"],
        "billNo": parsed["billNo"].model_dump() if parsed["billNo"] else None,
        "billTime": parsed["billTime"].model_dump() if parsed["billTime"] else None,
        "items": [it.model_dump() for it in parsed["items"]],
        "itemsSummary": parsed["itemsSummary"],
        "uncertainFields": parsed["uncertainFields"],
        "warnings": eng_warn + parsed["warnings"],
        "rawText": parsed["rawText"],
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))


def main() -> None:
    orch = OcrOrchestrator()
    print("Engines:", [e.model_dump() for e in orch.health()])
    samples = [
        (Path(r"C:\Users\PBT0167\Downloads\IMG_20261213_212600615.jpg"), "printed"),
        (Path(r"C:\Users\PBT0167\Downloads\IMG_20261213_212528245.jpg"), "auto"),
    ]
    for path, mode in samples:
        run_sample(orch, path, mode)


if __name__ == "__main__":
    main()
