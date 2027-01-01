package com.gymorganizer.app;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

/** Cálculo de ocorrências e do horário do alarme (puro, sem Context; testado com JUnit). */
final class ReminderCalc {
    /** Abaixo disso o alarme é marcado no horário exato do lembrete. */
    static final long FINAL_STEP_MS = 30_000L;

    private ReminderCalc() { }

    /** Primeira ocorrência estritamente depois de {@code after}, ou null se a série acabou. */
    static LocalDateTime nextAfter(ReminderRule rule, LocalDateTime after) {
        LocalDate day = after.toLocalDate();
        if (day.isBefore(rule.start)) day = rule.start;
        // Diário/semanal acham em até 7 dias, mensal em até 31, intervalo em até everyDays.
        int limit = Math.max(400, rule.everyDays + 2);
        for (int i = 0; i < limit; i++, day = day.plusDays(1)) {
            if (rule.end != null && day.isAfter(rule.end)) return null;
            if (!rule.occursOn(day)) continue;
            for (LocalTime time : rule.times) {
                LocalDateTime candidate = day.atTime(time);
                if (candidate.isAfter(after)) return candidate;
            }
        }
        return null;
    }

    /** Ocorrências em (from, to], em ordem. */
    static List<LocalDateTime> between(ReminderRule rule, LocalDateTime from, LocalDateTime to) {
        List<LocalDateTime> out = new ArrayList<>();
        LocalDateTime cursor = from;
        for (int guard = 0; guard < 500; guard++) {
            LocalDateTime next = nextAfter(rule, cursor);
            if (next == null || next.isAfter(to)) break;
            out.add(next);
            cursor = next;
        }
        return out;
    }

    /**
     * Quando disparar o próximo alarme para chegar em {@code targetMs} sem alarme exato.
     * O Android pode atrasar um alarme inexato (setAndAllowWhileIdle) em até 75% da distância
     * até ele (no máximo 1 h). Disparando a 4/7 da distância, mesmo o pior atraso não passa do
     * alvo; a cada disparo o app reagenda e a distância encolhe. Na reta final (≤ 30 s) o alarme
     * vai para o horário do lembrete e o atraso máximo fica em ~22 s.
     */
    static long triggerAt(long nowMs, long targetMs) {
        long remaining = targetMs - nowMs;
        if (remaining <= FINAL_STEP_MS) return Math.max(targetMs, nowMs);
        return nowMs + remaining * 4 / 7;
    }
}
