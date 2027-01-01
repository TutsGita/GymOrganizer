package com.gymorganizer.app;

import android.annotation.TargetApi;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.health.connect.AggregateRecordsGroupedByPeriodResponse;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.LocalTimeRangeFilter;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.AggregationType;
import android.health.connect.datatypes.RestingHeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.WeightRecord;
import android.os.Build;
import android.os.OutcomeReceiver;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Period;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

/**
 * window.GymHealth (frente E, 0.7): LEITURA de passos, sono, peso e FC de repouso do Health Connect.
 * Usa a API da plataforma (android.health.connect, Android 14+/API 34+), sem Kotlin e sem a biblioteca
 * androidx connect-client. Abaixo do Android 14 tudo responde "old" / vazio e nada é chamado.
 * Nada é escrito no Health Connect. Os resultados assíncronos voltam como eventos na window:
 * "gymhealth" { granted: [tipos] } depois do pedido de permissão e "gymhealthdata" { ok, ... } depois da leitura.
 * Tipos: "steps", "sleep", "weight", "restingHr".
 */
final class HealthConnectBridge {
    static final int PERMISSION = 43;
    private static final String TAG = "GymHealth";
    private static final String[] TYPES = {"steps", "sleep", "weight", "restingHr"};
    private static final String[] PERMISSIONS = {
        "android.permission.health.READ_STEPS",
        "android.permission.health.READ_SLEEP",
        "android.permission.health.READ_WEIGHT",
        "android.permission.health.READ_RESTING_HEART_RATE"
    };
    /** Ação com que o Health Connect abre a justificativa de privacidade (activity-alias no manifesto). */
    static final String RATIONALE_ACTION = "android.intent.action.VIEW_PERMISSION_USAGE";
    /** Uma leitura cobre no máximo 30 dias. */
    private static final long MAX_RANGE_MS = 30L * 24 * 60 * 60 * 1000;
    private static final long TIMEOUT_S = 20;
    private static final int MAX_PAGES = 10;

    private final Activity activity;
    private final Supplier<WebView> web;
    private final BooleanSupplier trusted;
    private static final AtomicBoolean reading = new AtomicBoolean(false);
    /** Respostas do Health Connect chegam direto na thread do binder (a leitura espera por elas em `worker`). */
    private static final Executor CALLBACKS = Runnable::run;
    private static final ExecutorService worker = Executors.newSingleThreadExecutor(task -> new Thread(task, "gym-health"));

    HealthConnectBridge(Activity activity, Supplier<WebView> web, BooleanSupplier trusted) {
        this.activity = activity;
        this.web = web;
        this.trusted = trusted;
    }

    private boolean alive() { return !activity.isFinishing() && !activity.isDestroyed(); }

    private static boolean supported() { return Build.VERSION.SDK_INT >= 34; }

    /** Avisa a página com um CustomEvent. O detalhe é JSON montado aqui. */
    private void dispatch(String event, JSONObject detail) {
        String script = "window.dispatchEvent(new CustomEvent(" + JSONObject.quote(event) + ",{detail:" + detail + "}))";
        activity.runOnUiThread(() -> {
            WebView view = web.get();
            if (view != null && alive() && trusted.getAsBoolean()) view.evaluateJavascript(script, null);
        });
    }

    /** "ok", "old" (antes do Android 14) ou "unavailable" (serviço desligado ou ausente). */
    @JavascriptInterface
    public String available() {
        if (!trusted.getAsBoolean()) return "unavailable";
        if (!supported()) return "old";
        return Api34.manager(activity) != null ? "ok" : "unavailable";
    }

    /** JSON com os tipos de leitura já liberados, ex.: ["steps","sleep"]. */
    @JavascriptInterface
    public String granted() {
        if (!trusted.getAsBoolean() || !supported()) return "[]";
        return grantedTypes().toString();
    }

    private JSONArray grantedTypes() {
        JSONArray out = new JSONArray();
        for (int i = 0; i < TYPES.length; i++) {
            if (activity.checkSelfPermission(PERMISSIONS[i]) == PackageManager.PERMISSION_GRANTED) out.put(TYPES[i]);
        }
        return out;
    }

