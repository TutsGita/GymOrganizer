// Utilidades de exibição da aba Saúde (sem regra de negócio).
import { useEffect, useState } from "preact/hooks";
import { localDateOf } from "../../domain/calendar.js";

// Relógio que avança a cada minuto, para os estados pendente/atrasado mudarem sem recarregar.
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, intervalMs);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [intervalMs]);
  return now;
}

export const QUALITY_WORDS = ["", "Péssima", "Ruim", "Regular", "Boa", "Ótima"];

// "em 25 min", "agora", "há 1 h 10".
export function relativeMinutes(minutes) {
  const abs = Math.abs(Math.round(minutes));
  if (abs < 1) return "agora";
  const text = abs < 60 ? `${abs} min` : `${Math.floor(abs / 60)} h${abs % 60 ? ` ${String(abs % 60).padStart(2, "0")}` : ""}`;
  return minutes > 0 ? `em ${text}` : `há ${text}`;
}

// Registro de sono da noite que terminou hoje, se houver.
export const lastNightOf = (entries, now = Date.now()) => (entries || []).find((e) => e.date === localDateOf(now)) || null;

export const isOpenDose = (due) => due.status === "pendente" || due.status === "atrasado";
