# Vercel 서울 리전에서 백엔드를 돌린다. 코드는 배포할 때 scripts/copy-backend.mjs가 backend/에서 복사해 온다.
import os
import sys
from pathlib import Path

# 이 비밀번호는 Railway 주소로 바로 들어오는 요청을 막던 것이다. 여기서는 따로 열린 주소가 없다.
os.environ.pop("PROXY_SECRET", None)

sys.path.insert(0, str(Path(__file__).parent / "_backend"))

from main import app  # noqa: E402,F401
