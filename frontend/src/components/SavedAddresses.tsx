// frontend/src/components/SavedAddresses.tsx
import React, { useState } from "react";
import { Coords, SavedAddress } from "../api";

interface SavedAddressesProps {
    addresses: SavedAddress[];
    onSelect: (address: string, coords?: Coords) => void;
    onRemove: (id: number) => void;
    onRemoveAll: () => void;
}

const TEXT_BUTTON = "h-9 shrink-0 text-small";

const SavedAddresses: React.FC<SavedAddressesProps> = ({ addresses, onSelect, onRemove, onRemoveAll }) => {
    const [confirming, setConfirming] = useState(false);

    if (addresses.length === 0) return null;

    // 되돌릴 수 없으니 한 번 묻는다. 창을 띄우지 않고 같은 줄에서 바꿔 보여준다.
    if (confirming && addresses.length > 1) {
        return (
            <div role="group" aria-label="저장한 주소 모두 삭제" className="mt-3 flex items-center gap-4">
                <p className="min-w-0 flex-1 truncate text-small">저장한 주소 {addresses.length}개를 지울까요?</p>
                <button type="button" autoFocus onClick={() => setConfirming(false)} className={`${TEXT_BUTTON} text-sub hover:text-ink`}>
                    취소
                </button>
                <button
                    type="button"
                    onClick={() => {
                        setConfirming(false);
                        onRemoveAll();
                    }}
                    className={`${TEXT_BUTTON} font-medium text-error`}
                >
                    삭제
                </button>
            </div>
        );
    }

    return (
        <div className="mt-3 flex items-center gap-3">
            <ul aria-label="저장한 주소" className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
                {addresses.map((a) => (
                    <li key={a.id} className="flex h-9 shrink-0 items-center rounded-md bg-fill">
                        <button
                            type="button"
                            onClick={() =>
                                onSelect(
                                    a.address,
                                    a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : undefined
                                )
                            }
                            className="h-full max-w-[180px] truncate rounded-l-md pl-3 pr-1 text-small -outline-offset-2 hover:underline"
                            title={a.address}
                        >
                            {a.address}
                        </button>
                        <button
                            type="button"
                            onClick={() => onRemove(a.id)}
                            aria-label={`${a.address} 삭제`}
                            className="flex h-full w-8 items-center justify-center rounded-r-md text-sub -outline-offset-2 hover:text-ink"
                        >
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                                <path d="M1 1l8 8M9 1L1 9" />
                            </svg>
                        </button>
                    </li>
                ))}
            </ul>
            {addresses.length > 1 && (
                <button type="button" onClick={() => setConfirming(true)} className={`${TEXT_BUTTON} text-sub hover:text-ink`}>
                    모두 삭제
                </button>
            )}
        </div>
    );
};

export default SavedAddresses;
