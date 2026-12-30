from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


ReceiptType = Literal["PRINTED", "STAMP_HANDWRITTEN", "HANDWRITTEN", "UNKNOWN"]
BillCategory = Literal[
    "VEGETABLES",
    "FLOUR_GRAINS",
    "MASALA_SPICES",
    "GROCERIES",
    "DAIRY_BEVERAGES",
    "GAS_UTILITIES",
    "OTHER",
]


class ExtractedField(BaseModel):
    value: str | None = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    uncertain: bool = True
    reason: str | None = None


class ExtractedLineItem(BaseModel):
    name: str
    mrp: float | None = None
    qty: float | None = None
    rate: float | None = None
    amount: float | None = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    uncertain: bool = False


class OcrLineToken(BaseModel):
    text: str
    confidence: float
    bbox: list[list[float]] = Field(default_factory=list)


class OcrScanResponse(BaseModel):
    success: bool = True
    isBill: bool = True
    notBillReason: str | None = None
    engineUsed: str
    modeRequested: str
    receiptType: ReceiptType = "UNKNOWN"
    processingMs: int
    rotationAppliedDeg: int = 0
    imageWidth: int = 0
    imageHeight: int = 0
    overallConfidence: float = Field(default=0.0, ge=0.0, le=1.0)

    vendorName: ExtractedField
    billDate: ExtractedField
    totalAmount: ExtractedField
    category: ExtractedField
    billNo: ExtractedField | None = None
    billTime: ExtractedField | None = None
    grossAmount: float | None = None
    coinage: float | None = None

    items: list[ExtractedLineItem] = Field(default_factory=list)
    itemsSummary: str = ""
    rawText: str = ""
    uncertainFields: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    handwritingDetected: bool = False


class OcrEngineStatus(BaseModel):
    name: str
    available: bool
    role: str
    notes: str | None = None


class OcrHealthResponse(BaseModel):
    status: str = "UP"
    service: str = "anbin-illam-ocr"
    primaryEngine: str
    handwritingSupported: bool
    engines: list[OcrEngineStatus] = Field(default_factory=list)
