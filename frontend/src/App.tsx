import { useEffect, useMemo, useRef, useState } from "react";
import { BrowserRouter as Router, Link, Routes, Route, useLocation, useNavigate, useSearchParams, type Location } from "react-router-dom";
import Header from "./components/Header";
import SearchField, { type Origin } from "./components/SearchField";
import MapContainer, { type Frame, type MapPin, SEOUL } from "./components/MapContainer";
import Logo from "./components/Logo";
import NearbyList, { nearbyHeaderHeight } from "./components/NearbyList";
import PlaceDetail from "./components/PlaceDetail";
import Sheet from "./components/Sheet";
import SchoolDetail from "./components/SchoolDetail";
import AuthButton from "./components/AuthButton";
import LoginButtons from "./components/LoginButtons";
import NavMenu from "./components/NavMenu";
import type { Coords, LoginProvider, SavedAddress } from "./api";
import { UNIVERSITIES } from "./data/universities";
import UniversityList from "./pages/UniversityList";
import UniversityListModal from "./components/UniversityListModal";
import About from "./pages/About";
import Privacy from "./pages/Privacy";
import Rents from "./pages/Rents";
import SchoolPage from "./pages/SchoolPage";
import SavedAddresses from "./components/SavedAddresses";
import ResultsList, { TOP_COUNT } from "./components/ResultsList";
import { priceOf } from "./utils/nearby";
import { useSearch } from "./hooks/useSearch";
import { useNearby } from "./hooks/useNearby";
import { useMobile } from "./hooks/useMobile";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { FavoritesProvider, useFavorites } from "./hooks/useFavorites";
import { SCHOOL_PAGES, formatRent, pageTitle } from "./utils/pages";
import { SCHOOLS, matchSchools } from "./utils/schools";
import { shortUniversityName } from "./utils/universityName";
import "./index.css";

const schoolPins: MapPin[] = SCHOOL_PAGES.map(({ id, short, from }) => {
    const { lat, lng, name } = SCHOOLS.find((s) => s.id === id)!;
    return { id, lat, lng, title: name, name: short, value: `${formatRent(from)}만~` };
});
const NONE: string[] = [];
const NO_ADDRESSES: SavedAddress[] = [];
const LABEL_ORDER = UNIVERSITIES.map((u) => u.id);
const ALL_SCHOOLS = SCHOOLS.map((s) => s.id);
const PLACE_LABELS = 10; // 동네는 많아서 지도에 이만큼만 적는다
const PLACE_ROWS = 4; // 처음에 보이는 동네 수. 지도도 이 동네들을 비춘다
const ROW = 52;
const CLOSE_UP = 15;

// 로그인은 페이지를 떠났다 돌아오므로 보던 것을 잠시 보관한다.
const PENDING_KEY = "findu:pendingOrigin";
function takePending(): Partial<Origin> | null {
    try {
        const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null");
        sessionStorage.removeItem(PENDING_KEY);
        return pending;
    } catch {
        return null;
    }
}

