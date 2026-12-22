// frontend/src/components/SavedAddresses.tsx
import React from "react";
import { Coords, SavedAddress } from "../api";

interface SavedAddressesProps {
    addresses: SavedAddress[];
    onSelect: (address: string, coords?: Coords) => void;
}

// 삭제는 계정 메뉴에서 한다. 여기서는 눌러서 바로 검색하는 역할만 한다.
const SavedAddresses: React.FC<SavedAddressesProps> = ({ addresses, onSelect }) => {
    if (addresses.length === 0) return null;

    return (
        <div className="mt-3 flex gap-2 overflow-x-auto">
            {addresses.map((a) => (
                <button
                    key={a.id}
                    type="button"
                    onClick={() =>
                        onSelect(
                            a.address,
                            a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : undefined
                        )
                    }
                    className="max-w-[200px] shrink-0 truncate rounded-md bg-fill px-3 py-1.5 text-small hover:bg-line"
                    title={a.address}
                >
                    {a.address}
                </button>
            ))}
        </div>
    );
};

export default SavedAddresses;
