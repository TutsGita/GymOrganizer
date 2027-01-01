package com.gymorganizer.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.os.Build;

/**
 * "Avisos pontuais" (opcional): com a permissão SCHEDULE_EXACT_ALARM concedida pela pessoa (Android 12+),
 * lembretes e fim de descanso usam setExactAndAllowWhileIdle no horário exato. Sem ela, os chamadores
 * continuam com o esquema inexato (setAndAllowWhileIdle e a escada de ReminderCalc.triggerAt).
 * USE_EXACT_ALARM não é usado: é só para apps de despertador/agenda (política da Play).
 */
final class ExactAlarms {
    private ExactAlarms() { }

    /** Antes do Android 12 o alarme exato não exige permissão. */
    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        return alarms != null && canSchedule(alarms);
    }

    @android.annotation.TargetApi(31) // chamado só com SDK_INT >= 31
    private static boolean canSchedule(AlarmManager alarms) {
        return alarms.canScheduleExactAlarms();
    }

    /** Marca o alarme exato se a permissão existir. Devolve false para o chamador usar o esquema inexato. */
    static boolean set(Context c, AlarmManager alarms, long atMs, PendingIntent pending) {
        if (alarms == null || !allowed(c)) return false;
        try {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pending);
            return true;
        } catch (SecurityException revoked) {
            // A permissão pode ter sido revogada entre a checagem e a chamada.
            return false;
        }
    }
}
