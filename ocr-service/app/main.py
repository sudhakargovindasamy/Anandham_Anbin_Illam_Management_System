from __future__ import annotations

import hmac
import logging
import os
import time
from typing import Literal

import anyio
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.engines import OcrOrchestrator
from app.parser import estimate_skew_from_tokens, parse_receipt
from app.preprocessing import load_image_from_bytes
from app.schemas import OcrHealthResponse, OcrScanResponse

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("anbin-illam-ocr")

MAX_UPLOAD_BYTES = int(os.getenv("OCR_MAX_UPLOAD_BYTES", str(15 * 1024 * 1024)))
OCR_API_KEY = os.getenv("OCR_API_KEY", "").strip()
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}

if not OCR_API_KEY:
    log.error("OCR_API_KEY is not configured; /ocr/scan will reject all requests (fail-closed, HTTP 503).")

app = FastAPI(
    title="Anbin Illam Local OCR Service",
    version="1.0.0",
    description="Local open-source receipt OCR microservice (OpenCV + PaddleOCR PP-OCRv4 via ONNX Runtime).",
)

allowed_origins = [
    origin.strip()
    for origin in os.getenv("OCR_CORS_ORIGINS", "http://localhost:8085,http://localhost:8080").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

orchestrator = OcrOrchestrator()


@app.get("/", response_model=OcrHealthResponse)
def root() -> OcrHealthResponse:
    return health()


@app.get("/health", response_model=OcrHealthResponse)
def health() -> OcrHealthResponse:
    engines = orchestrator.health()
    return OcrHealthResponse(
        status="UP" if orchestrator.rapid.available else "DEGRADED",
        service="anbin-illam-ocr",
        primaryEngine=orchestrator.rapid.name,
        handwritingSupported=orchestrator.trocr.available,
        engines=engines,
    )


def require_ocr_api_key(x_ocr_api_key: str | None) -> None:
    if not OCR_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="OCR service authentication is not configured (set OCR_API_KEY).",
        )
    if not x_ocr_api_key or not hmac.compare_digest(x_ocr_api_key, OCR_API_KEY):
        raise HTTPException(status_code=401, detail="Invalid or missing OCR API key.")


@app.post("/ocr/scan", response_model=OcrScanResponse)
async def scan_receipt(
    file: UploadFile = File(...),
    mode: Literal["auto", "printed", "handwriting"] = Form("auto"),
    x_ocr_api_key: str | None = Header(default=None, alias="X-OCR-API-Key"),
) -> OcrScanResponse:
    require_ocr_api_key(x_ocr_api_key)
    started = time.perf_counter()

    content_type = (file.content_type or "").lower()
    if content_type and content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported image type '{content_type}'. Use JPEG, PNG, or WebP.",
        )

    payload = await file.read()
    if not payload:
        raise HTTPException(status_code=400, detail="Uploaded receipt file is empty.")
    if len(payload) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Image exceeds max allowed size ({MAX_UPLOAD_BYTES // (1024 * 1024)} MB).",
        )

    try:
        image_bgr = load_image_from_bytes(payload)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to decode image: {exc}") from exc

    try:
        tokens, rotation_deg, engine_used, receipt_type, handwriting_detected, width, height, engine_warnings = (
            await anyio.to_thread.run_sync(orchestrator.scan, image_bgr, mode)
        )
    except Exception as exc:
        log.exception("OCR inference failed")
        raise HTTPException(status_code=500, detail=f"OCR processing failed: {exc}") from exc

    parsed = parse_receipt(tokens, receipt_type)
    warnings = list(engine_warnings) + list(parsed["warnings"])

    # Auto-recalculate: if extracted item sum differs from receipt total, deskew + re-scan once
    # and keep the better pass only if its sum matches the receipt total closer.
    def _sum_gap(p: dict) -> float | None:
        if not p["isBill"] or not p["items"] or p["totalAmount"].value is None:
            return None
        item_sum = sum(it.amount for it in p["items"] if it.amount is not None)
        if item_sum <= 0:
            return None
        target = p["grossAmount"] if p["grossAmount"] is not None else float(p["totalAmount"].value)
        return abs(item_sum - target)

    orig_gap = _sum_gap(parsed)
    if orig_gap is not None and orig_gap > 1.5:
        try:
            detected_skew = estimate_skew_from_tokens(tokens)
            retry_tokens, retry_type, retry_hw = await anyio.to_thread.run_sync(
                orchestrator.rescan_deskewed, image_bgr, rotation_deg, mode, detected_skew
            )
            retry_parsed = parse_receipt(retry_tokens, retry_type)
            retry_gap = _sum_gap(retry_parsed)
            if retry_parsed["isBill"] and retry_gap is not None and (
                retry_gap + 0.01 < orig_gap
                or (abs(retry_gap - orig_gap) <= 0.01 and len(retry_parsed["items"]) > len(parsed["items"]))
            ):
                tokens, receipt_type, handwriting_detected = retry_tokens, retry_type, retry_hw
                parsed = retry_parsed
                warnings = list(engine_warnings) + list(parsed["warnings"])
                if retry_gap <= 1.5:
                    warnings.append("Auto-deskewed and recalculated line items to match receipt total.")
        except Exception:
            log.warning("Deskew recalculation retry failed; keeping initial OCR result", exc_info=True)

    elapsed_ms = int((time.perf_counter() - started) * 1000)

    log.info(
        "Scanned %s (%dx%d, rot=%d, type=%s, conf=%.2f, items=%d, %dms)",
        file.filename or "upload",
        width,
        height,
        rotation_deg,
        receipt_type,
        parsed["overallConfidence"],
        len(parsed["items"]),
        elapsed_ms,
    )

    return OcrScanResponse(
        success=True,
        isBill=parsed["isBill"],
        notBillReason=parsed["notBillReason"],
        engineUsed=engine_used,
        modeRequested=mode,
        receiptType=receipt_type,
        processingMs=elapsed_ms,
        rotationAppliedDeg=rotation_deg,
        imageWidth=width,
        imageHeight=height,
        overallConfidence=parsed["overallConfidence"],
        vendorName=parsed["vendorName"],
        billDate=parsed["billDate"],
        totalAmount=parsed["totalAmount"],
        category=parsed["category"],
        billNo=parsed["billNo"],
        billTime=parsed["billTime"],
        grossAmount=parsed["grossAmount"],
        coinage=parsed["coinage"],
        items=parsed["items"],
        itemsSummary=parsed["itemsSummary"],
        rawText=parsed["rawText"],
        uncertainFields=parsed["uncertainFields"],
        warnings=warnings,
        handwritingDetected=handwriting_detected,
    )
