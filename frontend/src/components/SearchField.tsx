import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AddressSuggestion, Coords, Station, fetchAutocomplete, fetchStations } from "../api";
import { exactStation, matchStations, mergeSuggestions } from "../utils/stations";
import Icon from "./Icon";

export interface Origin {
    label: string;
    coords?: Coords;
}

interface SearchFieldProps {
    origin: Origin | null; // 지금 결과의 출발지. 저장 주소로 검색해도 입력창이 따라온다.
    onSearch: (label: string, coords?: Coords) => void;
    loading?: boolean;
    error?: string | null;
    placeholder: string;
    label: string;
    floating: boolean; // 휴대폰에서 결과를 보는 동안에는 지도 위에 뜬다
    onClear: () => void; // 결과를 지우고 처음으로
    // 정해진 목록에서만 고를 때 쓴다. 빈 입력에는 목록 전체를 돌려준다.
    matchOptions?: (query: string) => AddressSuggestion[];
}

const SearchField: React.FC<SearchFieldProps> = ({
    origin,
    onSearch,
    loading,
    error,
    placeholder,
    label,
    floating,
    onClear,
    matchOptions,
}) => {
    // 휴대폰에서 검색하는 동안에는 화면 전체를 쓴다. 시트 안에서 입력하면 키보드가 가린다.
    const [active, setActive] = useState(false);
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
        setActive(false);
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
            close();
        }
    };

    // 화면을 먼저 바꾼 다음 입력창에 들어가야 아이폰이 화면을 밀어 올리지 않는다.
    const activate = (text = value) => {
        flushSync(() => {
            setActive(true);
            setValue(text);
        });
        inputRef.current?.focus();
    };
    const close = () => {
        setActive(false);
        setValue(origin?.label ?? "");
        setSuggestions([]);
        inputRef.current?.blur();
    };
    const clearText = () => {
        clearTimeout(debounceRef.current);
        seqRef.current++;
        setValue("");
        const list = matchOptions ? matchOptions("") : [];
        setSuggestions(list);
        setOpen(list.length > 0);
        inputRef.current?.focus();
    };

    const listed = suggestions.length > 0 && (open || active);
    const iconButton = "h-11 w-11 shrink-0 items-center justify-center";

    return (
        <div
            data-no-drag={active || floating || undefined}
            className={[
                "md:relative md:mb-3",
                active
                    ? "max-md:fixed max-md:inset-0 max-md:z-50 max-md:flex max-md:flex-col max-md:bg-white max-md:px-4 max-md:pt-4"
                    : floating
                      ? "max-md:fixed max-md:inset-x-4 max-md:top-4"
                      : "relative mb-3.5",
            ].join(" ")}
        >
            <form
                onSubmit={handleSubmit}
                role="search"
                autoComplete="off"
                className={`relative flex h-[52px] shrink-0 items-center md:h-12 md:rounded-[14px] md:bg-fill md:shadow-none ${
                    floating && !active
                        ? "enter rounded-2xl bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12),0_6px_20px_rgba(0,0,0,0.1)] md:animate-none"
                        : `rounded-[14px] bg-fill ${active ? "max-md:enter" : ""}`
                }`}
            >
                {active || floating ? (
                    <button
                        type="button"
                        onClick={active ? close : onClear}
                        aria-label={active ? "검색 닫기" : "처음으로"}
                        className={`relative z-10 ml-1 flex md:hidden ${iconButton}`}
                    >
                        <Icon name="back" size={22} />
                    </button>
                ) : null}
                <span className={`ml-4 mr-2.5 text-sub md:ml-3.5 ${active || floating ? "hidden md:block" : ""}`}>
                    <Icon name="search" />
                </span>
                <input
                    ref={inputRef}
                    type="text"
                    enterKeyHint="search"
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
                    aria-expanded={listed}
                    aria-autocomplete="list"
                    className={`h-full min-w-0 flex-1 bg-transparent text-title text-ink outline-none placeholder:text-sub md:text-[16px] ${
                        floating && !active ? "font-semibold md:font-medium" : ""
                    }`}
                    readOnly={loading}
                />
                {/* 휴대폰에서는 입력창 대신 이 버튼이 눌리고, 화면을 바꾼 뒤 입력창으로 들어간다. */}
                {!active && (
                    <button type="button" onClick={() => activate()} aria-label={`${label} 검색`} className="absolute inset-0 rounded-[14px] md:hidden" />
                )}
                {(value || floating) && (
                    <button
                        type="button"
                        onClick={() => {
                            if (floating && !active && window.matchMedia("(max-width: 767px)").matches) activate("");
                            clearText();
                        }}
                        aria-label="지우기"
                        className={`fade relative z-10 mr-1 text-sub hover:text-ink md:flex ${active || floating ? "flex" : "hidden"} ${iconButton}`}
                    >
                        <Icon name="close" />
                    </button>
                )}
            </form>

            {error && (
                <p id="search-error" role="alert" className={`enter mt-2.5 text-body text-error ${
                        floating && !active ? "max-md:rounded-2xl max-md:bg-white max-md:px-4 max-md:py-3 max-md:shadow-lg" : ""
                    }`}>
                    {error}
                </p>
            )}

            {listed && (
                <ul
                    role="listbox"
                    className="overflow-y-auto overscroll-contain max-md:-mx-4 max-md:mt-2 max-md:min-h-0 max-md:flex-1 max-md:px-4 md:menu-in md:absolute md:inset-x-0 md:top-12 md:z-30 md:mt-1.5 md:max-h-80 md:origin-top md:rounded-2xl md:bg-white md:p-1.5 md:shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_12px_32px_rgba(0,0,0,0.16)]"
                >
                    {suggestions.map((s, i) => (
                        <li
                            key={`${s.name}-${s.lat}-${s.lng}`}
                            role="option"
                            aria-selected={i === activeIndex}
                            ref={i === activeIndex ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                            // onMouseDown: input blur보다 먼저 실행돼 목록이 닫히기 전에 선택된다.
                            onMouseDown={(e) => {
                                e.preventDefault();
                                select(s);
                            }}
                            onMouseEnter={() => setActiveIndex(i)}
                            className={`cursor-pointer rounded-xl px-3 py-2.5 md:py-2 ${i === activeIndex ? "md:bg-fill" : ""}`}
                        >
                            <span className="block truncate text-title md:text-body">{s.name}</span>
                            {s.address && <span className="block truncate text-body text-sub md:text-small">{s.address}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

export default SearchField;
