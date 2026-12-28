import React from "react";
import Icon from "./Icon";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
    icon: React.ComponentProps<typeof Icon>["name"];
    label: string;
    filled?: boolean;
};

// 보이는 원은 40px, 누를 수 있는 곳은 44px이다.
const RoundButton: React.FC<Props> = ({ icon, label, filled, ...rest }) => (
    <button type="button" aria-label={label} className="group flex h-11 w-11 shrink-0 items-center justify-center" {...rest}>
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fill transition duration-200 group-hover:bg-line group-active:scale-90">
            <Icon name={icon} filled={filled} />
        </span>
    </button>
);

export default RoundButton;