// "/"는 대학 근처 월세, "/commute"는 집에서 가까운 대학. 지도를 다시 부르지 않게 한 화면이 둘 다 맡는다.
const Home = () => {
    const commuting = useLocation().pathname === "/commute";
    const nearby = useNearby();
    const [maxMinutes, setMaxMinutes] = useState<number>(60);
    const { search, reset, results, homeLocation, loading, error, needsLogin } = useSearch();
    const { user, loading: authLoading, providers, login } = useAuth();
    const [choosingLogin, setChoosingLogin] = useState(false); // "로그인하고 저장"을 눌러 방법을 고르는 중
    const { addresses, save, remove, removeAll, favoriteIds } = useFavorites();
    const [origin, setOrigin] = useState<Origin | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    // 리스트와 지도가 공유하는 선택. 한쪽에서 고르면 다른 쪽도 강조된다.
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [showAll, setShowAll] = useState(false);
    const mobile = useMobile();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [loginFailed, setLoginFailed] = useState<boolean>(searchParams.get("login") === "failed");

    useEffect(() => {
        if (searchParams.get("login") !== "failed") return;
        if (takePending()) navigate("/commute", { replace: true });
        else {
            searchParams.delete("login");
            setSearchParams(searchParams, { replace: true });
        }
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
        nearby.pick(picked.name);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 한쪽 결과는 다른 쪽을 보는 동안에도 남겨 둔다. 돌아올 때 다시 검색하면 하루 횟수를 쓰기 때문이다.
    useEffect(() => setSelectedId(null), [commuting]);

    const handleReset = () => {
        nearby.reset();
        reset();
        setOrigin(null);
        setSelectedId(null);
        setMaxMinutes(60);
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
        setSelectedId(null);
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
    const canSaveCurrent = !!user && hasSavableOrigin && !addresses.some((a) => a.address === origin.label);

    // 지도와 같은 기준(maxMinutes)으로 거른 뒤 가까운 순으로 세운다.
    const rankedResults = useMemo(
        () =>
            (results ?? [])
                .filter((r) => r.duration_minutes <= maxMinutes)
                .sort((a, b) => a.duration_minutes - b.duration_minutes),
        [results, maxMinutes]
    );

    const { school, places, steps, metric } = nearby;
    const schoolOrigin = useMemo<Origin | null>(() => school && { label: school.name }, [school]);
    const stepPlaces = steps[nearby.stepIndex]?.places ?? null;
    const walking = steps[nearby.stepIndex]?.minutes === 0;
    const place = places?.find((p) => p.id === selectedId) ?? null;

    const handlePickSchool = (name: string) => {
        setSelectedId(null);
        nearby.pick(name);
    };

    // 저장하거나 하루 검색 횟수를 다 썼을 때 로그인을 권한다. 돌아오면 같은 결과를 다시 띄워준다.
    const canOfferLoginToSave = !user && !authLoading && hasSavableOrigin;
    const handleLogin = (provider: LoginProvider) => {
        try {
            const pending = origin ? { ...origin, coords: homeLocation ?? origin.coords } : {};
            if (commuting) sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
        } catch {
            /* 저장소를 못 쓰면 복귀 후 다시 검색하면 된다 */
        }
        login(provider);
    };
    useEffect(() => {
        if (authLoading || !user) return;
        const pending = takePending();
        if (!pending) return;
        navigate("/commute", { replace: true });
        if (pending.label) handleSearch(pending.label, pending.coords);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authLoading, user]);

    const clearSelection = () => setSelectedId(null);
    // 같은 것을 다시 누르면 선택 해제. 학교를 고르기 전에는 지도의 학교를 눌러도 고를 수 있다.
    const handleSelect = (id: string) => {
        const pinned = !commuting && !places && SCHOOLS.find((s) => s.id === id);
        if (pinned) handlePickSchool(pinned.name);
        else setSelectedId((prev) => (prev === id ? null : id));
    };

    const handleSaveCurrent = () => {
        if (!origin || !homeLocation) return;
        save(origin.label, homeLocation.lat, homeLocation.lng).catch((err) =>
            showActionError(err instanceof Error ? err.message : "주소를 저장하지 못했습니다.")
        );
    };

    const saveAction = canSaveCurrent
        ? { label: "이 주소 저장", onClick: handleSaveCurrent }
        : canOfferLoginToSave
          ? {
                label: "로그인하고 저장",
                onClick: () => (providers.length > 1 ? setChoosingLogin((open) => !open) : handleLogin(providers[0] ?? "kakao")),
            }
          : null;

    // 지금 보던 찾기만 지우고 처음 화면으로 돌아간다. 다른 쪽 결과는 남겨 둔다.
    const handleClear = () => {
        setSelectedId(null);
        if (!commuting) return nearby.reset();
        setChoosingLogin(false);
        setOrigin(null);
        reset();
    };

    // ---- 지도 ----
    const pins = useMemo<MapPin[]>(() => {
        if (!commuting) {
            if (!school) return schoolPins;
            const priced = (places ?? []).filter((p) => priceOf(p, metric));
            return priced.map((p) => ({
                ...p,
                title: p.name,
                // 구획은 작고 많아서 네모 가운데에 값만 짧게 적는다. "서강대"로 줄이면 학교처럼 보여서 그런 역은 그대로 둔다
                name: p.box ? "" : p.name.endsWith("대역") ? p.name : p.name.replace(/역(?= |$)/, ""),
                value: `${p.box && metric === "rent" ? Math.round(p.rent) : formatRent(priceOf(p, metric))}만`,
                ...(p.box && { lat: (p.box[0] + p.box[2]) / 2, lng: (p.box[1] + p.box[3]) / 2 }),
            }));
        }
        const minutes = new Map(results?.map((r) => [r.university_id, r.duration_minutes]));
        return SCHOOLS.map(({ id, lat, lng, name }) => ({ id, lat, lng, title: name, value: minutes.get(id)?.toString() }));
    }, [commuting, school, places, metric, results]);

    const labeled = useMemo(() => {
        const favorites = ALL_SCHOOLS.filter((id) => favoriteIds.has(id));
        if (!commuting) return stepPlaces ? stepPlaces.map((p) => p.id) : [...favorites, ...LABEL_ORDER];
        const listed = rankedResults.slice(0, showAll ? undefined : TOP_COUNT).map((r) => r.university_id);
        // 관심 대학은 시간으로 걸러도 계속 보여준다.
        return [...listed, ...favorites];
    }, [commuting, stepPlaces, favoriteIds, rankedResults, showAll]);

    const dots = useMemo(() => {
        if (!commuting) return walking ? stepPlaces!.map((p) => p.id) : NONE; // 확대하면 글씨가 나타난다
        return results ? rankedResults.map((r) => r.university_id) : ALL_SCHOOLS;
    }, [commuting, walking, stepPlaces, results, rankedResults]);

    const frame = useMemo<Frame | null>(() => {
        if (!commuting) {
            if (!school) return SEOUL;
            if (place) return { points: [school, place], maxZoom: CLOSE_UP };
            // 이만큼 가까우면 걸어 다닐 구획이 다 들어오면서 글씨도 읽힌다.
            if (walking) return { points: [school], maxZoom: 14 };
            return stepPlaces && { points: [school, ...stepPlaces.slice(0, PLACE_ROWS)], maxZoom: CLOSE_UP };
        }
        const picked = SCHOOLS.find((s) => s.id === selectedId);
        if (picked) return { points: [picked], maxZoom: CLOSE_UP };
        if (!results) return loading ? null : SEOUL;
        if (!homeLocation) return null;
        const listed = rankedResults
            .slice(0, showAll ? undefined : TOP_COUNT)
            .flatMap((r) => SCHOOLS.find((s) => s.id === r.university_id) ?? []);
        return { points: [homeLocation, ...listed], maxZoom: 14 };
        // 통학 시간 슬라이더는 1분마다 바뀌어서, 움직일 때마다 지도가 따라가면 어지럽다.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [commuting, school, place, stepPlaces, walking, selectedId, results, loading, homeLocation, showAll]);

    const litId = selectedId ?? (commuting ? null : (stepPlaces?.[0].id ?? null));
    const litArea = (!commuting && places?.find((p) => p.id === litId)?.box) || null;

    // ---- 시트 ----
    const showResults = commuting ? loading || results !== null : nearby.loading || places !== null;
    // 휴대폰에서 학교를 고르면 목록 대신 그 학교를 보여준다. PC는 자리가 넓어 목록에서 강조만 한다.
    const detailId = mobile && commuting ? selectedId : null;
    const showList = showResults && !detailId && !place;
    const searching = showResults || !!detailId; // 첫 화면이 아니다
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const detailExpanded = detailId !== null && expandedId === detailId;
    const loginChoices = commuting && choosingLogin && canOfferLoginToSave;

    const rowCount = loading ? TOP_COUNT : showAll ? rankedResults.length : Math.min(rankedResults.length, TOP_COUNT) + 1;
    const nearbyHeader = nearbyHeaderHeight(steps, nearby.hasPerPyeong);
    const sheetHeights = commuting
        ? // 손잡이, 제목, 슬라이더, 줄, 아래 여백
          { listHeight: 120 + Math.max(rowCount, 2) * ROW + 32 + (loginChoices ? 200 : 0) }
        : {
              listHeight: nearbyHeader + (stepPlaces?.length ?? PLACE_ROWS) * ROW + 20,
              // 다음 줄이 조금 보여야 더 있는 줄 안다
              restHeight: nearbyHeader + (PLACE_ROWS + 0.4) * ROW,
              foldedHeight: nearby.hasPerPyeong ? 158 : 104,
          };
    const canShowAll = commuting && showList && !loading && !showAll && rankedResults.length > TOP_COUNT;
    const loginError = loginFailed ? "로그인하지 못했습니다. 다시 시도해 주세요." : null;

    return (
        <div className="relative h-[100dvh] overflow-hidden">
            {/* isolate: 지도 핀의 z-index가 시트 위로 올라오지 않게 가둔다 */}
            <div className="absolute inset-0 isolate">
                <MapContainer
                    pins={pins}
                    labeled={labeled}
                    maxLabels={!commuting && school && !walking ? PLACE_LABELS : Infinity}
                    dots={dots}
                    litId={litId}
                    area={litArea}
                    nameLit={commuting && !detailId}
                    home={commuting ? homeLocation : null}
                    school={commuting ? null : school}
                    savedAddresses={commuting ? addresses : NO_ADDRESSES}
                    frame={frame}
                    onSelect={handleSelect}
                    onMapClick={clearSelection}
                />
            </div>

            <Sheet
                mode={showList ? "list" : "fit"}
                {...sheetHeights}
                foldedHeight={showList ? sheetHeights.foldedHeight : undefined}
                openKey={`${commuting ? origin?.label : school?.id}-${commuting}-${loading || nearby.loading}-${detailId ?? place?.id}`}
                expanded={detailExpanded}
                onExpand={
                    detailId
                        ? detailExpanded
                            ? undefined
                            : () => setExpandedId(detailId)
                        : canShowAll
                          ? () => setShowAll(true)
                          : undefined
                }
                onRest={() => setExpandedId(null)}
                onDismiss={detailId || place ? clearSelection : undefined}
            >
                <div
                    className={`h-11 items-center justify-between pl-5 pr-3.5 md:mb-3 md:flex md:shrink-0 md:pl-6 md:pr-4 md:pt-4 md:box-content ${
                        searching ? "hidden" : "flex"
                    }`}
                >
                    <Link to="/" onClick={handleReset} aria-label="findU 처음으로" className="-m-2 p-2 transition-opacity active:opacity-50">
                        <Logo />
                    </Link>
                    <div className="relative flex items-center">
                        {(commuting || user) && <AuthButton inSheet onLogin={handleLogin} />}
                        <NavMenu />
                    </div>
                </div>

                {!searching && (
                    <h1 className="enter px-5 pb-5 pt-5 text-large font-bold tracking-[-0.02em] md:px-6 md:pb-4 md:pt-0">
                        {commuting ? (
                            "집에서 가까운 대학"
                        ) : (
                            <>
                                대학가 자취방 월세
                                <span className="mt-1.5 block text-title font-medium tracking-normal">국토교통부 실거래가 기준</span>
                            </>
                        )}
                    </h1>
                )}

                <div className={`shrink-0 px-5 md:block md:px-6 ${detailId ? "hidden" : ""}`}>
                    {commuting ? (
                        <SearchField
                            key="home"
                            origin={origin}
                            onSearch={handleSearch}
                            loading={loading}
                            error={error ?? actionError ?? loginError}
                            placeholder="집 주소나 가까운 역"
                            label="출발지"
                            floating={showResults}
                            onClear={handleClear}
                        />
                    ) : (
                        <SearchField
                            key="school"
                            origin={schoolOrigin}
                            onSearch={handlePickSchool}
                            loading={nearby.loading}
                            error={nearby.error ?? loginError}
                            placeholder="대학 이름"
                            label="대학"
                            floating={showResults}
                            onClear={handleClear}
                            matchOptions={matchSchools}
                        />
                    )}
                </div>

                {!searching && (
                    <div className="shrink-0 px-5 pb-4 md:px-6 md:pb-3">
                        {commuting && needsLogin && !user && (
                            <div className="enter">
                                <LoginButtons onLogin={handleLogin} />
                            </div>
                        )}
                        {commuting && (
                            <SavedAddresses addresses={addresses} onSelect={handleSearch} onRemove={remove} onRemoveAll={removeAll} />
                        )}
                    </div>
                )}

                {!commuting && showList && (
                    <NearbyList
                        steps={steps}
                        index={nearby.stepIndex}
                        onIndexChange={nearby.setStepIndex}
                        metric={metric}
                        onMetricChange={nearby.hasPerPyeong ? nearby.setMetric : null}
                        onSelect={handleSelect}
                    />
                )}
                {!commuting && place && school && (
                    <PlaceDetail
                        key={place.id}
                        place={place}
                        all={places!}
                        metric={metric}
                        schoolName={shortUniversityName(school.id, school.name)}
                        onClose={clearSelection}
                    />
                )}
                {commuting && showList && (
                    <ResultsList
                        results={rankedResults}
                        loading={loading}
                        title={loading ? "통학 시간 계산 중" : `${maxMinutes}분 이내 ${rankedResults.length}곳`}
                        minutes={maxMinutes}
                        onMinutesChange={setMaxMinutes}
                        selectedId={selectedId}
                        onSelect={handleSelect}
                        saveAction={saveAction}
                        showAll={showAll}
                        onShowAll={() => setShowAll(true)}
                    >
                        {loginChoices && <LoginButtons onLogin={handleLogin} />}
                    </ResultsList>
                )}
                {detailId && (
                    <SchoolDetail
                        key={detailId}
                        id={detailId}
                        result={results?.find((r) => r.university_id === detailId) ?? null}
                        expanded={detailExpanded}
                        onClose={clearSelection}
                        onShowPlaces={() => {
                            const picked = SCHOOLS.find((s) => s.id === detailId);
                            if (!picked) return;
                            handlePickSchool(picked.name);
                            navigate("/");
                        }}
                        onLogin={handleLogin}
                    />
                )}
            </Sheet>
        </div>
    );
};

const ConditionalHeader = () => {
    const location = useLocation();
    const state = location.state as { backgroundLocation?: Location } | null;
    const effectivePath = state?.backgroundLocation?.pathname ?? location.pathname;
    if (effectivePath === "/" || effectivePath === "/commute") return null;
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
                    <Route element={<Home />}>
                        <Route path="/" />
                        <Route path="/commute" />
                    </Route>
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
