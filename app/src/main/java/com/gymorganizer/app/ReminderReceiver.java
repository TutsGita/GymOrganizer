package com.gymorganizer.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Alarme, boot/atualização/hora/fuso e botões "Tomei"/"Adiar 15 min" dos lembretes de saúde.
 * Não exportado: só o próprio app (PendingIntents imutáveis) e o sistema chegam aqui.
 */
public final class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (action == null) return;
        switch (action) {
            case Reminders.ACTION_FIRE:
                Reminders.onFire(context);
                break;
            case Reminders.ACTION_TAKEN:
                Reminders.take(context, intent.getStringExtra("id"), intent.getStringExtra("date"),
                    intent.getStringExtra("time"), true);
                break;
            case Reminders.ACTION_SNOOZE:
                Reminders.snooze(context, intent.getStringExtra("id"), intent.getStringExtra("date"),
                    intent.getStringExtra("time"));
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
            default:
                break;
        }
    }
}
