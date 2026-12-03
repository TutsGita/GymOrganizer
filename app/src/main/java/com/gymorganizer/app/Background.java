package com.gymorganizer.app;

import android.content.BroadcastReceiver;
import android.util.Log;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Trabalho fora da thread principal. Os receivers (alarmes, boot, botões das notificações) usam goAsync()
 * e esta fila de thread única: o trabalho é curto, mas lê e grava SharedPreferences e mexe em
 * notificações/alarmes, o que pode travar a main thread por disco lento. Uma thread só mantém a ordem dos
 * eventos (ex.: "Tomei" e o alarme seguinte) sem disputa entre eles.
 */
final class Background {
    private static final ExecutorService RECEIVERS = Executors.newSingleThreadExecutor(
        task -> new Thread(task, "gym-receivers"));
    private static final ExecutorService FILES = Executors.newSingleThreadExecutor(
        task -> new Thread(task, "gym-files"));

    private Background() { }

    /** Roda {@code work} na fila dos receivers e sempre chama {@code pending.finish()} no fim. */
    static void receive(BroadcastReceiver.PendingResult pending, Runnable work) {
        RECEIVERS.execute(() -> {
            try {
                work.run();
            } catch (RuntimeException failure) {
                Log.w("GymOrganizer", "receiver", failure);
            } finally {
                if (pending != null) pending.finish();
            }
        });
    }

    /** Leitura e gravação de arquivos (backup, PNG, ficha), uma por vez. */
    static void file(Runnable work) {
        FILES.execute(() -> {
            try {
                work.run();
            } catch (RuntimeException failure) {
                Log.w("GymOrganizer", "file", failure);
            }
        });
    }
}
