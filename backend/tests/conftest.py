import os
import sys
from pathlib import Path

import pytest

# Ensure `app` package is importable when running tests from backend/
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Safe defaults for tests (no real secrets)
os.environ.setdefault("SARVAM_API_KEY", "test-key")
os.environ.setdefault("SARVAM_STT_MODE", "translit")
os.environ.setdefault("MAX_UPLOAD_BYTES", str(5 * 1024 * 1024))


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    from app.rate_limit import reset_rate_limits

    reset_rate_limits()
    yield
    reset_rate_limits()
