import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrowserRouter as Router, Routes, Route, useLocation, useNavigate, useSearchParams, type Location } from "react-router-dom";
import Header from "./components/Header";
import MinimalSearchBar, { type Origin } from "./components/MinimalSearchBar";
import MapContainer, { type MapContainerHandle } from "./components/MapContainer";
import AuthButton from "./components/AuthButton";
import KakaoLoginButton from "./components/KakaoLoginButton";
import UniversityList from "./pages/UniversityList";
import UniversityListModal from "./components/UniversityListModal";
import About from "./pages/About";
import SavedAddresses from "./components/SavedAddresses";
import ResultsPanel, { TOP_COUNT } from "./components/ResultsPanel";
import CookieConsent from "./components/CookieConsent";
import { fetchUniversities, type Coords } from "./api";
import { useSearch } from "./hooks/useSearch";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { FavoritesProvider, useFavorites } from "./hooks/useFavorites";
import type { University } from "./types/university";
import "./index.css";

const Home = () => {
    const [universities, setUniversities] = useState<University[]>([]);
    const [maxMinutes, setMaxMinutes] = useState<number>(60);
    const { search, reset, results, homeLocation, loading, error, needsLogin } = useSearch();
    const { user, loading: authLoading, login } = useAuth();
    const { addresses, save, favoriteIds } = useFavorites();
    const [origin, setOrigin] = useState<Origin | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    // 리스트와 지도가 공유하는 선택 대학. 한쪽에서 고르면 다른 쪽도 강조된다.
    const [selectedUniversityId, setSelectedUniversityId] = useState<string | null>(null);
    const [showAll, setShowAll] = useState(false);
    const mapRef = useRef<MapContainerHandle | null>(null);
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [loginFailed, setLoginFailed] = useState<boolean>(
        searchParams.get("login") === "failed"
    );

    useEffect(() => {
        if (searchParams.get("login") !== "failed") return;
        searchParams.delete("login");
        setSearchParams(searchParams, { replace: true });
        const timer = setTimeout(() => setLoginFailed(false), 4000);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        fetchUniversities().then(setUniversities).catch(() => {});
    }, []);

    const handleReset = () => {
        reset();
        setOrigin(null);
        setSelectedUniversityId(null);
        setMaxMinutes(60);
        mapRef.current?.resetView();
        navigate("/", { state: null, replace: true });
    };

    const handleSearch = (label: string, coords?: Coords) => {
        // 이미 화면에 있는 출발지를 다시 검색하면 하루 횟수만 쓰게 되므로 그대로 둔다.
        const isShown =
            !!results &&
            origin?.label === label &&
            origin.coords?.lat === coords?.lat &&
            origin.coords?.lng === coords?.lng;
        if (isShown) return;
        setOrigin({ label, coords });
        setShowAll(false);
        setSelectedUniversityId(null);
        search(label, coords);
    };

    // 로그아웃(또는 세션 만료)으로 user가 사라지면 검색·마커까지 초기화해 로그인 흔적을 남기지 않는다.
    const prevUserRef = useRef(user);
    useEffect(() => {
        if (prevUserRef.current && !user) handleReset();
        prevUserRef.current = user;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user]);

    const showActionError = (message: string) => {
        setActionError(message);
        setTimeout(() => setActionError(null), 4000);
    };

    // 저장할 수 있는 건 결과가 나온 출발지뿐이다. 이미 저장한 주소면 버튼을 숨긴다.
    const hasSavableOrigin = !!origin && !!homeLocation && !loading;
    const canSaveCurrent =
        !!user && hasSavableOrigin && !addresses.some((a) => a.address === origin.label);

    // 지도와 같은 기준(maxMinutes)으로 거른 뒤 가까운 순으로 세운다 — 이게 findU의 "순위"다.
    const rankedResults = useMemo(
        () =>
            (results ?? [])
                .filter((r) => r.duration_minutes <= maxMinutes)
                .sort((a, b) => a.duration_minutes - b.duration_minutes),
        [results, maxMinutes]
    );
    const showResultsPanel = loading || results !== null;

    // 로그인은 주소를 저장하거나 하루 검색 횟수를 다 썼을 때 요구한다. 카카오 로그인은 페이지를 떠났다 돌아오므로
    // 검색하던 주소를 잠시 보관했다가, 돌아오면 같은 결과를 다시 띄워준다.
    const PENDING_KEY = "findu:pendingOrigin";
    const canOfferLoginToSave = !user && !authLoading && hasSavableOrigin;
    const handleLoginAndReturn = () => {
        if (!origin) return;
        try {
            sessionStorage.setItem(PENDING_KEY, JSON.stringify({ ...origin, coords: homeLocation ?? origin.coords }));
        } catch {
            /* 저장소를 못 쓰면 복귀 후 다시 검색하면 된다 */
        }
        login();
    };
    useEffect(() => {
        if (authLoading || !user) return;
        let pending: Origin | null = null;
        try {
            pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null");
            sessionStorage.removeItem(PENDING_KEY);
        } catch {
            pending = null;
        }
        if (pending) handleSearch(pending.label, pending.coords);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authLoading, user]);

    // 같은 대학을 다시 누르면 선택 해제. MapContainer effect 의존성이라 참조를 고정한다.
    const handleSelectUniversity = useCallback((id: string) => {
        setSelectedUniversityId((prev) => (prev === id ? null : id));
    }, []);
    const handleClearSelection = useCallback(() => setSelectedUniversityId(null), []);

    const handleSaveCurrent = () => {
        if (!origin || !homeLocation) return;
        save(origin.label, homeLocation.lat, homeLocation.lng).catch((err) =>
            showActionError(err instanceof Error ? err.message : "주소 저장에 실패했어요.")
        );
    };

    const saveAction = canSaveCurrent
        ? { label: "이 주소 저장", onClick: handleSaveCurrent }
        : canOfferLoginToSave
          ? { label: "로그인하고 저장", onClick: handleLoginAndReturn }
          : null;

    return (
        <div className="flex h-[100dvh] flex-col overflow-hidden md:flex-row">
            <main className="z-20 flex shrink-0 flex-col bg-white md:h-full md:w-[360px] md:border-r md:border-line">
                <div className="shrink-0 px-5 pb-4 pt-3 md:px-6 md:pb-6 md:pt-5">
                    <div className="mb-3 flex h-11 items-center justify-between md:mb-5">
                        <button type="button" onClick={handleReset} className="text-title font-semibold" aria-label="findU 처음으로">
                            findU
                        </button>
                        <AuthButton onLogin={origin ? handleLoginAndReturn : undefined} />
                    </div>
                    {!showResultsPanel && (
                        <h1 className="mb-3 text-title font-semibold md:mb-4 md:text-display">
                            우리 집에서 <br className="hidden md:block" />
                            가까운 대학 찾기
                        </h1>
                    )}
                    <MinimalSearchBar
                        origin={origin}
                        onSearch={handleSearch}
                        loading={loading}
                        error={error ?? actionError ?? (loginFailed ? "카카오 로그인에 실패했어요. 다시 시도해 주세요." : null)}
                    />
                    {needsLogin && !user && (
                        <div className="mt-3">
                            <KakaoLoginButton onClick={handleLoginAndReturn} />
                        </div>
                    )}
                    <SavedAddresses addresses={addresses} onSelect={handleSearch} />
                    {!showResultsPanel && (
                        <p className="mt-4 hidden text-sub md:block">
                            서울·수도권 대학 {universities.length || 38}곳을 통학 시간순으로 보여줘요.
                        </p>
                    )}
                </div>

                {showResultsPanel && (
                    <ResultsPanel
                        results={rankedResults}
                        loading={loading}
                        origin={origin?.label ?? null}
                        maxMinutes={maxMinutes}
                        onMaxMinutesChange={setMaxMinutes}
                        selectedId={selectedUniversityId}
                        onSelect={handleSelectUniversity}
                        saveAction={saveAction}
                        showAll={showAll}
                        onShowAll={() => setShowAll(true)}
                    />
                )}
            </main>

            {/* isolate: 지도 핀의 z-index가 결과 시트 위로 올라오지 않게 가둔다 */}
            <div className="relative isolate min-h-0 min-w-0 flex-1 border-t border-line md:border-t-0">
                <MapContainer
                    ref={mapRef}
                    homeLocation={homeLocation}
                    universities={universities}
                    commuteResults={results}
                    visibleUniversityIds={null}
                    selectedUniversityId={selectedUniversityId}
                    onSelectUniversity={handleSelectUniversity}
                    onMapClick={handleClearSelection}
                    maxMinutes={maxMinutes}
                    labelCount={showAll ? Infinity : TOP_COUNT}
                    savedAddresses={addresses}
                    favoriteUniversityIds={favoriteIds}
                />
            </div>
        </div>
    );
};

const ConditionalHeader = () => {
    const location = useLocation();
    const state = location.state as { backgroundLocation?: Location } | null;
    const effectivePath = state?.backgroundLocation?.pathname ?? location.pathname;
    if (effectivePath === "/") return null;
    return <Header />;
};

const AppContent = () => {
    const location = useLocation();
    const state = location.state as { backgroundLocation?: Location } | null;
    const backgroundLocation = state?.backgroundLocation;
    const { user } = useAuth();

    return (
        <FavoritesProvider enabled={!!user}>
            <div className="min-h-screen">
                <CookieConsent />
                <ConditionalHeader />
                <Routes location={backgroundLocation || location}>
                    <Route path="/" element={<Home />} />
                    <Route path="/universities" element={<UniversityList />} />
                    <Route path="/about" element={<About />} />
                </Routes>
                {backgroundLocation && (
                    <Routes>
                        <Route path="/universities" element={<UniversityListModal />} />
                    </Routes>
                )}
            </div>
        </FavoritesProvider>
    );
};

function App() {
    return (
        <Router>
            <AuthProvider>
                <AppContent />
            </AuthProvider>
        </Router>
    );
}

export default App;
