package com.gymorganizer.app;

import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Alarme, boot/atualização/hora/fuso, permissão de alarme exato concedida e botões "Tomei"/"Adiar 15 min"
 * dos lembretes de saúde. Não exportado: só o próprio app (PendingIntents imutáveis) e o sistema chegam aqui.
 * O trabalho roda fora da main thread (goAsync + Background).
 */
public final class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (action == null) return;
        Context app = context.getApplicationContext();
        String id = intent.getStringExtra("id"), date = intent.getStringExtra("date"), time = intent.getStringExtra("time");
        PendingResult pending = goAsync();
        Background.receive(pending, () -> handle(app, action, id, date, time));
    }

    private static void handle(Context context, String action, String id, String date, String time) {
        switch (action) {
            case Reminders.ACTION_FIRE:
                Reminders.onFire(context);
                break;
            case Reminders.ACTION_TAKEN:
                Reminders.take(context, id, date, time, true);
                break;
            case Reminders.ACTION_SNOOZE:
                Reminders.snooze(context, id, date, time);
                break;
            case Intent.ACTION_BOOT_COMPLETED:
            case Intent.ACTION_MY_PACKAGE_REPLACED:
                Reminders.onSystemChange(context, true);
                WidgetData.refreshAll(context);
                break;
            case Intent.ACTION_TIME_CHANGED:
            case Intent.ACTION_TIMEZONE_CHANGED:
                Reminders.onSystemChange(context, false);
                WidgetData.refreshAll(context);
                break;
            case AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED:
                // A pessoa ligou os avisos pontuais: troca o alarme aproximado pelo exato.
                Reminders.reschedule(context);
                break;
            default:
                break;
        }
    }
}
