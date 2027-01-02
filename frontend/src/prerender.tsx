// 배포할 때만 쓴다. scripts/prerender.mjs가 불러서 검색 로봇이 읽을 HTML을 만든다.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import Header from "./components/Header";
import { AuthProvider } from "./hooks/useAuth";
import { FavoritesProvider } from "./hooks/useFavorites";
import About from "./pages/About";
import Privacy from "./pages/Privacy";
import Rents from "./pages/Rents";
import SchoolPage from "./pages/SchoolPage";
import UniversityList from "./pages/UniversityList";
import { PAGE_METAS, SCHOOL_PAGES, SITE } from "./utils/pages";

export { PAGE_METAS, SITE };

const PAGES: Record<string, ReactNode> = {
    "/rents": <Rents />,
    "/universities": <UniversityList />,
    "/about": <About />,
    "/privacy": <Privacy />,
};

export function render(path: string): string {
    // 지도 화면은 미리 그릴 수 없다. 스크립트를 못 읽는 로봇에게 줄 글과 링크만 둔다.
    if (path === "/commute") {
        return renderToStaticMarkup(
            <noscript>
                <h1>집에서 가까운 대학</h1>
                <a href="/universities">대학 목록</a>
            </noscript>
        );
    }
    if (path === "/") {
        return renderToStaticMarkup(
            <noscript>
                <h1>대학 근처 자취방, 실제로 계약된 월세</h1>
                <a href="/commute">집에서 가까운 대학</a>
                <a href="/rents">서울 대학가 월세 순위</a>
                <ul>
                    {SCHOOL_PAGES.map((s) => (
                        <li key={s.id}>
                            <a href={s.path}>{s.short} 자취방 월세</a>
                        </li>
                    ))}
                </ul>
            </noscript>
        );
    }
    return renderToStaticMarkup(
        <StaticRouter location={path}>
            <AuthProvider>
                <FavoritesProvider enabled={false}>
                    <div className="min-h-screen">
                        <Header />
                        {PAGES[path] ?? <SchoolPage />}
                    </div>
                </FavoritesProvider>
            </AuthProvider>
        </StaticRouter>
    );
}
