# Anbin Illam — Local OCR Microservice

Free, local, open-source receipt OCR service built with **FastAPI + OpenCV + RapidOCR (PaddleOCR PP-OCRv4 ONNX Runtime)**.

- Runs 100% locally — no paid APIs, no cloud OCR, no external image uploads.
- Communicates with Java Spring Boot over REST (`POST /ocr/scan`, `GET /health`).
- Tested on CPU-only hardware (Intel i7-4600U, 16 GB RAM, no GPU).

## Quick Start (Windows)

```bat
cd d:\Sudhakar\anbin-illam\ocr-service
start-ocr.bat
```

Runs on `http://127.0.0.1:8090` (override with `OCR_PORT`).

## Endpoints

- `GET /health` — Service & engine availability.
- `POST /ocr/scan` — Multipart form upload (`file`, optional `mode=auto|printed|handwriting`). Returns structured JSON with confidence scores, `uncertainFields`, line items, `itemsSummary`, `rawText`, and `warnings`.

## Benchmark Summary (Local CPU — Intel i7-4600U)

| Receipt | Engine | Time | Conf | Vendor | Date | Total | Items |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `IMG_20261213_212600615.jpg` (S & S Supermarket) | **RapidOCR (PP-OCRv4)** | 9.0 s | **98.3%** | **`S & S SUPERMARKET`** | **`2026-12-13`** | **`68.00`** | **5/5 exact** |
| `IMG_20261213_212600615.jpg` (S & S Supermarket) | Tesseract 5.4 (`eng`) | **1.8 s** | 36.4% | Garbled | `2026-12-13` | `5.00` (wrong) | 0 parsed |
| `IMG_20261213_212528245.jpg` (Ramesh Flour Shop) | **RapidOCR (PP-OCRv4)** | 18.2 s | **86.1%** | **`RAMESH FLOUR SHOP`** | `2026-12-13` (uncertain) | `200.00` (uncertain) | Tamil `மாவு` unreadable |
| `IMG_20261213_212528245.jpg` (Ramesh Flour Shop) | Tesseract 5.4 (`eng`) | **1.2 s** | 57.7% | `FLOUR SHOP ,` | missing | missing | Tamil `மாவு` unreadable |
| `IMG_20261213_212528245.jpg` (Ramesh Flour Shop) | Tesseract 5.4 (`eng+tam`) | — | — | `RAMESH FLOUR SHOP` | `3( 212௦70.` | `ர இக ff` | Tamil `மாவு` (`12ஈழ`) failed |

**Winner**: **RapidOCR (PP-OCRv4)** stays primary engine. Tesseract 5.4 (`eng`, `osd`) stays installed as benchmark/fallback.

## Known Limitations

- **Tamil cursive handwriting** (e.g., `மாவு` on Ramesh Flour Shop) is not reliably readable by local PP-OCRv4 or English-only `TrOCR`. Uncertain fields are highlighted in the React form so users always review and confirm before saving.
- **Cloud hosting**: Render 512 MB free tier cannot run PaddleOCR/ONNX Runtime alongside Spring Boot. Run locally via `start-ocr.bat` or deploy on a separate >=2 GB container/VPS and set `OCR_SERVICE_URL` on the backend.

## Optional Engines

- **Tesseract benchmark**: install `UB-Mannheim.TesseractOCR` + `pip install pytesseract` (auto-detected by `/health`).
- **TrOCR (English handwriting only)**: install `torch`, `transformers`, `sentencepiece` and set `ENABLE_TROCR=true`. Heavy on CPU (~1.3 GB model, ~2 GB RAM); does **not** support Tamil handwriting.