    private boolean isGranted(String type) {
        for (int i = 0; i < TYPES.length; i++) {
            if (TYPES[i].equals(type)) return activity.checkSelfPermission(PERMISSIONS[i]) == PackageManager.PERMISSION_GRANTED;
        }
        return false;
    }

    /**
     * Pede as permissões de LEITURA dos tipos (JSON, ex.: ["steps","sleep"]). No Android 14+ o pedido de
     * permissão de saúde abre a tela do Health Connect. A resposta chega no evento "gymhealth".
     * false se nem começou (Android antigo, JSON inválido ou nenhum tipo conhecido).
     */
    @JavascriptInterface
    public boolean request(String typesJson) {
        if (!trusted.getAsBoolean() || !supported()) return false;
        List<String> wanted = new ArrayList<>();
        try {
            JSONArray types = new JSONArray(typesJson == null ? "[]" : typesJson);
            for (int t = 0; t < types.length(); t++) {
                String type = types.optString(t, "");
                for (int i = 0; i < TYPES.length; i++) {
                    if (TYPES[i].equals(type) && activity.checkSelfPermission(PERMISSIONS[i]) != PackageManager.PERMISSION_GRANTED
                        && !wanted.contains(PERMISSIONS[i])) wanted.add(PERMISSIONS[i]);
                }
            }
        } catch (JSONException invalid) {
            return false;
        }
        if (wanted.isEmpty()) { afterPermission(); return true; }
        activity.runOnUiThread(() -> {
            if (!alive()) return;
            try {
                activity.requestPermissions(wanted.toArray(new String[0]), PERMISSION);
            } catch (RuntimeException failure) {
                Log.w(TAG, "request", failure);
                afterPermission();
            }
        });
        return true;
    }

    /** Chamado pelo MainActivity.onRequestPermissionsResult (código PERMISSION). */
    void afterPermission() {
        JSONObject detail = new JSONObject();
        try { detail.put("granted", supported() ? grantedTypes() : new JSONArray()); } catch (JSONException ignored) { }
        dispatch("gymhealth", detail);
    }

    /** Abre a tela do Health Connect onde a pessoa revê ou revoga as permissões do app. */
    @JavascriptInterface
    public boolean openSettings() {
        if (!trusted.getAsBoolean() || !supported()) return false;
        activity.runOnUiThread(() -> {
            if (!alive()) return;
            Intent manage = new Intent(Api34.MANAGE_ACTION).putExtra(Intent.EXTRA_PACKAGE_NAME, activity.getPackageName());
            try {
                activity.startActivity(manage);
            } catch (android.content.ActivityNotFoundException missing) {
                try { activity.startActivity(new Intent(Api34.MANAGE_ACTION)); }
                catch (android.content.ActivityNotFoundException ignored) { Log.w(TAG, "sem tela do Health Connect"); }
            }
        });
        return true;
    }

    /**
     * Lê [fromMs, toMs] (no máximo 30 dias, contados para trás a partir de toMs) numa thread de fundo e entrega o
     * resumo no evento "gymhealthdata": { ok, from, to, steps: [{date, count}], sleep: [{start, end, minutes}],
     * weights: [{date, at, kg}], restingHr: [{date, bpm}], errors: { tipo: mensagem } }.
     * Só lê os tipos com permissão. false se nem começou (Android antigo ou já existe uma leitura em andamento).
     */
    @JavascriptInterface
    public boolean read(double fromMs, double toMs) {
        if (!trusted.getAsBoolean() || !supported()) return false;
        long to = Math.min((long) toMs, System.currentTimeMillis());
        long from = Math.max((long) fromMs, to - MAX_RANGE_MS);
        if (!(from < to)) return false;
        if (!reading.compareAndSet(false, true)) return false;
        worker.execute(() -> {
            JSONObject detail = new JSONObject();
            try {
                detail = readAll(from, to);
            } catch (RuntimeException | JSONException failure) {
                Log.w(TAG, "read", failure);
                try { detail.put("ok", false).put("error", "Não foi possível ler o Health Connect."); } catch (JSONException ignored) { }
            } finally {
                reading.set(false);
            }
            dispatch("gymhealthdata", detail);
        });
        return true;
    }

