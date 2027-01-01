package com.gymorganizer.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Locale;

/**
 * Dados dos widgets "Próximo treino" e "Hoje", enviados pelo app via window.GymWidgets.update(json)
 * e guardados normalizados em SharedPreferences privado (fora do backup).
 */
final class WidgetData {
    private static final int MAX_JSON = 16_000;
    private static final int WATER_MAX_ML = 50_000;
    private static final Locale BR = Locale.forLanguageTag("pt-BR");
    private static final Object LOCK = new Object();

    private WidgetData() { }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("widgets", Context.MODE_PRIVATE);
    }

    /** Valida, guarda e redesenha os widgets. Devolve false se o JSON for inválido. */
    static boolean save(Context c, String json) {
        JSONObject clean = sanitize(json);
        if (clean == null) return false;
        synchronized (LOCK) {
            prefs(c).edit().putString("data", clean.toString()).apply(); // a memória já vale; o disco pode esperar
        }
        refreshAll(c);
        return true;
    }

    private static JSONObject load(Context c) {
        synchronized (LOCK) {
            String raw = prefs(c).getString("data", null);
            if (raw == null) return null;
            try { return new JSONObject(raw); } catch (JSONException e) { return null; }
        }
    }

    private static String text(JSONObject o, String key, int max) {
        if (o == null || o.isNull(key)) return "";
        String v = o.optString(key, "").replaceAll("\\p{Cntrl}", " ").trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    private static int clamp(double value, int min, int max) {
        if (Double.isNaN(value)) return min;
        return (int) Math.max(min, Math.min(max, Math.round(value)));
    }

    private static long timestamp(Object value) {
        long now = System.currentTimeMillis();
        if (value instanceof Number) {
            long ms = ((Number) value).longValue();
            return ms > 0 ? ms : now;
        }
        if (value instanceof String) {
            String s = (String) value;
            try { return Instant.parse(s).toEpochMilli(); } catch (RuntimeException ignored) { }
            try { return Long.parseLong(s); } catch (NumberFormatException ignored) { }
        }
        return now;
    }

    static JSONObject sanitize(String json) {
        if (json == null || json.length() > MAX_JSON) return null;
        try {
            JSONObject in = new JSONObject(json);
            JSONObject out = new JSONObject();
            JSONObject workout = in.optJSONObject("workout");
            String title = text(workout, "title", 80);
            if (!title.isEmpty()) {
                out.put("workout", new JSONObject().put("title", title).put("detail", text(workout, "detail", 140)));
            }
            JSONObject reminders = in.optJSONObject("reminders");
            if (reminders != null) {
                JSONObject r = new JSONObject().put("pending", clamp(reminders.optDouble("pending", 0), 0, 999));
                JSONObject next = reminders.optJSONObject("next");
                String name = text(next, "name", 60), time = text(next, "time", 5);
                if (!name.isEmpty() && ReminderRule.TIME.matcher(time).matches()) {
                    r.put("next", new JSONObject().put("name", name).put("time", time));
                }
                out.put("reminders", r);
            }
            JSONObject water = in.optJSONObject("water");
            if (water != null) {
                out.put("water", new JSONObject()
                    .put("ml", clamp(water.optDouble("ml", 0), 0, WATER_MAX_ML))
                    .put("goal", clamp(water.optDouble("goal", 0), 0, WATER_MAX_ML)));
            }
            out.put("updatedAt", timestamp(in.opt("updatedAt")));
            return out;
        } catch (JSONException invalid) {
            return null;
        }
    }

    /** "Tomei" pela notificação: desconta do contador de hoje até o app sincronizar de novo. */
    static void onReminderTaken(Context c, String date) {
        synchronized (LOCK) {
            JSONObject data = load(c);
            if (data == null || !isToday(data) || !LocalDate.now().toString().equals(date)) return;
            JSONObject reminders = data.optJSONObject("reminders");
            if (reminders == null || reminders.optInt("pending") <= 0) return;
            try {
                reminders.put("pending", reminders.optInt("pending") - 1);
            } catch (JSONException e) { return; }
            prefs(c).edit().putString("data", data.toString()).apply();
        }
        refreshAll(c);
    }

    private static boolean isToday(JSONObject data) {
        long at = data.optLong("updatedAt", 0);
        return at > 0 && Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).toLocalDate().equals(LocalDate.now());
    }

    static void refreshAll(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        if (manager == null) return;
        int[] workout = manager.getAppWidgetIds(new ComponentName(c, WorkoutWidget.class));
        if (workout != null && workout.length > 0) manager.updateAppWidget(workout, workoutViews(c));
        int[] today = manager.getAppWidgetIds(new ComponentName(c, TodayWidget.class));
        if (today != null && today.length > 0) manager.updateAppWidget(today, todayViews(c));
    }

    private static PendingIntent open(Context c, String route, int requestCode) {
        Intent intent = new Intent(c, MainActivity.class).putExtra(MainActivity.EXTRA_ROUTE, route)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, requestCode, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static RemoteViews workoutViews(Context c) {
        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.widget_workout);
        JSONObject data = load(c);
        JSONObject workout = data == null ? null : data.optJSONObject("workout");
        String title, detail;
        if (data == null) {
            title = c.getString(R.string.widget_empty_title);
            detail = c.getString(R.string.widget_empty);
        } else if (workout == null) {
            title = c.getString(R.string.widget_workout_none);
            detail = c.getString(R.string.widget_workout_none_detail);
        } else {
            title = workout.optString("title");
            detail = workout.optString("detail");
        }
        views.setTextViewText(R.id.workout_title, title);
        views.setTextViewText(R.id.workout_detail, detail);
        views.setViewVisibility(R.id.workout_detail, detail.isEmpty() ? View.GONE : View.VISIBLE);
        // Leitor de tela: a raiz clicável diz o conteúdo e o que o toque faz.
        views.setContentDescription(android.R.id.background, c.getString(R.string.widget_workout_a11y,
            detail.isEmpty() ? title : title + ". " + detail));
        views.setOnClickPendingIntent(android.R.id.background, open(c, "workout", 701));
        return views;
    }

    private static int goal(JSONObject water) { return water.optInt("goal"); }

    static RemoteViews todayViews(Context c) {
        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.widget_today);
        JSONObject data = load(c);
        boolean fresh = data != null && isToday(data);
        JSONObject reminders = fresh ? data.optJSONObject("reminders") : null;
        JSONObject water = fresh ? data.optJSONObject("water") : null;
        JSONObject next = reminders == null ? null : reminders.optJSONObject("next");

        String headline;
        if (data == null) headline = c.getString(R.string.widget_empty);
        else if (!fresh) headline = c.getString(R.string.widget_stale);
        else if (reminders == null) headline = c.getString(R.string.widget_reminders_none);
        else {
            int pending = reminders.optInt("pending");
            headline = pending == 0 ? c.getString(R.string.widget_reminders_done)
                : pending == 1 ? c.getString(R.string.widget_reminders_one)
                : c.getString(R.string.widget_reminders_many, pending);
        }
        views.setTextViewText(R.id.today_reminders, headline);

        if (next != null) {
            views.setTextViewText(R.id.today_next,
                c.getString(R.string.widget_reminders_next, next.optString("name"), next.optString("time")));
            views.setViewVisibility(R.id.today_next, View.VISIBLE);
        } else {
            views.setViewVisibility(R.id.today_next, View.GONE);
        }

        if (water != null) {
            int ml = water.optInt("ml"), goal = water.optInt("goal");
            String value = goal > 0
                ? String.format(BR, "%,d / %,d ml", ml, goal)
                : String.format(BR, "%,d ml", ml);
            views.setTextViewText(R.id.today_water, value);
            int percent = goal > 0 ? (int) Math.min(100L, ml * 100L / goal) : 0;
            views.setProgressBar(R.id.today_water_bar, 100, percent, false);
            views.setContentDescription(R.id.today_water_bar, c.getString(R.string.widget_water_a11y,
                String.format(BR, "%,d", ml), String.format(BR, "%,d", goal), percent));
            views.setViewVisibility(R.id.today_water_row, View.VISIBLE);
            views.setViewVisibility(R.id.today_water_bar, goal > 0 ? View.VISIBLE : View.GONE);
        } else {
            views.setViewVisibility(R.id.today_water_row, View.GONE);
            views.setViewVisibility(R.id.today_water_bar, View.GONE);
        }
        StringBuilder spoken = new StringBuilder(headline);
        if (next != null) spoken.append(". ").append(c.getString(R.string.widget_reminders_next, next.optString("name"), next.optString("time")));
        if (water != null) spoken.append(". ").append(c.getString(R.string.widget_water)).append(": ")
            .append(goal(water) > 0 ? String.format(BR, "%,d de %,d ml", water.optInt("ml"), goal(water)) : String.format(BR, "%,d ml", water.optInt("ml")));
        views.setContentDescription(android.R.id.background, c.getString(R.string.widget_today_a11y, spoken.toString()));
        views.setOnClickPendingIntent(android.R.id.background, open(c, "health", 702));
        return views;
    }
}
