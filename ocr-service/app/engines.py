from __future__ import annotations

import os
import shutil
import threading
from typing import Protocol

import cv2
import numpy as np

from app.preprocessing import (
    deskew_image,
    detect_purple_stamp_score,
    detect_receipt_roi,
    enhance_for_ink_and_stamp,
    enhance_for_printed_ocr,
    resize_for_ocr,
    rotate_image,
)
from app.schemas import OcrEngineStatus, OcrLineToken, ReceiptType


class OcrEngineAdapter(Protocol):
    name: str
    available: bool

    def run(self, image: np.ndarray) -> list[OcrLineToken]: ...


class RapidOcrAdapter:
    """Primary local printed-receipt OCR engine using PaddleOCR PP-OCRv4 models on ONNX Runtime."""

    name = "rapidocr-ppocrv4"

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._engine = None
        try:
            from rapidocr_onnxruntime import RapidOCR  # noqa: F401

            self.available = True
        except Exception:
            self.available = False

    def _get_engine(self):
        if self._engine is None:
            with self._lock:
                if self._engine is None:
                    from rapidocr_onnxruntime import RapidOCR

                    threads = max(1, int(os.getenv("OCR_THREADS", "1")))
                    try:
                        self._engine = RapidOCR(
                            det_use_cuda=False,
                            cls_use_cuda=False,
                            rec_use_cuda=False,
                            intra_op_num_threads=threads,
                            inter_op_num_threads=1,
                        )
                    except TypeError:
                        self._engine = RapidOCR()
        return self._engine

    def run(self, image: np.ndarray, use_cls: bool = False) -> list[OcrLineToken]:
        engine = self._get_engine()
        try:
            result, _ = engine(image, use_cls=use_cls)
        except TypeError:
            result, _ = engine(image)
        if not result:
            return []
        tokens: list[OcrLineToken] = []
        for entry in result:
            if len(entry) < 3:
                continue
            bbox, text, score = entry[0], entry[1], entry[2]
            clean_bbox = [[float(pt[0]), float(pt[1])] for pt in bbox] if bbox is not None else []
            tokens.append(OcrLineToken(text=str(text).strip(), confidence=float(score), bbox=clean_bbox))
        return tokens


class TesseractAdapter:
    """Optional benchmark/fallback engine when local Tesseract binary is installed."""

    name = "tesseract"

    def __init__(self) -> None:
        self._bin = shutil.which("tesseract") or self._find_windows_tesseract()
        try:
            import pytesseract

            if self._bin:
                pytesseract.pytesseract.tesseract_cmd = self._bin
            self._has_py = True
        except Exception:
            self._has_py = False
        self.available = bool(self._bin and self._has_py)

    @staticmethod
    def _find_windows_tesseract() -> str | None:
        for candidate in (
            r"C:\Program Files\Tesseract-OCR\tesseract.exe",
            r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        ):
            if os.path.isfile(candidate):
                return candidate
        return None

    def available_langs(self) -> list[str]:
        if not self.available:
            return []
        try:
            import pytesseract

            return sorted(pytesseract.get_languages(config=""))
        except Exception:
            return ["eng"]

    def run(self, image: np.ndarray, lang: str = "eng", psm: int = 6) -> list[OcrLineToken]:
        if not self.available:
            return []
        import pytesseract

        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        config = f"--oem 3 --psm {psm}"
        data = pytesseract.image_to_data(
            gray,
            lang=lang,
            config=config,
            output_type=pytesseract.Output.DICT,
        )
        tokens: list[OcrLineToken] = []
        n = len(data["text"])
        for i in range(n):
            txt = (data["text"][i] or "").strip()
            if not txt:
                continue
            raw_conf = float(data["conf"][i])
            if raw_conf < 0:
                continue
            x, y, w, h = data["left"][i], data["top"][i], data["width"][i], data["height"][i]
            bbox = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
            tokens.append(OcrLineToken(text=txt, confidence=max(0.0, min(1.0, raw_conf / 100.0)), bbox=bbox))
        return tokens


