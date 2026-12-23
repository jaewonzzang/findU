import { useRef, useState } from "react";
import { Neighborhood, fetchNeighborhoods, fetchRents } from "../api";
import { SCHOOLS, School } from "../utils/schools";

export const useNeighborhoods = () => {
    const [school, setSchool] = useState<School | null>(null);
    const [neighborhoods, setNeighborhoods] = useState<Neighborhood[] | null>(null);
    const [rents, setRents] = useState<Map<string, number>>(new Map());
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const seqRef = useRef(0); // 다른 학교를 고른 뒤에 도착한 옛 응답은 버린다

    const reset = () => {
        seqRef.current++;
        setSchool(null);
        setNeighborhoods(null);
        setRents(new Map());
        setLoading(false);
        setError(null);
    };

    const pick = async (name: string) => {
        const picked = SCHOOLS.find((s) => s.name === name);
        if (!picked) {
            reset();
            setError("findU에 없는 학교예요. 목록에서 골라 주세요.");
            return;
        }
        if (picked.id === school?.id && neighborhoods) return;
        const seq = ++seqRef.current;
        setSchool(picked);
        setNeighborhoods(null);
        setRents(new Map());
        setLoading(true);
        setError(null);
        // 월세는 늦게 오거나 못 받을 수 있다. 목록을 먼저 보여주고, 오면 붙인다.
        fetchRents(picked.id)
            .then((found) => seq === seqRef.current && setRents(found))
            .catch(() => {});
        try {
            const found = await fetchNeighborhoods(picked.id);
            if (seq === seqRef.current) setNeighborhoods(found);
        } catch {
            if (seq === seqRef.current) setError("동네를 찾지 못했어요. 잠시 후 다시 시도해 주세요.");
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    };

    return { school, neighborhoods, rents, loading, error, pick, reset };
};
