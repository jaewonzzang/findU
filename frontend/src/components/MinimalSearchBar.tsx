// src/components/MinimalSearchBar.tsx
import React, { useEffect, useRef, useState } from "react";
import { AddressSuggestion, Coords, Station, fetchAutocomplete, fetchStations } from "../api";
import { exactStation, matchStations, mergeSuggestions } from "../utils/stations";

export interface Origin {
    label: string;
    coords?: Coords;
}

interface MinimalSearchBarProps {
    origin: Origin | null; // 지금 결과의 출발지. 저장 주소로 검색해도 입력창이 따라온다.
    onSearch: (label: string, coords?: Coords) => void;
    loading?: boolean;
    error?: string | null;
    placeholder: string;
    label: string;
    // 정해진 목록에서만 고를 때 쓴다. 빈 입력에는 목록 전체를 돌려준다.
    matchOptions?: (query: string) => AddressSuggestion[];
}

const MinimalSearchBar: React.FC<MinimalSearchBarProps> = ({
    origin,
    onSearch,
    loading,
    error,
    placeholder,
    label,
    matchOptions,
}) => {
    const [value, setValue] = useState(origin?.label ?? "");
    const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);

    const inputRef = useRef<HTMLInputElement>(null);
    const stationsRef = useRef<Station[]>([]);
    const debounceRef = useRef<ReturnType<typeof setTimeout>>();
    const seqRef = useRef(0); // 뒤늦게 도착한 응답이 최신 입력을 덮어쓰지 않게 하는 순번

    useEffect(() => {
        if (matchOptions) return;
        fetchStations()
            .then((list) => (stationsRef.current = list))
            .catch(() => {}); // 못 받으면 장소 검색만 쓴다
    }, [matchOptions]);
    useEffect(() => () => clearTimeout(debounceRef.current), []);
    useEffect(() => setValue(origin?.label ?? ""), [origin]);

    const runSearch = (label: string, coords?: Coords) => {
        if (!label.trim()) return;
        // 검색이 시작된 뒤에 도착하는 자동완성이 목록을 다시 열지 않게 한다.
        clearTimeout(debounceRef.current);
        seqRef.current++;
        setOpen(false);
        setSuggestions([]);
        setActiveIndex(-1);
        // 휴대폰에서는 키보드가 결과를 가리지 않게 내린다.
        if (window.matchMedia("(pointer: coarse)").matches) inputRef.current?.blur();
        onSearch(label, coords);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const v = e.target.value;
        setValue(v);
        clearTimeout(debounceRef.current);

        // 역은 가지고 있는 목록에서 바로 찾아 보여주고, 주소와 장소는 응답이 오면 뒤에 붙인다.
        const mySeq = ++seqRef.current;
        const stations = matchOptions ? matchOptions(v) : matchStations(stationsRef.current, v);
        const show = (list: AddressSuggestion[]) => {
            setSuggestions(list);
            setOpen(list.length > 0);
        };
        show(stations);
        setActiveIndex(-1);
        if (matchOptions || v.trim().length < 2) return;

        debounceRef.current = setTimeout(async () => {
            const places = await fetchAutocomplete(v.trim());
            if (mySeq !== seqRef.current) return; // 그사이 더 쳤거나 검색했으면 버린다
            show(mergeSuggestions(stations, places));
        }, 200);
    };

    // 역 주소("양화로 지하 55")는 Naver 지오코딩이 안 되므로 자동완성이 준 좌표를 함께 넘긴다.
    // 좌표가 있으니 화면에는 주소 대신 고른 이름("합정역 2호선")을 쓴다.
    const select = (s: AddressSuggestion) => {
        setValue(s.name);
        runSearch(s.name, { lat: s.lat, lng: s.lng });
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (open && activeIndex >= 0 && activeIndex < suggestions.length) {
            select(suggestions[activeIndex]);
            return;
        }
        // 같은 출발지를 다시 검색하면 좌표도 다시 쓴다.
        if (value === origin?.label) return runSearch(value, origin.coords);
        // 이름을 그대로 쳤으면 위치를 이미 아니까 서버가 다시 찾지 않게 한다.
        const typed = value.trim();
        if (matchOptions) {
            const [first] = matchOptions(typed);
            if (first) select(first);
            else runSearch(typed);
            return;
        }
        const known = exactStation(stationsRef.current, typed) ?? suggestions.find((s) => s.name === typed);
        if (known) select(known);
        else runSearch(value);
    };

    const handleFocus = () => {
        if (matchOptions) {
            // 이미 고른 이름이 들어 있으면 다른 것을 고르려는 것이니 전체를 보여준다.
            const list = matchOptions(value === origin?.label ? "" : value);
            inputRef.current?.select();
            setSuggestions(list);
            setOpen(list.length > 0);
        } else if (suggestions.length > 0) setOpen(true);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        // 한글을 조합하는 중의 키는 두 번 들어와서 후보를 하나씩 건너뛰게 된다.
        if (e.nativeEvent.isComposing) return;
        if (!open || suggestions.length === 0) return;
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((i) => (i + 1) % suggestions.length);
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
        } else if (e.key === "Escape") {
            setOpen(false);
            setActiveIndex(-1);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="relative" autoComplete="off">
            <div className="flex h-11 items-center rounded-lg border border-line bg-white focus-within:border-ink focus-within:ring-1 focus-within:ring-ink">
                <input
                    ref={inputRef}
                    type="text"
                    value={value}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    onFocus={handleFocus}
                    onBlur={() => setTimeout(() => setOpen(false), 120)}
                    placeholder={placeholder}
                    aria-label={label}
                    aria-invalid={!!error}
                    aria-describedby={error ? "search-error" : undefined}
                    role="combobox"
                    aria-expanded={open}
                    aria-autocomplete="list"
                    className="h-full min-w-0 flex-1 rounded-lg bg-transparent px-3.5 text-[16px] text-ink md:text-body placeholder-sub outline-none"
                    readOnly={loading}
                />
                <button
                    type="submit"
                    disabled={loading || !value.trim()}
                    className="h-full shrink-0 rounded-lg px-4 font-medium text-accent disabled:text-sub"
                >
                    검색
                </button>
            </div>

            {error && (
                <p id="search-error" role="alert" className="mt-2 text-small text-error">
                    {error}
                </p>
            )}

            {open && suggestions.length > 0 && (
                <ul
                    role="listbox"
                    className="absolute inset-x-0 top-11 z-30 mt-1 max-h-80 overflow-y-auto overscroll-contain rounded-lg border border-line bg-white py-1 shadow-lg"
                >
                    {suggestions.map((s, i) => (
                        <li
                            key={`${s.name}-${s.lat}-${s.lng}`}
                            role="option"
                            aria-selected={i === activeIndex}
                            ref={i === activeIndex ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                            // onMouseDown: input blur보다 먼저 실행돼 드롭다운이 닫히기 전에 선택된다.
                            onMouseDown={(e) => {
                                e.preventDefault();
                                select(s);
                            }}
                            onMouseEnter={() => setActiveIndex(i)}
                            className={`cursor-pointer px-4 py-2 ${i === activeIndex ? "bg-fill" : ""}`}
                        >
                            <span className="block truncate">{s.name}</span>
                            {s.address && <span className="block truncate text-small text-sub">{s.address}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </form>
    );
};

export default MinimalSearchBar;
