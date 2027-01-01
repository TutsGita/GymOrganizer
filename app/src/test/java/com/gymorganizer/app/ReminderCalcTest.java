package com.gymorganizer.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public final class ReminderCalcTest {
    private static List<LocalTime> times(String... values) {
        List<LocalTime> out = new ArrayList<>();
        for (String v : values) out.add(LocalTime.parse(v));
        return out;
    }

    private static ReminderRule daily(String start, String end, String... t) {
        return new ReminderRule("r1", "Vitamina D", "supplement", "1 cápsula", "", ReminderRule.DAILY,
            times(t), null, 1, 1, LocalDate.parse(start), end == null ? null : LocalDate.parse(end));
    }

    private static ReminderRule weekly(int[] days, String... t) {
        boolean[] w = new boolean[7];
        for (int d : days) w[d] = true;
        return new ReminderRule("r2", "Creatina", "supplement", "", "", ReminderRule.WEEKLY,
            times(t), w, 1, 1, LocalDate.parse("2025-01-01"), null);
    }

    private static ReminderRule monthly(int day, String... t) {
        return new ReminderRule("r3", "B12", "medicine", "", "", ReminderRule.MONTHLY,
            times(t), null, day, 1, LocalDate.parse("2023-01-01"), null);
    }

    private static ReminderRule interval(int every, String start, String... t) {
        return new ReminderRule("r4", "Ferro", "medicine", "", "", ReminderRule.INTERVAL,
            times(t), null, 1, every, LocalDate.parse(start), null);
    }

    private static LocalDateTime at(String value) { return LocalDateTime.parse(value); }

    @Test
    public void dailyLaterToday() {
        assertEquals(at("2025-03-10T20:00"), ReminderCalc.nextAfter(daily("2025-01-01", null, "20:00"), at("2025-03-10T08:00")));
    }

    @Test
    public void dailyTimeAlreadyPassedGoesToTomorrow() {
        assertEquals(at("2025-03-11T07:30"), ReminderCalc.nextAfter(daily("2025-01-01", null, "07:30"), at("2025-03-10T07:31")));
    }

    @Test
    public void exactlyAtOccurrenceIsNotRepeated() {
        assertEquals(at("2025-03-11T07:30"), ReminderCalc.nextAfter(daily("2025-01-01", null, "07:30"), at("2025-03-10T07:30")));
    }

    @Test
    public void severalTimesPerDayInOrder() {
        ReminderRule rule = daily("2025-01-01", null, "22:00", "08:00", "14:00");
        assertEquals(at("2025-03-10T14:00"), ReminderCalc.nextAfter(rule, at("2025-03-10T08:00")));
        assertEquals(at("2025-03-10T22:00"), ReminderCalc.nextAfter(rule, at("2025-03-10T14:00")));
        assertEquals(at("2025-03-11T08:00"), ReminderCalc.nextAfter(rule, at("2025-03-10T22:00")));
    }

    @Test
    public void yearRollover() {
        assertEquals(at("2026-01-01T09:00"), ReminderCalc.nextAfter(daily("2025-01-01", null, "09:00"), at("2025-12-31T23:59")));
    }

    @Test
    public void startDateInTheFuture() {
        assertEquals(at("2025-06-01T09:00"), ReminderCalc.nextAfter(daily("2025-06-01", null, "09:00"), at("2025-03-10T10:00")));
    }

    @Test
    public void endDateIsInclusiveThenStops() {
        ReminderRule rule = daily("2025-01-01", "2025-03-10", "09:00", "21:00");
        assertEquals(at("2025-03-10T21:00"), ReminderCalc.nextAfter(rule, at("2025-03-10T09:00")));
        assertNull(ReminderCalc.nextAfter(rule, at("2025-03-10T21:00")));
        assertNull(ReminderCalc.nextAfter(rule, at("2025-04-01T00:00")));
    }

    @Test
    public void weeklySundayIsZero() {
        // 2025-03-09 é domingo; depois de quinta (13) o próximo domingo é 16.
        ReminderRule rule = weekly(new int[]{0}, "10:00");
        assertEquals(at("2025-03-16T10:00"), ReminderCalc.nextAfter(rule, at("2025-03-13T12:00")));
        assertTrue(rule.occursOn(LocalDate.parse("2025-03-09")));
    }

    @Test
    public void weeklySkipsToNextChosenDay() {
        // Segunda (1) e quarta (3). Quinta 2025-03-13 → segunda 2025-03-17.
        ReminderRule rule = weekly(new int[]{1, 3}, "07:00");
        assertEquals(at("2025-03-17T07:00"), ReminderCalc.nextAfter(rule, at("2025-03-13T06:00")));
        assertEquals(at("2025-03-19T07:00"), ReminderCalc.nextAfter(rule, at("2025-03-17T07:00")));
    }

    @Test
    public void monthlyDay31FallsOnLastDayOfShortMonths() {
        ReminderRule rule = monthly(31, "08:00");
        assertEquals(at("2025-02-28T08:00"), ReminderCalc.nextAfter(rule, at("2025-01-31T08:00")));
        assertEquals(at("2025-03-31T08:00"), ReminderCalc.nextAfter(rule, at("2025-02-28T08:00")));
        assertEquals(at("2025-04-30T08:00"), ReminderCalc.nextAfter(rule, at("2025-03-31T08:00")));
    }

    @Test
    public void monthlyLeapFebruary() {
        assertEquals(at("2024-02-29T08:00"), ReminderCalc.nextAfter(monthly(31, "08:00"), at("2024-02-01T00:00")));
        assertEquals(at("2024-02-29T08:00"), ReminderCalc.nextAfter(monthly(29, "08:00"), at("2024-02-01T00:00")));
        assertEquals(at("2025-02-28T08:00"), ReminderCalc.nextAfter(monthly(29, "08:00"), at("2025-02-01T00:00")));
        assertEquals(at("2025-03-29T08:00"), ReminderCalc.nextAfter(monthly(29, "08:00"), at("2025-02-28T08:00")));
    }

    @Test
    public void monthlyRolloverToNextMonth() {
        assertEquals(at("2025-02-01T09:00"), ReminderCalc.nextAfter(monthly(1, "09:00"), at("2025-01-15T09:00")));
        assertEquals(at("2026-01-01T09:00"), ReminderCalc.nextAfter(monthly(1, "09:00"), at("2025-12-01T09:00")));
    }

    @Test
    public void intervalAnchoredOnStartDate() {
        ReminderRule rule = interval(3, "2025-01-01", "12:00");
        assertEquals(at("2025-01-01T12:00"), ReminderCalc.nextAfter(rule, at("2024-12-20T00:00")));
        assertEquals(at("2025-01-04T12:00"), ReminderCalc.nextAfter(rule, at("2025-01-01T12:00")));
        assertEquals(at("2025-01-07T12:00"), ReminderCalc.nextAfter(rule, at("2025-01-05T00:00")));
        // Atravessa fevereiro bissexto: 2024-02-27 + 3 = 2024-03-01.
        ReminderRule leap = interval(3, "2024-02-27", "12:00");
        assertEquals(at("2024-03-01T12:00"), ReminderCalc.nextAfter(leap, at("2024-02-27T12:00")));
    }

    @Test
    public void intervalLongGap() {
        ReminderRule rule = interval(365, "2025-01-01", "08:00");
        assertEquals(at("2026-01-01T08:00"), ReminderCalc.nextAfter(rule, at("2025-01-01T08:00")));
    }

    @Test
    public void betweenListsOccurrencesInRange() {
        ReminderRule rule = daily("2025-01-01", null, "08:00", "20:00");
        assertEquals(Arrays.asList(at("2025-03-10T20:00"), at("2025-03-11T08:00")),
            ReminderCalc.between(rule, at("2025-03-10T08:00"), at("2025-03-11T08:00")));
        assertTrue(ReminderCalc.between(rule, at("2025-03-10T08:00"), at("2025-03-10T19:59")).isEmpty());
    }

    @Test
    public void triggerApproachesTargetWithoutPassingIt() {
        long now = 1_000_000L;
        long target = now + 10 * 3_600_000L; // 10 h
        long trigger = ReminderCalc.triggerAt(now, target);
        assertTrue(trigger > now && trigger < target);
        // Pior caso do Android para alarme inexato: atraso de 75% da distância (máx. 1 h).
        long worst = trigger + Math.min(3_600_000L, (long) (0.75 * (trigger - now)));
        assertTrue(worst <= target);
        // Perto do horário, o alarme vai direto para o alvo.
        assertEquals(target, ReminderCalc.triggerAt(target - 20_000L, target));
        // Alvo no passado: dispara já.
        assertEquals(now, ReminderCalc.triggerAt(now, now - 5_000L));
    }

    @Test
    public void triggerConvergesInFewSteps() {
        long now = 0L;
        long target = 30L * 24 * 3_600_000L; // 30 dias
        int steps = 0;
        while (ReminderCalc.triggerAt(now, target) != target && steps < 100) {
            long trigger = ReminderCalc.triggerAt(now, target);
            long worst = trigger + Math.min(3_600_000L, (long) (0.75 * (trigger - now)));
            assertTrue(worst <= target);
            now = trigger; // alarme pontual: é o caso com mais etapas
            steps++;
        }
        assertTrue("passos: " + steps, steps <= 16);
    }
}
