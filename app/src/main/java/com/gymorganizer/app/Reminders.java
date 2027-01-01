package com.gymorganizer.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Lembretes de remédios e suplementos. Estado em SharedPreferences privado (fora do backup) e um
 * único alarme para a próxima ocorrência entre todos os lembretes: exato se a pessoa ligou "avisos
 * pontuais" (ExactAlarms), senão inexato em etapas; ao disparar, notifica o que venceu e reagenda.
 */
final class Reminders {
    static final int PERMISSION = 42;
    static final String CHANNEL = "health_reminders";
    static final String ACTION_FIRE = "com.gymorganizer.app.REMINDER_FIRE";
    static final String ACTION_TAKEN = "com.gymorganizer.app.REMINDER_TAKEN";
    static final String ACTION_SNOOZE = "com.gymorganizer.app.REMINDER_SNOOZE";
    static final int MAX_JSON = 400_000;
    private static final int ALARM_ID = 402;
    private static final long SNOOZE_MS = 15 * 60_000L;
    /** Depois de reiniciar o aparelho, avisa o que venceu nas últimas 3 h (nada mais antigo). */
    private static final long MAX_LOOKBACK_MS = 3 * 3_600_000L;
    private static final int MAX_LIST = 600;
    private static final Object LOCK = new Object();

