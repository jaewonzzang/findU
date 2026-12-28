import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrowserRouter as Router, Routes, Route, useLocation, useNavigate, useSearchParams, type Location } from "react-router-dom";
import Header from "./components/Header";
import MinimalSearchBar, { type Origin } from "./components/MinimalSearchBar";
import MapContainer, { type MapContainerHandle } from "./components/MapContainer";
import AuthButton from "./components/AuthButton";
import LoginButtons from "./components/LoginButtons";
import NavMenu from "./components/NavMenu";
import type { LoginProvider } from "./api";
import UniversityList from "./pages/UniversityList";
import UniversityListModal from "./components/UniversityListModal";
import About from "./pages/About";
import Privacy from "./pages/Privacy";
import Rents from "./pages/Rents";
import SchoolPage from "./pages/SchoolPage";
import SavedAddresses from "./components/SavedAddresses";
import ResultsPanel, { TOP_COUNT } from "./components/ResultsPanel";
import { fetchUniversities, type Coords } from "./api";
import { useSearch } from "./hooks/useSearch";
import { useNeighborhoods } from "./hooks/useNeighborhoods";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { FavoritesProvider, useFavorites } from "./hooks/useFavorites";
import { pageTitle } from "./utils/pages";
import { SCHOOLS, matchSchools } from "./utils/schools";
import { shortUniversityName } from "./utils/universityName";
import type { CommuteResult, University } from "./types/university";
import "./index.css";

type Mode = "home" | "school";
const MODES: [Mode, string][] = [
    ["home", "집에서 대학 찾기"],
    ["school", "대학에서 동네 찾기"],
];