class TrOcrHandwritingAdapter:
    """Optional local English handwriting adapter (disabled by default to keep CPU RAM low).

    Enable with ENABLE_TROCR=true after installing torch, transformers, and sentencepiece.
    Note: microsoft/trocr-base-handwritten supports English handwriting only (not Tamil).
    """

    name = "trocr-base-handwritten"

    def __init__(self) -> None:
        self.enabled = os.getenv("ENABLE_TROCR", "false").lower() == "true"
        self.model_id = os.getenv("TROCR_MODEL", "microsoft/trocr-base-handwritten")
        self._processor = None
        self._model = None
        self._lock = threading.Lock()
        try:
            import torch  # noqa: F401
            import transformers  # noqa: F401

            self.libs_installed = True
        except Exception:
            self.libs_installed = False
        self.available = self.enabled and self.libs_installed

    def _load(self) -> None:
        if self._model is None:
            with self._lock:
                if self._model is None:
                    from transformers import TrOCRProcessor, VisionEncoderDecoderModel

                    self._processor = TrOCRProcessor.from_pretrained(self.model_id)
                    self._model = VisionEncoderDecoderModel.from_pretrained(self.model_id)

    def run_line_crop(self, crop_bgr: np.ndarray) -> str:
        if not self.available:
            return ""
        from PIL import Image

        self._load()
        rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
        pil_img = Image.fromarray(rgb)
        pixel_values = self._processor(images=pil_img, return_tensors="pt").pixel_values
        generated_ids = self._model.generate(pixel_values, max_new_tokens=32)
        return self._processor.batch_decode(generated_ids, skip_special_tokens=True)[0].strip()


def _bbox_is_horizontal(token: OcrLineToken) -> bool:
    if not token.bbox or len(token.bbox) < 4:
        return True
    xs = [pt[0] for pt in token.bbox]
    ys = [pt[1] for pt in token.bbox]
    return (max(xs) - min(xs)) >= (max(ys) - min(ys)) * 0.9


def orientation_metrics(tokens: list[OcrLineToken], image_height: int) -> tuple[float, float, int]:
    """Return (score, horizontal_ratio, polarity_score) to pick true upright orientation."""
    if not tokens:
        return 0.0, 0.0, 0

    horiz_count = sum(1 for t in tokens if _bbox_is_horizontal(t))
    horiz_ratio = horiz_count / len(tokens)

    text = " ".join(t.text for t in tokens)
    alnum = sum(1 for ch in text if ch.isalnum())
    avg_conf = sum(t.confidence for t in tokens) / len(tokens)
    lower = text.lower()

    keywords = (
        "total",
        "amount",
        "net",
        "qty",
        "rate",
        "mrp",
        "bill",
        "date",
        "cash",
        "supermarket",
        "shop",
        "description",
        "tax",
        "invoice",
        "rs",
    )
    kw_hits = sum(1 for kw in keywords if kw in lower)

    # Polarity distinguishes upright (0°) from upside-down (180°).
    header_kws = ("supermarket", "flour", "shop", "mart", "fresh", "cash bill", "tax invoice", "taxinvo", "gstin", "fssai", "outlet", "bill no", "date", "ph:")
    footer_kws = ("net amount", "grand total", "total qty", "cash tender", "cash receiver", "saving", "your saving", "thank you")
    mid_y = max(1.0, float(image_height) * 0.5)
    polarity = 0
    for t in tokens:
        if not t.bbox or len(t.bbox) < 4:
            continue
        yc = sum(pt[1] for pt in t.bbox) / len(t.bbox)
        tl = t.text.lower()
        if any(k in tl for k in header_kws):
            polarity += 2 if yc < mid_y else -2
        if any(k in tl for k in footer_kws):
            polarity += 2 if yc > mid_y else -2

    base = alnum * (0.4 + avg_conf) + kw_hits * 28.0
    # Strongly prefer horizontal text lines and upright header/footer polarity.
    orientation_multiplier = 0.45 + 0.55 * horiz_ratio
    score = base * orientation_multiplier + polarity * 15.0
    return score, horiz_ratio, polarity


