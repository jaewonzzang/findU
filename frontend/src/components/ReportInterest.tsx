import React, { useRef, useState } from "react";
import { reportOpened, signUpForReport } from "../api";

// 아직 없는 유료 리포트의 수요를 확인한다. 결제는 받지 않고, 준비 중이라고 분명히 알린다.
const ReportInterest: React.FC = () => {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [email, setEmail] = useState("");
    const [agreed, setAgreed] = useState(false);
    const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
    const [error, setError] = useState<string | null>(null);

    const open = () => {
        dialogRef.current?.showModal();
        reportOpened();
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setStatus("sending");
        setError(null);
        try {
            await signUpForReport(email.trim());
            setStatus("done");
        } catch (err) {
            setStatus("idle");
            setError(err instanceof Error ? err.message : "신청하지 못했어요. 잠시 후 다시 시도해 주세요.");
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={open}
                className="flex h-14 w-full shrink-0 items-center justify-between gap-3 border-t border-line px-5 text-left -outline-offset-2 hover:bg-fill md:px-6"
            >
                <span className="truncate font-semibold">통학·기숙사·자취 비용 비교</span>
                <span className="shrink-0 text-small text-sub">준비 중</span>
            </button>

            <dialog
                ref={dialogRef}
                aria-labelledby="report-title"
                // 바깥(배경)을 누르면 닫는다.
                onClick={(e) => e.target === dialogRef.current && dialogRef.current?.close()}
                className="m-auto w-[calc(100%-2.5rem)] max-w-md rounded-lg p-0 text-ink backdrop:bg-ink/40"
            >
                <div className="p-6">
                    <h2 id="report-title" className="text-title font-bold">
                        통학할까, 기숙사 살까, 자취할까
                    </h2>
                    <p className="mt-3">
                        대학별로 통학, 기숙사, 자취에 드는 시간과 한 달 비용을 나란히 비교하는 리포트예요. 4,900원에
                        낼 예정이고, 아직 만드는 중이라 지금은 살 수 없어요.
                    </p>

                    {status === "done" ? (
                        <p role="status" className="mt-5 font-semibold text-accent">
                            신청했어요. 나오면 메일로 알려드릴게요.
                        </p>
                    ) : (
                        <form onSubmit={submit} className="mt-5">
                            <label htmlFor="report-email" className="text-small font-semibold">
                                나오면 알림 받을 이메일
                            </label>
                            <input
                                id="report-email"
                                type="email"
                                required
                                maxLength={254}
                                autoComplete="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="mt-1 h-12 w-full rounded-lg border border-sub px-4"
                            />
                            <label className="mt-3 flex items-start gap-3 text-small">
                                <input
                                    type="checkbox"
                                    required
                                    checked={agreed}
                                    onChange={(e) => setAgreed(e.target.checked)}
                                    className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
                                />
                                <span>
                                    출시 소식을 메일로 받고, 이를 위해 이메일을 저장하는 데 동의해요. 2027년 9월 30일까지만
                                    보관해요. 동의하지 않아도 findU는 그대로 쓸 수 있어요.
                                </span>
                            </label>
                            {error && (
                                <p role="alert" className="mt-3 text-small text-error">
                                    {error}
                                </p>
                            )}
                            <button
                                type="submit"
                                disabled={status === "sending"}
                                className="mt-4 h-12 w-full rounded-lg bg-accent font-semibold text-white disabled:bg-sub"
                            >
                                알림 신청
                            </button>
                        </form>
                    )}

                    <button
                        type="button"
                        onClick={() => dialogRef.current?.close()}
                        className="mt-2 h-11 w-full text-small text-sub hover:text-ink"
                    >
                        닫기
                    </button>
                </div>
            </dialog>
        </>
    );
};

export default ReportInterest;
