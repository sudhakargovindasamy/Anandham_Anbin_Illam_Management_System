from __future__ import annotations

import io
import cv2
import numpy as np
from PIL import Image, ImageOps


def load_image_from_bytes(data: bytes) -> np.ndarray:
    """Decode uploaded image bytes, applying EXIF orientation tags safely."""
    pil_img = Image.open(io.BytesIO(data))
    pil_img = ImageOps.exif_transpose(pil_img)
    if pil_img.mode not in ("RGB", "L"):
        pil_img = pil_img.convert("RGB")
    elif pil_img.mode == "L":
        pil_img = pil_img.convert("RGB")
    arr = np.array(pil_img)
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)


def resize_for_ocr(image: np.ndarray, max_dim: int = 2000, min_dim: int = 900) -> np.ndarray:
    """Keep text crisp without wasting CPU on giant 12MP phone photos."""
    h, w = image.shape[:2]
    largest = max(h, w)
    if largest > max_dim:
        scale = max_dim / float(largest)
        return cv2.resize(image, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    if largest < min_dim:
        scale = min_dim / float(largest)
        return cv2.resize(image, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)
    return image


def rotate_image(image: np.ndarray, angle_deg: int) -> np.ndarray:
    angle = angle_deg % 360
    if angle == 90:
        return cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE)
    if angle == 180:
        return cv2.rotate(image, cv2.ROTATE_180)
    if angle == 270:
        return cv2.rotate(image, cv2.ROTATE_90_COUNTERCLOCKWISE)
    return image


def estimate_skew_angle(gray: np.ndarray, max_skew: float = 10.0) -> float:
    """Estimate small tilt angle using minAreaRect on text strokes."""
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    _, thresh = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (25, 3))
    dilated = cv2.dilate(thresh, kernel, iterations=1)
    coords = np.column_stack(np.where(dilated > 0))
    if coords.shape[0] < 500:
        return 0.0
    rect = cv2.minAreaRect(coords[:, ::-1])
    angle = rect[-1]
    if angle < -45:
        angle = 90 + angle
    elif angle > 45:
        angle = angle - 90
    if abs(angle) < 0.8 or abs(angle) > max_skew:
        return 0.0
    return float(angle)


def deskew_image(image: np.ndarray) -> np.ndarray:
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    angle = estimate_skew_angle(gray)
    if abs(angle) < 0.8:
        return image
    h, w = image.shape[:2]
    center = (w // 2, h // 2)
    mat = cv2.getRotationMatrix2D(center, angle, 1.0)
    return cv2.warpAffine(
        image,
        mat,
        (w, h),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_REPLICATE,
    )


def detect_receipt_roi(image: np.ndarray) -> tuple[np.ndarray, bool]:
    """Crop large background desk/table area around a bright paper receipt when confident."""
    h, w = image.shape[:2]
    scale = min(1.0, 900.0 / max(h, w))
    small = cv2.resize(image, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (5, 5), 0)

    # Receipts are usually brighter than surrounding table/hands.
    # Use high-percentile threshold + morphological closing to isolate paper sheet.
    p75 = float(np.percentile(blur, 70))
    thresh_val = max(125.0, min(210.0, p75 - 12.0))
    _, mask = cv2.threshold(blur, thresh_val, 255, cv2.THRESH_BINARY)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (15, 15))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel, iterations=2)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel, iterations=1)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return image, False

    largest = max(contours, key=cv2.contourArea)
    small_area = float(small.shape[0] * small.shape[1])
    area_ratio = cv2.contourArea(largest) / max(1.0, small_area)

    # Only crop when receipt clearly stands out (15%..88% of frame).
    if area_ratio < 0.15 or area_ratio > 0.88:
        return image, False

    x, y, cw, ch = cv2.boundingRect(largest)
    pad = 12
    x1 = max(0, int((x - pad) / scale))
    y1 = max(0, int((y - pad) / scale))
    x2 = min(w, int((x + cw + pad) / scale))
    y2 = min(h, int((y + ch + pad) / scale))

    if (x2 - x1) < w * 0.25 or (y2 - y1) < h * 0.25:
        return image, False

    return image[y1:y2, x1:x2], True


def enhance_for_printed_ocr(image: np.ndarray) -> np.ndarray:
    """Gentle illumination normalization & sharpening preserving thin thermal characters."""
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8))
    l_norm = clahe.apply(l_ch)
    merged = cv2.merge((l_norm, a_ch, b_ch))
    normalized = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)

    # Mild unsharp mask keeps decimal dots and narrow digits readable.
    blurred = cv2.GaussianBlur(normalized, (0, 0), 1.2)
    sharpened = cv2.addWeighted(normalized, 1.35, blurred, -0.35, 0)
    return sharpened


def enhance_for_ink_and_stamp(image: np.ndarray) -> np.ndarray:
    """Boost blue/purple ink stamps and pen handwriting against paper background."""
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    # Remove uneven shadow via large morphological background division.
    bg = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (35, 35)))
    bg = np.clip(bg, 1, 255)
    norm = cv2.divide(gray, bg, scale=255)
    norm = cv2.normalize(norm, None, 0, 255, cv2.NORM_MINMAX)
    return cv2.cvtColor(norm, cv2.COLOR_GRAY2BGR)


def detect_purple_stamp_score(image: np.ndarray) -> float:
    """Return fraction of pixels matching purple/blue rubber-stamp ink."""
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, np.array([105, 45, 40]), np.array([165, 255, 220]))
    return float(np.count_nonzero(mask)) / max(1.0, float(image.shape[0] * image.shape[1]))


def estimate_text_orientation_hint(image: np.ndarray) -> list[int]:
    """Order candidate rotations (0, 90, 180, 270) by horizontal projection energy.

    Receipts with horizontal text lines produce much stronger horizontal variance
    across row sums than rotated receipts.
    """
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    scale = min(1.0, 640.0 / max(h, w))
    small = cv2.resize(gray, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)

    # Edge map emphasizes text strokes independent of background color.
    edges = cv2.Canny(small, 60, 160)
    h_energy = float(np.var(np.sum(edges, axis=1)))
    v_energy = float(np.var(np.sum(edges, axis=0)))

    # Strong vertical variance means text lines currently run vertically -> check 90/270 first.
    if v_energy > h_energy * 1.15:
        return [90, 270, 0, 180]
    return [0, 180, 90, 270]