def score_ocr_result(tokens: list[OcrLineToken], image_height: int = 1000) -> float:
    return orientation_metrics(tokens, image_height)[0]


def classify_receipt_type(
    image: np.ndarray,
    tokens: list[OcrLineToken],
) -> tuple[ReceiptType, bool]:
    stamp_score = detect_purple_stamp_score(image)
    text = " ".join(t.text for t in tokens).lower()
    has_table_header = any(k in text for k in ("description", "mrp", "qty", "net amount", "gross amount"))
    avg_conf = (sum(t.confidence for t in tokens) / len(tokens)) if tokens else 0.0
    high_conf_tokens = sum(1 for t in tokens if t.confidence >= 0.85)
    low_conf_tokens = sum(1 for t in tokens if t.confidence < 0.72)

    if stamp_score >= 0.008 and not has_table_header:
        return "STAMP_HANDWRITTEN", True
    if not has_table_header and len(tokens) <= 12 and (avg_conf < 0.78 or low_conf_tokens >= 2):
        return "HANDWRITTEN", True
    if has_table_header or (high_conf_tokens >= 8 and avg_conf >= 0.80):
        return "PRINTED", False
    if avg_conf < 0.72:
        return "HANDWRITTEN", True
    return "UNKNOWN", low_conf_tokens > high_conf_tokens


