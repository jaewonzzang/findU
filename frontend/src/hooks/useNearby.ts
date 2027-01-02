import { useMemo, useRef, useState } from "react";
import { type Metric, type NearbyPlace, buildSteps, fetchNearby } from "../utils/nearby";
import { SCHOOLS, type School } from "../utils/schools";

export const useNearby = () => {
    const [school, setSchool] = useState<School | null>(null);
    const [places, setPlaces] = useState<NearbyPlace[] | null>(null);
    const [minutes, setMinutes] = useState(0); // 슬라이더로 고른 시간. 탭마다 칸이 달라서 몇 번째 칸인지는 적지 않는다
    const [metric, setMetric] = useState<Metric>("rent");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const seqRef = useRef(0); // 다른 학교를 고른 뒤에 도착한 옛 응답은 버린다

    const reset = () => {
        seqRef.current++;
        setSchool(null);
        setPlaces(null);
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
        if (picked.id === school?.id && places) return;
        const seq = ++seqRef.current;
        setSchool(picked);
        setPlaces(null);
        setMinutes(0);
        setLoading(true);
        setError(null);
        try {
            const found = await fetchNearby(picked.id);
            if (seq === seqRef.current) setPlaces(found);
        } catch {
            if (seq !== seqRef.current) return;
            setSchool(null);
            setError("동네를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    };

    const tabs = useMemo(
        () => ({ rent: places ? buildSteps(places, "rent") : [], perPyeong: places ? buildSteps(places, "perPyeong") : [] }),
        [places]
    );
    const hasPerPyeong = tabs.perPyeong.length > 0;
    const shownMetric = hasPerPyeong ? metric : "rent";
    const steps = tabs[shownMetric];
    const stepIndex = Math.max(0, steps.filter((s) => s.minutes <= minutes).length - 1);
    const setStepIndex = (index: number) => setMinutes(steps[index].minutes);

    return { school, places, steps, stepIndex, setStepIndex, metric: shownMetric, setMetric, hasPerPyeong, loading, error, pick, reset };
};
