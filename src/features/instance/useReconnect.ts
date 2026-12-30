import { useCallback, useEffect, useRef, useState } from "react";
import { instanceAnswers } from "./probe";

/** Seconds to wait before each reconnect attempt; the last one repeats. */
const BACKOFF_SECONDS = [2, 4, 8, 15, 30];

const delayFor = (attempt: number) =>
  (BACKOFF_SECONDS[Math.min(attempt, BACKOFF_SECONDS.length - 1)] ?? 30) * 1000;

/** Probes the instance on a backoff schedule (and when the browser comes back online) until it answers. */
export function useReconnect(onBack: () => void) {
  const [phase, setPhase] = useState<{ kind: "waiting"; until: number } | { kind: "checking" }>(
    () => ({
      kind: "waiting",
      until: Date.now() + delayFor(0),
    }),
  );
  const [now, setNow] = useState(() => Date.now());
  const attempts = useRef(0);
  const inFlight = useRef(false);
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  const check = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPhase({ kind: "checking" });
    const back = await instanceAnswers();
    inFlight.current = false;
    if (back) {
      onBackRef.current();
      return;
    }
    attempts.current += 1;
    setPhase({ kind: "waiting", until: Date.now() + delayFor(attempts.current) });
  }, []);

  useEffect(() => {
    if (phase.kind !== "waiting") return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const due = setTimeout(() => void check(), Math.max(0, phase.until - Date.now()));
    return () => {
      clearInterval(tick);
      clearTimeout(due);
    };
  }, [phase, check]);

  useEffect(() => {
    const online = () => void check();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [check]);

  const secondsLeft =
    phase.kind === "waiting" ? Math.max(1, Math.ceil((phase.until - now) / 1000)) : 0;
  return { checking: phase.kind === "checking", secondsLeft, retryNow: () => void check() };
}
