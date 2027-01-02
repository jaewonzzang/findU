// 주소마다 HTML 파일을 만들고 sitemap.xml을 적는다. 화면은 브라우저에서 React가 다시 그린다.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { PAGE_METAS, SITE, render } from "../dist-ssr/prerender.mjs";

const dist = new URL("../dist/", import.meta.url);
const template = await readFile(new URL("index.html", dist), "utf8");
const escape = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function put(html, pattern, value) {
    if (!pattern.test(html)) throw new Error(`index.html에 ${pattern}이 없음`);
    return html.replace(pattern, (_, before, after) => before + value + after);
}

for (const { path, title, description } of PAGE_METAS) {
    let html = put(template, /(<div id="root">)(<\/div>)/, render(path));
    html = put(html, /(<link rel="canonical" href=")[^"]*(")/, SITE + path);
    // 첫 화면은 index.html에 적어 둔 문구를 그대로 쓴다.
    if (path !== "/") {
        if (path !== "/commute") {
            html = put(html, /()<link rel="preload" as="script"[^>]*>()/, "");
            html = put(html, /()(?:<link rel="preconnect"[^>]*>\s*)+()/, "");
        }
        html = put(html, /(<title>)[^<]*(<\/title>)/, escape(title));
        html = put(html, /(<meta name="description" content=")[^"]*(")/, escape(description));
        html = put(html, /(<meta property="og:title" content=")[^"]*(")/, escape(title.replace(" | findU", "")));
        html = put(html, /(<meta property="og:description" content=")[^"]*(")/, escape(description));
        html = put(html, /(<meta property="og:url" content=")[^"]*(")/, SITE + path);
    }
    const dir = new URL(`.${path === "/" ? "/" : `${path}/`}`, dist);
    await mkdir(dir, { recursive: true });
    await writeFile(new URL("index.html", dir), html);
}

const urls = PAGE_METAS.map(({ path }) => `  <url><loc>${SITE}${path}</loc></url>`).join("\n");
await writeFile(
    new URL("sitemap.xml", dist),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
);
await rm(new URL("../dist-ssr/", import.meta.url), { recursive: true });
console.log(`${PAGE_METAS.length}쪽 저장`);