    @TargetApi(34)
    private JSONObject readAll(long from, long to) throws JSONException {
        JSONObject out = new JSONObject().put("from", from).put("to", to);
        HealthConnectManager manager = Api34.manager(activity);
        if (manager == null) return out.put("ok", false).put("error", "O Health Connect não está disponível neste aparelho.");
        JSONObject errors = new JSONObject();
        ZoneId zone = ZoneId.systemDefault();
        Instant start = Instant.ofEpochMilli(from);
        Instant end = Instant.ofEpochMilli(to);
        if (isGranted("steps")) {
            try { out.put("steps", Api34.daily(manager, CALLBACKS, StepsRecord.STEPS_COUNT_TOTAL, start, end, zone, "count")); }
            catch (Exception failure) { errors.put("steps", message(failure)); }
        }
        if (isGranted("restingHr")) {
            try { out.put("restingHr", Api34.daily(manager, CALLBACKS, RestingHeartRateRecord.BPM_AVG, start, end, zone, "bpm")); }
            catch (Exception failure) { errors.put("restingHr", message(failure)); }
        }
        if (isGranted("sleep")) {
            try { out.put("sleep", Api34.sleep(manager, CALLBACKS, start, end)); }
            catch (Exception failure) { errors.put("sleep", message(failure)); }
        }
        if (isGranted("weight")) {
            try { out.put("weights", Api34.weights(manager, CALLBACKS, start, end, zone)); }
            catch (Exception failure) { errors.put("weight", message(failure)); }
        }
        out.put("granted", grantedTypes());
        if (errors.length() > 0) out.put("errors", errors);
        return out.put("ok", true);
    }

    @TargetApi(34) // só chamado por readAll (Android 14+)
    private static String message(Exception failure) {
        Log.w(TAG, "leitura", failure);
        Throwable cause = failure.getCause() != null ? failure.getCause() : failure;
        if (cause instanceof SecurityException) return "Permissão negada.";
        if (cause instanceof java.util.concurrent.TimeoutException) return "O Health Connect demorou para responder.";
        if (cause instanceof HealthConnectException
            && ((HealthConnectException) cause).getErrorCode() == HealthConnectException.ERROR_RATE_LIMIT_EXCEEDED) {
            return "Muitas leituras seguidas. Tente de novo mais tarde.";
        }
        return "Não foi possível ler estes dados.";
    }

    /** Tudo o que só existe no Android 14+. Chamado apenas depois de checar SDK_INT >= 34. */
    @TargetApi(34)
    private static final class Api34 {
        static final String MANAGE_ACTION = HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS;

        static HealthConnectManager manager(Activity activity) {
            try {
                return activity.getSystemService(HealthConnectManager.class);
            } catch (RuntimeException failure) {
                return null;
            }
        }

        /** Espera um OutcomeReceiver com prazo; erros do Health Connect sobem como exceção. */
        private static final class Wait<R> implements OutcomeReceiver<R, HealthConnectException> {
            final CompletableFuture<R> future = new CompletableFuture<>();
            @Override public void onResult(R result) { future.complete(result); }
            @Override public void onError(HealthConnectException error) { future.completeExceptionally(error); }
            R get() throws Exception {
                try {
                    return future.get(TIMEOUT_S, TimeUnit.SECONDS);
                } catch (java.util.concurrent.ExecutionException wrapped) {
                    Throwable cause = wrapped.getCause();
                    if (cause instanceof Exception) throw (Exception) cause;
                    throw wrapped;
                }
            }
        }