class OcrOrchestrator:
    def __init__(self) -> None:
        self.rapid = RapidOcrAdapter()
        self.tesseract = TesseractAdapter()
        self.trocr = TrOcrHandwritingAdapter()

    def health(self) -> list[OcrEngineStatus]:
        return [
            OcrEngineStatus(
                name=self.rapid.name,
                available=self.rapid.available,
                role="primary-printed",
                notes="Local PaddleOCR PP-OCRv4 models via ONNX Runtime (CPU-optimized)",
            ),
            OcrEngineStatus(
                name=self.tesseract.name,
                available=self.tesseract.available,
                role="benchmark-fallback",
                notes=(
                    f"Installed ({', '.join(self.tesseract.available_langs())})"
                    if self.tesseract.available
                    else "Used only if system Tesseract binary + pytesseract are installed"
                ),
            ),
            OcrEngineStatus(
                name=self.trocr.name,
                available=self.trocr.available,
                role="optional-handwriting-english",
                notes=(
                    "Enabled"
                    if self.trocr.available
                    else "Optional English-only model (ENABLE_TROCR=true); cannot read Tamil cursive handwriting"
                ),
            ),
        ]

    def scan(
        self,
        image_bgr: np.ndarray,
        mode: str = "auto",
    ) -> tuple[list[OcrLineToken], int, str, ReceiptType, bool, int, int, list[str]]:
        if not self.rapid.available:
            raise RuntimeError("Primary OCR engine (rapidocr-onnxruntime) is not installed")

        warnings: list[str] = []
        max_dim = max(800, min(2000, int(os.getenv("OCR_MAX_DIM", "1600"))))
        # Decide portrait vs landscape from ORIGINAL uncropped photo (ROI crop can make a sideways bill nearly square!).
        orig_is_landscape = image_bgr.shape[1] > image_bgr.shape[0] * 1.10
        cropped, was_cropped = detect_receipt_roi(image_bgr)
        if was_cropped:
            work = resize_for_ocr(cropped, max_dim=max_dim, min_dim=720)
        else:
            work = resize_for_ocr(image_bgr, max_dim=max_dim, min_dim=720)

        stamp_score = detect_purple_stamp_score(work)
        candidate_angles = [270, 90, 0, 180] if orig_is_landscape else [0, 180, 90, 270]

        best_angle = 0
        best_score = -1.0
        best_tokens: list[OcrLineToken] = []
        best_img = work

        for angle in candidate_angles:
            rotated = rotate_image(work, angle)
            # Raw RGB preserves faint pen strokes & purple rubber stamps better than aggressive binarization.
            prepared = (
                rotated
                if (mode == "handwriting" or stamp_score >= 0.008)
                else enhance_for_printed_ocr(rotated)
            )
            tokens = self.rapid.run(prepared, use_cls=False)
            score, horiz_ratio, polarity = orientation_metrics(tokens, rotated.shape[0])
            avg_conf = (sum(t.confidence for t in tokens) / len(tokens)) if tokens else 0.0
            if score > best_score:
                best_score = score
                best_angle = angle
                best_tokens = tokens
                best_img = rotated

            # Confident upright horizontal printed receipt -> skip remaining rotations.
            if horiz_ratio >= 0.80 and polarity >= 2 and score >= 360.0 and len(tokens) >= 10:
                break
            # Confident upright horizontal stamped/handwritten bill -> skip remaining rotations.
            if horiz_ratio >= 0.80 and stamp_score >= 0.008 and polarity >= 1 and len(tokens) >= 5:
                break
            # Clearly horizontal, high-confidence text page (e.g., non-bill document) -> skip wasted 90/180/270 retries.
            if horiz_ratio >= 0.85 and polarity >= 0 and avg_conf >= 0.88 and len(tokens) >= 18:
                break

        # Apply fine deskew + line classifier + alternate preprocessing only if initial score is weak.
        if best_score < 220.0:
            deskewed = deskew_image(best_img)
            alt_prepared = (
                enhance_for_ink_and_stamp(deskewed)
                if (mode == "handwriting" or stamp_score >= 0.008)
                else enhance_for_printed_ocr(deskewed)
            )
            alt_tokens = self.rapid.run(alt_prepared, use_cls=True)
            alt_score = score_ocr_result(alt_tokens, deskewed.shape[0])
            if alt_score > best_score * 1.08:
                best_tokens = alt_tokens
                best_img = deskewed

        receipt_type, handwriting_detected = classify_receipt_type(best_img, best_tokens)

        if best_angle != 0:
            warnings.append(f"Image was auto-rotated {best_angle}° clockwise for recognition.")

        engine_used = self.rapid.name
        h, w = best_img.shape[:2]
        return best_tokens, best_angle, engine_used, receipt_type, handwriting_detected, w, h, warnings

    def rescan_deskewed(
        self,
        image_bgr: np.ndarray,
        rotation_deg: int,
        mode: str = "auto",
        skew_angle_deg: float = 0.0,
    ) -> tuple[list[OcrLineToken], ReceiptType, bool]:
        """Re-run OCR once after deskewing when extracted line items do not sum to receipt total."""
        max_dim = max(800, min(2000, int(os.getenv("OCR_MAX_DIM", "1600"))))
        cropped, was_cropped = detect_receipt_roi(image_bgr)
        work = resize_for_ocr(cropped if was_cropped else image_bgr, max_dim=max_dim, min_dim=720)
        rotated = rotate_image(work, rotation_deg)
        if abs(skew_angle_deg) >= 0.4 and abs(skew_angle_deg) <= 12.0:
            h, w = rotated.shape[:2]
            mat = cv2.getRotationMatrix2D((w // 2, h // 2), skew_angle_deg, 1.0)
            deskewed = cv2.warpAffine(
                rotated, mat, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
            )
        else:
            deskewed = deskew_image(rotated)
        stamp_score = detect_purple_stamp_score(deskewed)
        prepared = (
            deskewed
            if (mode == "handwriting" or stamp_score >= 0.008)
            else enhance_for_printed_ocr(deskewed)
        )
        tokens = self.rapid.run(prepared, use_cls=False)
        receipt_type, handwriting_detected = classify_receipt_type(deskewed, tokens)
        return tokens, receipt_type, handwriting_detected