const Home = () => {
    const [mode, setMode] = useState<Mode>("home");
    const nearby = useNeighborhoods();
    const [universities, setUniversities] = useState<University[]>([]);
    const [maxMinutes, setMaxMinutes] = useState<number>(60);
    const { search, reset, results, homeLocation, loading, error, needsLogin } = useSearch();
    const { user, loading: authLoading, providers, login } = useAuth();
    const [choosingLogin, setChoosingLogin] = useState(false); // "로그인하고 저장"을 눌러 방법을 고르는 중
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

    // 학교 페이지의 "지도에서 보기"로 왔으면 그 학교를 바로 보여준다.
    useEffect(() => {
        const picked = SCHOOLS.find((s) => s.id === searchParams.get("school"));
        if (!picked) return;
        searchParams.delete("school");
        setSearchParams(searchParams, { replace: true });
        setMode("school");
        nearby.pick(picked.name);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        fetchUniversities().then(setUniversities).catch(() => {});
    }, []);

    const handleReset = () => {
        setMode("home");
        nearby.reset();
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

    // 한쪽 결과는 다른 쪽을 보는 동안에도 남겨 둔다. 돌아올 때 다시 검색하면 하루 횟수를 쓰기 때문이다.
    const isSchoolMode = mode === "school";
    const handleModeChange = (next: Mode) => {
        if (next === mode) return;
        setMode(next);
        setSelectedUniversityId(null);
        if (next === "school" ? !nearby.neighborhoods : !results) mapRef.current?.resetView();
    };

    // 동네도 대학과 같은 목록과 지도에 그린다.
    const places = useMemo<University[]>(
        () => (nearby.neighborhoods ?? []).map((n) => ({ id: n.id, name: n.name, address: "", lat: n.lat, lng: n.lng })),
        [nearby.neighborhoods]
    );
    const placeResults = useMemo<CommuteResult[] | null>(
        () =>
            nearby.neighborhoods?.map((n) => ({
                university_id: n.id,
                university_name: n.name,
                university_address: "",
                duration_minutes: n.duration_minutes,
                transport_mode: "transit",
                route_summary: n.route_summary,
            })) ?? null,
        [nearby.neighborhoods]
    );
    const rents = useMemo(
        () => new Map((nearby.neighborhoods ?? []).flatMap((n) => (n.monthly_rent ? [[n.id, n.monthly_rent] as const] : []))),
        [nearby.neighborhoods]
    );
    const { school } = nearby;
    const schoolOrigin = useMemo<Origin | null>(() => (school ? { label: school.name } : null), [school]);
    const schoolLabel = school ? shortUniversityName(school.id, school.name) : "";
    // 캠퍼스가 붙은 이름은 "경희대학교 국제캠퍼스에서"로 읽히게 한다.
    const schoolTitle = school?.name.includes(" ") ? `${school.name}캠퍼스` : school?.name;

    const handlePickSchool = (name: string) => {
        setSelectedUniversityId(null);
        nearby.pick(name);
    };
    // 학교를 고르기 전에는 지도의 학교 핀을 눌러도 고를 수 있다. 지도 effect 의존성이라 참조를 고정한다.
    const pickSchoolRef = useRef(handlePickSchool);
    pickSchoolRef.current = handlePickSchool;
    const handlePickPin = useCallback((id: string) => {
        const pinned = SCHOOLS.find((s) => s.id === id);
        if (pinned) pickSchoolRef.current(pinned.name);
    }, []);

    const showResultsPanel = isSchoolMode
        ? nearby.loading || nearby.neighborhoods !== null
        : loading || results !== null;

    // 로그인은 주소를 저장하거나 하루 검색 횟수를 다 썼을 때 요구한다. 로그인은 페이지를 떠났다 돌아오므로
    // 검색하던 주소를 잠시 보관했다가, 돌아오면 같은 결과를 다시 띄워준다.
    const PENDING_KEY = "findu:pendingOrigin";
    const canOfferLoginToSave = !user && !authLoading && hasSavableOrigin;
    const handleLoginAndReturn = (provider: LoginProvider) => {
        if (!origin) return;
        try {
            sessionStorage.setItem(PENDING_KEY, JSON.stringify({ ...origin, coords: homeLocation ?? origin.coords }));
        } catch {
            /* 저장소를 못 쓰면 복귀 후 다시 검색하면 된다 */
        }
        login(provider);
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
          ? {
                label: "로그인하고 저장",
                onClick: () =>
                    providers.length > 1 ? setChoosingLogin((open) => !open) : handleLoginAndReturn(providers[0] ?? "kakao"),
            }
          : null;

    return (
        <div className="flex h-[100dvh] flex-col overflow-hidden md:flex-row">
            <main className="z-20 flex shrink-0 flex-col bg-white md:h-full md:w-[360px] md:border-r md:border-line">
                <div className="shrink-0 px-5 pb-4 pt-3 md:px-6 md:pb-6 md:pt-5">
                    <div className="mb-3 flex h-11 items-center justify-between md:mb-5">
                        <button type="button" onClick={handleReset} className="text-title font-semibold" aria-label="findU 처음으로">
                            findU
                        </button>
                        <div className="relative flex items-center gap-4">
                            <AuthButton onLogin={origin ? handleLoginAndReturn : undefined} />
                            <NavMenu />
                        </div>
                    </div>
                    <h1 className="sr-only">집에서 가까운 대학, 대학에서 가까운 동네 찾기</h1>
                    <div role="group" aria-label="찾는 방법" className="mb-3 flex gap-5 md:mb-4">
                        {MODES.map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={mode === value}
                                onClick={() => handleModeChange(value)}
                                className={`h-10 border-b-2 ${
                                    mode === value
                                        ? "border-ink font-semibold"
                                        : "border-transparent text-sub hover:text-ink"
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    {isSchoolMode ? (
                        <MinimalSearchBar
                            key="school"
                            origin={schoolOrigin}
                            onSearch={handlePickSchool}
                            loading={nearby.loading}
                            error={nearby.error}
                            placeholder="대학 이름"
                            label="대학"
                            matchOptions={matchSchools}
                        />
                    ) : (
                        <MinimalSearchBar
                            key="home"
                            origin={origin}
                            onSearch={handleSearch}
                            loading={loading}
                            error={error ?? actionError ?? (loginFailed ? "로그인에 실패했어요. 다시 시도해 주세요." : null)}
                            placeholder="집 주소나 가까운 역"
                            label="출발지"
                        />
                    )}
                    {!isSchoolMode && (needsLogin || (choosingLogin && canOfferLoginToSave)) && !user && (
                        <div className="mt-3">
                            <LoginButtons onLogin={handleLoginAndReturn} />
                        </div>
                    )}
                    {!isSchoolMode && <SavedAddresses addresses={addresses} onSelect={handleSearch} />}
                    {!showResultsPanel && (
                        <p className="mt-4 hidden text-sub md:block">
                            {isSchoolMode
                                ? "학교 다니기 가까운 역 5곳을 보여줘요."
                                : `서울·수도권 대학 ${universities.length || 38}곳을 통학 시간순으로 보여줘요.`}
                        </p>
                    )}
                </div>

                {showResultsPanel && isSchoolMode && (
                    <ResultsPanel
                        key="school"
                        results={placeResults ?? []}
                        loading={nearby.loading}
                        title={nearby.loading ? "가까운 동네 찾는 중" : `${schoolTitle}에서 가까운 동네`}
                        rents={rents}
                        selectedId={selectedUniversityId}
                        onSelect={handleSelectUniversity}
                        saveAction={null}
                        showAll
                        onShowAll={() => {}}
                    />
                )}
                {showResultsPanel && !isSchoolMode && (
                    <ResultsPanel
                        key="home"
                        results={rankedResults}
                        loading={loading}
                        title={loading ? "통학 시간 계산 중" : `${maxMinutes}분 안에 ${rankedResults.length}곳`}
                        slider={{ minutes: maxMinutes, onChange: setMaxMinutes }}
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
                    homeLocation={isSchoolMode ? school : homeLocation}
                    homeLabel={isSchoolMode ? schoolLabel : undefined}
                    universities={isSchoolMode && placeResults ? places : universities}
                    commuteResults={isSchoolMode ? placeResults : results}
                    selectedUniversityId={selectedUniversityId}
                    onSelectUniversity={isSchoolMode && !placeResults ? handlePickPin : handleSelectUniversity}
                    onMapClick={handleClearSelection}
                    maxMinutes={isSchoolMode ? Infinity : maxMinutes}
                    labelCount={isSchoolMode || !showAll ? TOP_COUNT : Infinity}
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

    useEffect(() => {
        document.title = pageTitle(location.pathname);
    }, [location.pathname]);

    return (
        <FavoritesProvider enabled={!!user}>
            <div className="min-h-screen">
                <ConditionalHeader />
                <Routes location={backgroundLocation || location}>
                    <Route path="/" element={<Home />} />
                    <Route path="/universities" element={<UniversityList />} />
                    <Route path="/schools/:school" element={<SchoolPage />} />
                    <Route path="/rents" element={<Rents />} />
                    <Route path="/about" element={<About />} />
                    <Route path="/privacy" element={<Privacy />} />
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
