from __future__ import annotations

import unittest
from unittest.mock import patch

from fastapi import HTTPException

from app import main


class OcrApiKeyAuthTest(unittest.TestCase):
    def test_unset_api_key_fails_closed_with_503(self) -> None:
        with patch.object(main, "OCR_API_KEY", ""):
            with self.assertRaises(HTTPException) as ctx:
                main.require_ocr_api_key(None)
            self.assertEqual(ctx.exception.status_code, 503)

            with self.assertRaises(HTTPException) as ctx2:
                main.require_ocr_api_key("anything")
            self.assertEqual(ctx2.exception.status_code, 503)

    def test_missing_or_wrong_key_returns_401(self) -> None:
        with patch.object(main, "OCR_API_KEY", "test-secret-ocr-key-123"):
            for bad in (None, "", "wrong-key", "test-secret-ocr-key-124"):
                with self.assertRaises(HTTPException) as ctx:
                    main.require_ocr_api_key(bad)
                self.assertEqual(ctx.exception.status_code, 401)

    def test_valid_key_passes(self) -> None:
        with patch.object(main, "OCR_API_KEY", "test-secret-ocr-key-123"):
            main.require_ocr_api_key("test-secret-ocr-key-123")


if __name__ == "__main__":
    unittest.main()
