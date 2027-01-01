package com.gymorganizer.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Lembrete de remédio/suplemento. A regra de recorrência ({@link #occursOn}) não depende de Context
 * nem de org.json e é testada com JUnit; {@link #parse} e {@link #toJson} só rodam no aparelho.
 * As mesmas regras estão espelhadas em web/src/domain/reminders.js.
 */
final class ReminderRule {
    static final int DAILY = 0, WEEKLY = 1, MONTHLY = 2, INTERVAL = 3;
    private static final String[] TYPES = {"daily", "weekly", "monthly", "interval"};
    static final int MAX_RULES = 300;
    static final Pattern ID = Pattern.compile("[A-Za-z0-9_.:-]{1,80}");
    static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");
    static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");

    final String id, name, kind, dose, profileName;
    final int type;
    final List<LocalTime> times;
    final boolean[] weekdays = new boolean[7]; // 0 = domingo
    final int dayOfMonth;
    final int everyDays;
    final LocalDate start;
    final LocalDate end; // inclusivo; null = sem fim

    ReminderRule(String id, String name, String kind, String dose, String profileName, int type,
                 List<LocalTime> times, boolean[] weekdays, int dayOfMonth, int everyDays,
                 LocalDate start, LocalDate end) {
        this.id = id;
        this.name = name;
        this.kind = kind;
        this.dose = dose == null ? "" : dose;
        this.profileName = profileName == null ? "" : profileName;
        this.type = type;
        List<LocalTime> sorted = new ArrayList<>(times);
        Collections.sort(sorted);
        this.times = Collections.unmodifiableList(sorted);
        if (weekdays != null) System.arraycopy(weekdays, 0, this.weekdays, 0, 7);
        this.dayOfMonth = dayOfMonth;
        this.everyDays = everyDays;
        this.start = start;
        this.end = end;
    }

    /** Ocorre neste dia (ignorando horários)? */
    boolean occursOn(LocalDate day) {
        if (day.isBefore(start) || (end != null && day.isAfter(end))) return false;
        switch (type) {
            case DAILY: return true;
            case WEEKLY: return weekdays[day.getDayOfWeek().getValue() % 7];
            // Mês curto: o lembrete do dia 31 (ou 29/30) cai no último dia do mês.
            case MONTHLY: return day.getDayOfMonth() == Math.min(dayOfMonth, day.lengthOfMonth());
            // Intervalo ancorado na data de início.
            case INTERVAL: return everyDays > 0 && ChronoUnit.DAYS.between(start, day) % everyDays == 0;
            default: return false;
        }
    }

    static String hhmm(LocalTime t) {
        return String.format(Locale.ROOT, "%02d:%02d", t.getHour(), t.getMinute());
    }

    private static String text(JSONObject o, String key, int max, boolean required) {
        String v = o.isNull(key) ? "" : o.optString(key, "");
        v = v.replaceAll("\\p{Cntrl}", " ").trim();
        if (v.length() > max) v = v.substring(0, max);
        if (required && v.isEmpty()) throw new IllegalArgumentException(key);
        return v;
    }

    private static LocalDate date(String v) {
        if (!DATE.matcher(v).matches()) throw new IllegalArgumentException("date");
        try {
            return LocalDate.parse(v);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("date");
        }
    }

    /** Lança IllegalArgumentException (ou JSONException) em qualquer campo inválido. */
    static ReminderRule parse(JSONObject o) {
        String id = text(o, "id", 80, true);
        if (!ID.matcher(id).matches()) throw new IllegalArgumentException("id");
        String kind = text(o, "kind", 20, true);
        if (!kind.equals("medicine") && !kind.equals("supplement")) throw new IllegalArgumentException("kind");
        JSONObject s = o.optJSONObject("schedule");
        if (s == null) throw new IllegalArgumentException("schedule");
        int type;
        switch (text(s, "type", 20, true)) {
            case "daily": type = DAILY; break;
            case "weekly": type = WEEKLY; break;
            case "monthly": type = MONTHLY; break;
            case "interval": type = INTERVAL; break;
            default: throw new IllegalArgumentException("type");
        }
        JSONArray rawTimes = s.optJSONArray("times");
        if (rawTimes == null || rawTimes.length() == 0 || rawTimes.length() > 24) throw new IllegalArgumentException("times");
        List<LocalTime> times = new ArrayList<>();
        for (int i = 0; i < rawTimes.length(); i++) {
            String hm = rawTimes.optString(i, "");
            if (!TIME.matcher(hm).matches()) throw new IllegalArgumentException("times");
            LocalTime lt = LocalTime.parse(hm);
            if (!times.contains(lt)) times.add(lt);
        }
        boolean[] days = new boolean[7];
        int dom = 1, every = 1;
        if (type == WEEKLY) {
            JSONArray w = s.optJSONArray("weekdays");
            if (w == null || w.length() == 0 || w.length() > 7) throw new IllegalArgumentException("weekdays");
            for (int i = 0; i < w.length(); i++) {
                int d = w.optInt(i, -1);
                if (d < 0 || d > 6) throw new IllegalArgumentException("weekdays");
                days[d] = true;
            }
        } else if (type == MONTHLY) {
            dom = s.optInt("dayOfMonth", 0);
            if (dom < 1 || dom > 31) throw new IllegalArgumentException("dayOfMonth");
        } else if (type == INTERVAL) {
            every = s.optInt("everyDays", 0);
            if (every < 1 || every > 365) throw new IllegalArgumentException("everyDays");
        }
        LocalDate start = date(text(s, "startDate", 10, true));
        String endText = text(s, "endDate", 10, false);
        LocalDate end = endText.isEmpty() ? null : date(endText);
        if (end != null && end.isBefore(start)) throw new IllegalArgumentException("endDate");
        return new ReminderRule(id, text(o, "name", 80, true), kind, text(o, "dose", 80, false),
            text(o, "profileName", 60, false), type, times, days, dom, every, start, end);
    }

    /** Forma normalizada guardada no aparelho (só campos validados). */
    JSONObject toJson() throws JSONException {
        JSONArray t = new JSONArray();
        for (LocalTime time : times) t.put(hhmm(time));
        JSONObject s = new JSONObject().put("type", TYPES[type]).put("times", t).put("startDate", start.toString());
        if (end != null) s.put("endDate", end.toString());
        if (type == WEEKLY) {
            JSONArray w = new JSONArray();
            for (int i = 0; i < 7; i++) if (weekdays[i]) w.put(i);
            s.put("weekdays", w);
        } else if (type == MONTHLY) {
            s.put("dayOfMonth", dayOfMonth);
        } else if (type == INTERVAL) {
            s.put("everyDays", everyDays);
        }
        return new JSONObject().put("id", id).put("name", name).put("kind", kind).put("dose", dose)
            .put("profileName", profileName).put("schedule", s);
    }
}
