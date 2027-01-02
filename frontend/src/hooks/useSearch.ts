import { useRef, useState } from "react";
import { CommuteResult } from "../types/university";
import { Coords, LoginRequiredError, fetchCommute } from "../api";

interface HomeLocation {
    lat: number;
    lng: number;
}

export const useSearch = () => {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [needsLogin, setNeedsLogin] = useState(false);
    const [results, setResults] = useState<CommuteResult[] | null>(null);
    const [homeLocation, setHomeLocation] = useState<HomeLocation | null>(null);

    // 처음으로 돌아가거나 다른 곳을 검색한 뒤에 도착한 옛 응답은 버린다.
    const seqRef = useRef(0);

    const reset = () => {
        seqRef.current++;
        setResults(null);
        setHomeLocation(null);
        setError(null);
        setNeedsLogin(false);
        setLoading(false);
    };

    const search = async (address: string, coords?: Coords) => {
        const seq = ++seqRef.current;
        setLoading(true);
        setError(null);
        setNeedsLogin(false);

        try {
            const data = await fetchCommute(address, "transit", null, coords);
            if (seq !== seqRef.current) return;
            setResults(data.results);
            setHomeLocation(data.home_location ?? null);
        } catch (err) {
            if (seq !== seqRef.current) return;
            setNeedsLogin(err instanceof LoginRequiredError);
            setError(
                err instanceof Error
                    ? err.message
                    : "통학 시간을 계산하지 못했습니다. 잠시 후 다시 시도해 주세요."
            );
            setResults(null);
            setHomeLocation(null);
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    };

    return { search, reset, results, homeLocation, loading, error, needsLogin };
};