        /** Soma/média por dia local (agregação do próprio Health Connect, que já resolve fontes duplicadas). */
        static JSONArray daily(HealthConnectManager manager, Executor executor, AggregationType<Long> type,
                               Instant start, Instant end, ZoneId zone, String field) throws Exception {
            LocalDateTime from = LocalDate.ofInstant(start, zone).atStartOfDay();
            LocalDateTime to = LocalDate.ofInstant(end, zone).plusDays(1).atStartOfDay();
            AggregateRecordsRequest<Long> request = new AggregateRecordsRequest.Builder<Long>(
                new LocalTimeRangeFilter.Builder().setStartTime(from).setEndTime(to).build())
                .addAggregationType(type).build();
            Wait<List<AggregateRecordsGroupedByPeriodResponse<Long>>> wait = new Wait<>();
            manager.aggregateGroupByPeriod(request, Period.ofDays(1), executor, wait);
            JSONArray out = new JSONArray();
            for (AggregateRecordsGroupedByPeriodResponse<Long> day : wait.get()) {
                Long value = day.get(type);
                if (value == null) continue;
                out.put(new JSONObject().put("date", day.getStartTime().toLocalDate().toString()).put(field, value));
            }
            return out;
        }

        static JSONArray sleep(HealthConnectManager manager, Executor executor, Instant start, Instant end) throws Exception {
            JSONArray out = new JSONArray();
            // Uma noite que termina no intervalo pode ter começado até 18 h antes dele.
            Instant from = start.minusSeconds(18 * 3600);
            long token = -1;
            for (int page = 0; page < MAX_PAGES; page++) {
                ReadRecordsRequestUsingFilters.Builder<SleepSessionRecord> builder =
                    new ReadRecordsRequestUsingFilters.Builder<>(SleepSessionRecord.class)
                        .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(end).build())
                        .setPageSize(500);
                if (token != -1) builder.setPageToken(token);
                Wait<ReadRecordsResponse<SleepSessionRecord>> wait = new Wait<>();
                manager.readRecords(builder.build(), executor, wait);
                ReadRecordsResponse<SleepSessionRecord> response = wait.get();
                for (SleepSessionRecord record : response.getRecords()) {
                    Instant s = record.getStartTime();
                    Instant e = record.getEndTime();
                    if (e.isBefore(start) || !e.isAfter(s)) continue;
                    ZonedDateTime bed = s.atZone(record.getStartZoneOffset() != null ? record.getStartZoneOffset() : ZoneId.systemDefault());
                    ZonedDateTime wake = e.atZone(record.getEndZoneOffset() != null ? record.getEndZoneOffset() : ZoneId.systemDefault());
                    out.put(new JSONObject()
                        .put("start", s.toEpochMilli()).put("end", e.toEpochMilli())
                        .put("minutes", (e.toEpochMilli() - s.toEpochMilli()) / 60000)
                        .put("date", wake.toLocalDate().toString())
                        .put("bedtime", hhmm(bed.getHour(), bed.getMinute()))
                        .put("wake", hhmm(wake.getHour(), wake.getMinute())));
                }
                token = response.getNextPageToken();
                if (token == -1) break;
            }
            return out;
        }

        static JSONArray weights(HealthConnectManager manager, Executor executor, Instant start, Instant end, ZoneId zone) throws Exception {
            JSONArray out = new JSONArray();
            long token = -1;
            for (int page = 0; page < MAX_PAGES; page++) {
                ReadRecordsRequestUsingFilters.Builder<WeightRecord> builder =
                    new ReadRecordsRequestUsingFilters.Builder<>(WeightRecord.class)
                        .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(start).setEndTime(end).build())
                        .setPageSize(500);
                if (token != -1) builder.setPageToken(token);
                Wait<ReadRecordsResponse<WeightRecord>> wait = new Wait<>();
                manager.readRecords(builder.build(), executor, wait);
                ReadRecordsResponse<WeightRecord> response = wait.get();
                for (WeightRecord record : response.getRecords()) {
                    double kg = record.getWeight().getInGrams() / 1000.0;
                    if (!(kg > 0)) continue;
                    ZonedDateTime at = record.getTime().atZone(record.getZoneOffset() != null ? record.getZoneOffset() : zone);
                    out.put(new JSONObject().put("date", at.toLocalDate().toString())
                        .put("at", record.getTime().toEpochMilli()).put("kg", Math.round(kg * 100) / 100.0));
                }
                token = response.getNextPageToken();
                if (token == -1) break;
            }
            return out;
        }

        private static String hhmm(int hour, int minute) {
            return String.format(Locale.ROOT, "%02d:%02d", hour, minute);
        }
    }
}
