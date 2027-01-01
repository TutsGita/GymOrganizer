package com.gymorganizer.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Notificação fixa durante o treino: nome do treino, tempo decorrido ou contagem do descanso e a próxima
 * série. Não é serviço em primeiro plano (sem permissão extra nem declaração na Play); o app atualiza a
 * notificação a cada mudança do treino. No fim do descanso, um alarme avisa com vibração se o
 * app não estiver na frente (alarme exato com "avisos pontuais", inexato sem). Se a pessoa dispensar a
 * notificação, o app é avisado (consumeDismissed) e a recria quando volta à frente com o treino em andamento.
 */
public final class WorkoutNotice extends BroadcastReceiver {
    static final String CHANNEL = "workout_live";
    static final String CHANNEL_REST = "workout_rest";
    static final String ACTION_REST_END = "com.gymorganizer.app.REST_END";
    /** A pessoa dispensou a notificação fixa (Android 14+ permite arrastar mesmo "ongoing"). */
    static final String ACTION_DISMISSED = "com.gymorganizer.app.WORKOUT_DISMISSED";
    private static final int DISMISS_ID = 405;
    private static final int ID = 403;
    private static final int REST_ID = 404;
    private static final int MAX_TEXT = 120;
    /** O app está na frente? (aí o próprio app avisa o fim do descanso). */
    static volatile boolean appInFront;

    private static String clean(String value) {
        if (value == null) return "";
        String text = value.replaceAll("\\p{Cntrl}", " ").trim();
        return text.length() > MAX_TEXT ? text.substring(0, MAX_TEXT) : text;
    }

    private static void ensureChannels(NotificationManager manager) {
        NotificationChannel live = new NotificationChannel(CHANNEL, "Treino em andamento", NotificationManager.IMPORTANCE_LOW);
        live.setDescription("Tempo do treino, descanso e próxima série.");
        live.setShowBadge(false);
        manager.createNotificationChannel(live);
        NotificationChannel rest = new NotificationChannel(CHANNEL_REST, "Fim do descanso", NotificationManager.IMPORTANCE_HIGH);
        rest.setDescription("Avisa quando o descanso entre séries acaba.");
        rest.enableVibration(true);
        rest.setVibrationPattern(new long[]{0, 250, 120, 250});
        manager.createNotificationChannel(rest);
    }

    private static PendingIntent openWorkout(Context c, int code) {
        Intent open = new Intent(c, MainActivity.class).putExtra(MainActivity.EXTRA_ROUTE, "workout")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, code, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static android.content.SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("workout-notice", Context.MODE_PRIVATE);
    }

    private static PendingIntent dismissed(Context c) {
        Intent i = new Intent(c, WorkoutNotice.class).setAction(ACTION_DISMISSED);
        return PendingIntent.getBroadcast(c, DISMISS_ID, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /**
     * Devolve true (uma vez) se a notificação do treino foi dispensada pela pessoa desde a última leitura.
     * O app, ao voltar à frente com treino em andamento, reenvia a notificação.
     */
    static boolean consumeDismissed(Context c) {
        android.content.SharedPreferences p = prefs(c);
        if (!p.getBoolean("dismissed", false)) return false;
        p.edit().putBoolean("dismissed", false).apply();
        return true;
    }

    private static PendingIntent restAlarm(Context c) {
        Intent i = new Intent(c, WorkoutNotice.class).setAction(ACTION_REST_END);
        return PendingIntent.getBroadcast(c, REST_ID, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /**
     * {"title", "text", "started" (ms), "restUntil" (ms, 0 = sem descanso)}. Devolve false se o JSON for inválido
     * ou as notificações estiverem desligadas.
     */
    static boolean update(Context c, String json) {
        if (json == null || json.length() > 2000) return false;
        JSONObject data;
        try { data = new JSONObject(json); } catch (JSONException invalid) { return false; }
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        if (manager == null) return false;
        if (!Reminders.allowed(c)) { clear(c); return false; }
        if (alarms != null) alarms.cancel(restAlarm(c));
        ensureChannels(manager);
        long now = System.currentTimeMillis();
        long started = data.optLong("started", now);
        long restUntil = data.optLong("restUntil", 0);
        boolean resting = restUntil > now;
        String title = clean(data.optString("title"));
        String text = clean(data.optString("text"));
        Notification.Builder builder = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_gym)
            .setContentTitle(resting ? "Descanso · " + (title.isEmpty() ? "Treino" : title) : (title.isEmpty() ? "Treino em andamento" : title))
            .setContentText(text)
            .setCategory(android.os.Build.VERSION.SDK_INT >= 31 ? Notification.CATEGORY_WORKOUT : Notification.CATEGORY_PROGRESS)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            // Rede de segurança: se o app for fechado e nunca mais aberto, a notificação some sozinha.
            .setTimeoutAfter(6 * 3_600_000L)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setContentIntent(openWorkout(c, ID))
            .setDeleteIntent(dismissed(c));
        if (resting) builder.setWhen(restUntil).setChronometerCountDown(true);
        else builder.setWhen(started);
        manager.notify(ID, builder.build());
        manager.cancel(REST_ID);
        android.content.SharedPreferences.Editor saved = prefs(c).edit().putBoolean("dismissed", false);
        if (resting) saved.putString("title", title).putString("text", text).putLong("started", started);
        saved.apply();
        if (resting && alarms != null && !ExactAlarms.set(c, alarms, restUntil, restAlarm(c))) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, restUntil, restAlarm(c));
        }
        return true;
    }

    static void clear(Context c) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        if (alarms != null) alarms.cancel(restAlarm(c));
        if (manager != null) { manager.cancel(ID); manager.cancel(REST_ID); }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (!ACTION_REST_END.equals(action) && !ACTION_DISMISSED.equals(action)) return;
        Context c = context.getApplicationContext();
        PendingResult pending = goAsync();
        Background.receive(pending, () -> {
            if (ACTION_DISMISSED.equals(action)) prefs(c).edit().putBoolean("dismissed", true).apply();
            else restEnded(c);
        });
    }

    private static void restEnded(Context c) {
        if (!Reminders.allowed(c)) return;
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (manager == null) return;
        android.content.SharedPreferences p = prefs(c);
        // A notificação fixa volta a mostrar o tempo do treino (se a pessoa não a dispensou).
        if (!p.getBoolean("dismissed", false)) {
            try {
                update(c, new JSONObject().put("title", p.getString("title", "")).put("text", p.getString("text", ""))
                    .put("started", p.getLong("started", System.currentTimeMillis())).put("restUntil", 0).toString());
            } catch (JSONException ignored) { }
        }
        if (appInFront) return;
        ensureChannels(manager);
        manager.notify(REST_ID, new Notification.Builder(c, CHANNEL_REST)
            .setSmallIcon(R.drawable.ic_stat_gym)
            .setContentTitle("Descanso concluído")
            .setContentText(p.getString("text", "").isEmpty() ? "Hora da próxima série." : p.getString("text", ""))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setTimeoutAfter(5 * 60_000L)
            .setContentIntent(openWorkout(c, REST_ID))
            .build());
    }
}