    private Reminders() { }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("health-reminders", Context.MODE_PRIVATE);
    }

    private static LocalDateTime local(long ms) {
        return LocalDateTime.ofInstant(Instant.ofEpochMilli(ms), ZoneId.systemDefault());
    }

    private static long millis(LocalDateTime t) {
        return t.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }

    static String key(String id, String date, String time) { return id + "|" + date + "|" + time; }

    /** Um id de notificação por lembrete + ocorrência (longe do 401 do lembrete de água). */
    static int notificationId(String key) { return 10_000 + (key.hashCode() & 0x3fffffff) % 1_000_000; }

    private static JSONArray array(SharedPreferences p, String name) {
        try { return new JSONArray(p.getString(name, "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    private static JSONArray trim(JSONArray list) {
        if (list.length() <= MAX_LIST) return list;
        JSONArray out = new JSONArray();
        for (int i = list.length() - MAX_LIST; i < list.length(); i++) out.put(list.opt(i));
        return out;
    }

    private static boolean has(JSONArray list, String value) {
        for (int i = 0; i < list.length(); i++) if (value.equals(list.optString(i))) return true;
        return false;
    }

    private static List<ReminderRule> rules(SharedPreferences p) {
        List<ReminderRule> out = new ArrayList<>();
        JSONArray raw = array(p, "rules");
        for (int i = 0; i < raw.length(); i++) {
            try { out.add(ReminderRule.parse(raw.getJSONObject(i))); } catch (Exception ignored) { }
        }
        return out;
    }

    /**
     * Substitui a lista de lembretes ativos (de todos os perfis) e reagenda.
     * Itens inválidos são ignorados. Devolve quantos foram aceitos, ou -1 se o JSON não for um array.
     */
    static int sync(Context c, String json) {
        if (json == null || json.length() > MAX_JSON) return -1;
        JSONArray input;
        try {
            input = new JSONArray(json);
        } catch (JSONException invalid) {
            return -1;
        }
        JSONArray stored = new JSONArray();
        Set<String> ids = new HashSet<>();
        for (int i = 0; i < input.length() && stored.length() < ReminderRule.MAX_RULES; i++) {
            try {
                ReminderRule rule = ReminderRule.parse(input.getJSONObject(i));
                if (ids.add(rule.id)) stored.put(rule.toJson());
            } catch (Exception skipped) {
                // Item inválido: os demais continuam valendo.
            }
        }
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            deliverDue(c, p);
            p.edit().putString("rules", stored.toString()).commit();
            if (stored.length() > 0) ensureChannel(c);
            schedule(c, p);
        }
        return stored.length();
    }

    static void onFire(Context c) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            deliverDue(c, p);
            schedule(c, p);
        }
    }

    /**
     * Boot/atualização do app (deliver = true): avisa o que venceu nas últimas horas e reagenda.
     * Mudança de hora ou fuso (deliver = false): só reagenda, sem avisar em massa.
     */
    static void onSystemChange(Context c, boolean deliver) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            if (deliver) deliverDue(c, p);
            else p.edit().putLong("last", System.currentTimeMillis()).commit();
            schedule(c, p);
        }
    }

    static void reschedule(Context c) {
        synchronized (LOCK) { schedule(c, prefs(c)); }
    }

    /** Notifica o que venceu desde a última checagem e ainda não foi tomado nem avisado. */
    private static void deliverDue(Context c, SharedPreferences p) {
        long now = System.currentTimeMillis();
        long last = p.getLong("last", 0);
        if (last <= 0 || last > now) last = now; // primeira vez ou relógio voltou: nada retroativo
        last = Math.max(last, now - MAX_LOOKBACK_MS);
        LocalDateTime from = local(last), to = local(now);
        JSONArray done = array(p, "done");
        JSONArray fired = array(p, "fired");
        JSONArray snoozes = array(p, "snoozes");
        boolean changed = false;
        boolean allowed = allowed(c);
        List<ReminderRule> list = rules(p);
        if (allowed) {
            for (ReminderRule rule : list) {
                for (LocalDateTime when : ReminderCalc.between(rule, from, to)) {
                    String date = when.toLocalDate().toString(), time = ReminderRule.hhmm(when.toLocalTime());
                    String k = key(rule.id, date, time);
                    if (has(done, k) || has(fired, k)) continue;
                    notify(c, rule, date, time, millis(when));
                    fired.put(k);
                    changed = true;
                }
            }
        }
        JSONArray remaining = new JSONArray();
        for (int i = 0; i < snoozes.length(); i++) {
            JSONObject s = snoozes.optJSONObject(i);
            if (s == null) continue;
            if (s.optLong("at") > now) { remaining.put(s); continue; }
            changed = true;
            String id = s.optString("id"), date = s.optString("date"), time = s.optString("time");
            ReminderRule rule = find(list, id);
            if (rule != null && allowed && !has(done, key(id, date, time))) notify(c, rule, date, time, now);
        }
        SharedPreferences.Editor e = p.edit().putLong("last", now);
        if (changed) {
            String cutoff = LocalDate.now().minusDays(7).toString();
            e.putString("fired", prune(fired, cutoff).toString()).putString("snoozes", remaining.toString());
        }
        e.commit();
    }

    private static JSONArray prune(JSONArray keys, String cutoff) {
        JSONArray out = new JSONArray();
        for (int i = 0; i < keys.length(); i++) {
            String[] parts = keys.optString(i).split("\\|");
            if (parts.length == 3 && parts[1].compareTo(cutoff) >= 0) out.put(keys.optString(i));
        }
        return trim(out);
    }

    private static ReminderRule find(List<ReminderRule> list, String id) {
        for (ReminderRule r : list) if (r.id.equals(id)) return r;
        return null;
    }

    static boolean allowed(Context c) { return WaterReminder.allowed(c); }

    private static PendingIntent alarmIntent(Context c) {
        Intent i = new Intent(c, ReminderReceiver.class).setAction(ACTION_FIRE);
        return PendingIntent.getBroadcast(c, ALARM_ID, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Um único alarme: a próxima ocorrência (ou soneca) entre todos os lembretes. */
    private static void schedule(Context c, SharedPreferences p) {
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        PendingIntent pending = alarmIntent(c);
        alarms.cancel(pending);
        if (!allowed(c)) return;
        long nowMs = System.currentTimeMillis();
        LocalDateTime now = local(nowMs);
        long best = Long.MAX_VALUE;
        for (ReminderRule rule : rules(p)) {
            LocalDateTime next = ReminderCalc.nextAfter(rule, now);
            if (next != null) best = Math.min(best, millis(next));
        }
        JSONArray snoozes = array(p, "snoozes");
        for (int i = 0; i < snoozes.length(); i++) {
            JSONObject s = snoozes.optJSONObject(i);
            if (s != null) best = Math.min(best, Math.max(s.optLong("at"), nowMs + 1000));
        }
        if (best == Long.MAX_VALUE) return;
        // Avisos pontuais (permissão concedida): um alarme exato, sem a escada de aproximação.
        if (ExactAlarms.set(c, alarms, best, pending)) return;
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ReminderCalc.triggerAt(nowMs, best), pending);
    }

    private static void ensureChannel(Context c) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Lembretes de saúde", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Avisos de remédios e suplementos.");
        manager.createNotificationChannel(channel);
    }

    private static void notify(Context c, ReminderRule rule, String date, String time, long when) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (manager == null) return;
        ensureChannel(c);
        String k = key(rule.id, date, time);
        int nid = notificationId(k);
        Intent open = new Intent(c, MainActivity.class).putExtra(MainActivity.EXTRA_ROUTE, "health")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, nid, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        StringBuilder text = new StringBuilder();
        if (!rule.dose.isEmpty()) text.append(rule.dose);
        if (!rule.profileName.isEmpty()) text.append(text.length() > 0 ? " · " : "").append(rule.profileName);
        if (text.length() == 0) text.append("Horário das ").append(time);
        // Na tela de bloqueio com "ocultar conteúdo sensível", aparece só esta versão genérica.
        Notification publicVersion = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_pill)
            .setContentTitle("Lembrete de saúde")
            .setContentText("Toque para ver no Gym Organizer.")
            .build();
        Notification notification = new Notification.Builder(c, CHANNEL)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .setSmallIcon(R.drawable.ic_stat_pill)
            .setContentTitle("Lembrete: " + rule.name)
            .setContentText(text.toString())
            .setSubText("medicine".equals(rule.kind) ? "Remédio" : "Suplemento")
            .setWhen(when)
            .setShowWhen(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(tap)
            .addAction(new Notification.Action.Builder(null, "Tomei", action(c, ACTION_TAKEN, rule.id, date, time, nid)).build())
            .addAction(new Notification.Action.Builder(null, "Adiar 15 min", action(c, ACTION_SNOOZE, rule.id, date, time, nid)).build())
            .build();
        manager.notify(nid, notification);
    }

    private static PendingIntent action(Context c, String action, String id, String date, String time, int nid) {
        boolean taken = ACTION_TAKEN.equals(action);
        Intent i = new Intent(c, ReminderReceiver.class).setAction(action)
            .setData(Uri.parse("gym-reminder://" + (taken ? "take" : "snooze") + "/"
                + Uri.encode(id) + "/" + date + "/" + time.replace(":", "")))
            .putExtra("id", id).putExtra("date", date).putExtra("time", time);
        return PendingIntent.getBroadcast(c, nid * 2 + (taken ? 0 : 1), i,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static boolean validRef(String id, String date, String time) {
        return id != null && ReminderRule.ID.matcher(id).matches()
            && date != null && ReminderRule.DATE.matcher(date).matches()
            && time != null && ReminderRule.TIME.matcher(time).matches();
    }

    /** "Tomei": da notificação (gera evento para o app) ou do próprio app (sem evento). */
    static boolean take(Context c, String id, String date, String time, boolean fromNotification) {
        if (!validRef(id, date, time)) return false;
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            String k = key(id, date, time);
            JSONArray done = array(p, "done");
            boolean already = has(done, k);
            if (!already) done.put(k);
            SharedPreferences.Editor e = p.edit()
                .putString("done", prune(done, LocalDate.now().minusDays(7).toString()).toString())
                .putString("snoozes", withoutSnooze(array(p, "snoozes"), k).toString());
            if (fromNotification && !already) e.putString("events", addEvent(array(p, "events"), id, date, time, "taken").toString());
            e.commit();
            NotificationManager manager = c.getSystemService(NotificationManager.class);
            if (manager != null) manager.cancel(notificationId(k));
            schedule(c, p);
            if (fromNotification && !already) WidgetData.onReminderTaken(c, date);
        }
        return true;
    }

    /**
     * "Desfazer" no app: a dose volta a pendente. Sai de "done"; continua em "fired", então uma
     * dose que já foi avisada não é notificada de novo (só aparece como atrasada no app).
     */
    static boolean untake(Context c, String id, String date, String time) {
        if (!validRef(id, date, time)) return false;
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            String k = key(id, date, time);
            JSONArray done = array(p, "done");
            JSONArray kept = new JSONArray();
            for (int i = 0; i < done.length(); i++) if (!k.equals(done.optString(i))) kept.put(done.optString(i));
            if (kept.length() == done.length()) return true;
            p.edit().putString("done", kept.toString()).commit();
            schedule(c, p);
        }
        return true;
    }

    static void snooze(Context c, String id, String date, String time) {
        if (!validRef(id, date, time)) return;
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            String k = key(id, date, time);
            NotificationManager manager = c.getSystemService(NotificationManager.class);
            if (manager != null) manager.cancel(notificationId(k));
            if (has(array(p, "done"), k)) return;
            JSONArray snoozes = withoutSnooze(array(p, "snoozes"), k);
            try {
                snoozes.put(new JSONObject().put("id", id).put("date", date).put("time", time)
                    .put("at", System.currentTimeMillis() + SNOOZE_MS));
            } catch (JSONException ignored) { return; }
            p.edit().putString("snoozes", trim(snoozes).toString())
                .putString("events", addEvent(array(p, "events"), id, date, time, "snoozed").toString()).commit();
            schedule(c, p);
        }
    }

    private static JSONArray withoutSnooze(JSONArray list, String k) {
        JSONArray out = new JSONArray();
        for (int i = 0; i < list.length(); i++) {
            JSONObject s = list.optJSONObject(i);
            if (s != null && !key(s.optString("id"), s.optString("date"), s.optString("time")).equals(k)) out.put(s);
        }
        return out;
    }

    private static JSONArray addEvent(JSONArray events, String id, String date, String time, String status) {
        try {
            events.put(new JSONObject().put("reminderId", id).put("date", date).put("time", time)
                .put("status", status).put("at", System.currentTimeMillis()));
        } catch (JSONException ignored) { }
        return trim(events);
    }

    /** Devolve e limpa a fila de eventos (JSON array). */
    static String pullEvents(Context c) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            String events = array(p, "events").toString();
            // apply(): a memória já fica vazia na hora; se o processo morrer antes da gravação, o pior caso é
            // o app reler o mesmo evento, e pullNativeEvents ignora registro repetido.
            if (!"[]".equals(events)) p.edit().putString("events", "[]").apply();
            return events;
        }
    }
}
