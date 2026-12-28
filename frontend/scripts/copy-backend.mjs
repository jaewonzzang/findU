// Vercel은 frontend/ 안의 파일만 서버 함수에 담는다. 그래서 빌드할 때 백엔드를 복사해 둔다.
import { cp, rm } from "node:fs/promises";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

const from = fileURLToPath(new URL("../../backend", import.meta.url));
const to = fileURLToPath(new URL("../api/_backend", import.meta.url));
const SKIP = new Set(["tests", "migrations", "__pycache__", ".pytest_cache"]);

await rm(to, { recursive: true, force: true });
await cp(from, to, {
    recursive: true,
    filter: (path) => !SKIP.has(basename(path)) && !basename(path).startsWith(".env"),
});
