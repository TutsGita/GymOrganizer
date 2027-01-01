package com.gymorganizer.app;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.function.BooleanSupplier;

import javax.net.ssl.HttpsURLConnection;

final class WellnessBridge {
    private static volatile String USER_AGENT = "GymOrganizer (https://github.com/TutsGita/GymOrganizer)";
    private static final int MAX_RESPONSE = 360_000;
    private static final String TACO = "https://brolesi.github.io/taco/";
    private final Activity activity;
    /** null depois que o WebView foi destruído (renderer encerrado ou Activity fechada): respostas tardias são descartadas. */
    private volatile WebView web;
    /** Verdadeiro só enquanto a página principal for do próprio app (file:///android_asset/). */
    private final BooleanSupplier trusted;
    private int reminderRequest;
    private int[] reminderSchedule;

    WellnessBridge(Activity activity, WebView web, BooleanSupplier trusted) {
        this.activity = activity;
        this.web = web;
        this.trusted = trusted;
        Background.file(() -> removeOldVideos(new File(activity.getFilesDir(), "saved-exercise-videos")));
        try {
            String version = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName;
            if (version != null) USER_AGENT = "GymOrganizer/" + version + " (https://github.com/TutsGita/GymOrganizer)";
        } catch (android.content.pm.PackageManager.NameNotFoundException ignored) { }
    }

    @JavascriptInterface
    public void request(int id, String operation, String argument) {
        if (!trusted.getAsBoolean() || id <= 0 || operation == null || operation.length() > 40
                || argument == null || argument.length() > 300) return;
        activity.runOnUiThread(() -> {
            if (!alive()) return;
            switch (operation) {
                case "barcode": scan(id); break;
                case "reminder": configureReminder(id, argument); break;
                case "taco-index": case "taco-food": case "product":
                    new Thread(() -> lookup(id, operation, argument), "gym-food-lookup").start();
                    break;
                default: fail(id, "Ação indisponível.");
            }
        });
    }

    @JavascriptInterface
    public String reminder() {
        if (!trusted.getAsBoolean()) return "8,21,0";
        android.content.SharedPreferences s = WaterReminder.preferences(activity);
        return s.getInt("start", 8) + "," + s.getInt("end", 21) + "," +
            (WaterReminder.allowed(activity) ? s.getInt("interval", 0) : 0);
    }

    private boolean alive() { return web != null && !activity.isFinishing() && !activity.isDestroyed(); }

    /** Solta o WebView (chamado antes de destruí-lo). */
    void detach() { web = null; }

    private void reply(int id, Object value, String error) {
        String data = value == null ? "null" : JSONObject.wrap(value).toString();
        activity.runOnUiThread(() -> {
            WebView target = web;
            if (alive() && target != null) target.evaluateJavascript("window.finishWellness(" + id + "," + data + ","
                + (error == null ? "null" : JSONObject.quote(error)) + ")", null);
        });
    }

    private void fail(int id, String error) { reply(id, null, error); }
    private void ok(int id, Object value) {
        if (value instanceof String) {
            activity.runOnUiThread(() -> {
                { WebView target = web; if (alive() && target != null) target.evaluateJavascript("window.finishWellness(" + id + "," + JSONObject.quote((String)value) + ",null)", null); }
            });
        } else reply(id, value, null);
    }

    private static HttpsURLConnection connect(String url) throws IOException {
        HttpsURLConnection http = (HttpsURLConnection) new URL(url).openConnection();
        http.setInstanceFollowRedirects(false);
        http.setConnectTimeout(8000);
        http.setReadTimeout(12000);
        http.setRequestProperty("User-Agent", USER_AGENT);
        return http;
    }

    private static JSONObject getJson(String url, boolean allowMissing) throws Exception {
        HttpsURLConnection http = connect(url);
        try {
            int status = http.getResponseCode();
            if (allowMissing && status == 404) return new JSONObject();
            if (status != 200) throw new IOException("Resposta indisponível");
            try (InputStream in = http.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int length;
                while ((length = in.read(buffer)) != -1) {
                    if (out.size() + length > MAX_RESPONSE) throw new IOException("Resposta excede o limite");
                    out.write(buffer, 0, length);
                }
                return new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally { http.disconnect(); }
    }

    private void lookup(int id, String operation, String argument) {
        try {
            if ("taco-index".equals(operation)) {
                JSONArray results = getJson(TACO + "foods.json", false).getJSONArray("foods");
                JSONArray index = new JSONArray();
                for (int i = 0; i < results.length(); i++) {
                    JSONObject item = results.getJSONObject(i);
                    index.put(new JSONArray().put(item.getInt("id")).put(item.getString("description")));
                }
                ok(id, index);
            } else if ("taco-food".equals(operation) && argument.matches("[0-9]{1,4}")) {
                JSONObject raw = getJson(TACO + "foods/" + argument + ".json", false);
                JSONObject food = new JSONObject().put("name", raw.getString("description")).put("source", "TACO");
                map(food, raw, new String[]{"energy_kcal", "protein_g", "carbohydrate_g", "lipids_g", "dietary_fiber_g"});
                ok(id, food);
            } else if ("product".equals(operation) && argument.matches("[0-9]{8}|[0-9]{12,14}")) {
                JSONObject payload = getJson("https://world.openfoodfacts.org/api/v2/product/" + argument
                    + ".json?fields=product_name,nutriments,product_quantity_unit", true);
                JSONObject raw = payload.optJSONObject("product");
                if (payload.optInt("status") != 1 || raw == null) { ok(id, false); return; }
                JSONObject nutrients = raw.optJSONObject("nutriments");
                JSONObject food = new JSONObject().put("name", raw.optString("product_name", ""))
                    .put("source", "Open Food Facts").put("barcode", argument);
                boolean liquid = "ml".equalsIgnoreCase(raw.optString("product_quantity_unit"));
                food.put("unit", liquid ? "mL" : "g");
                map(food, nutrients, new String[]{"energy-kcal_100g", "proteins_100g", "carbohydrates_100g", "fat_100g", "fiber_100g"});
                ok(id, food);
            } else fail(id, "Código inválido.");
        } catch (Exception error) {
            fail(id, "Consulta indisponível. Confira a conexão ou cadastre o alimento manualmente.");
        }
    }

    private static void map(JSONObject food, JSONObject source, String[] keys) throws Exception {
        String[] labels = {"energy", "protein", "carbs", "fat", "fiber"};
        for (int i = 0; i < keys.length; i++) {
            double n = source == null ? Double.NaN : source.optDouble(keys[i], Double.NaN);
            food.put(labels[i], Double.isFinite(n) && n >= 0 ? n : JSONObject.NULL);
        }
    }

    private void scan(int id) {
        try {
            GmsBarcodeScannerOptions formats = new GmsBarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A)
                .build();
            GmsBarcodeScanning.getClient(activity, formats).startScan()
                .addOnSuccessListener(code -> {
                    String value = code.getRawValue();
                    if (value == null) fail(id, "Não foi possível ler o código.");
                    else ok(id, value);
                })
                .addOnCanceledListener(() -> ok(id, false))
                .addOnFailureListener(error -> fail(id, "Leitor indisponível. Digite o código de barras."));
        } catch (RuntimeException error) { fail(id, "Leitor indisponível. Digite o código de barras."); }
    }

    private void configureReminder(int id, String argument) {
        String[] parts = argument.split(",", -1);
        if (!argument.matches("[0-9]{1,2},[0-9]{1,2},[0-9]{1,2}")) { fail(id, "Horário inválido."); return; }
        int start = Integer.parseInt(parts[0]), end = Integer.parseInt(parts[1]), interval = Integer.parseInt(parts[2]);
        if (start > end || end > 23 || interval > 12) { fail(id, "Confira os horários e o intervalo."); return; }
        if (interval != 0 && Build.VERSION.SDK_INT >= 33 &&
                activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            if (reminderSchedule != null) { fail(id, "Aguarde a solicitação de permissão."); return; }
            reminderRequest = id;
            reminderSchedule = new int[]{start, end, interval};
            activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, WaterReminder.PERMISSION);
        } else setReminder(id, start, end, interval);
    }

    void afterReminderPermission() {
        int[] schedule = reminderSchedule;
        reminderSchedule = null;
        if (schedule != null) setReminder(reminderRequest, schedule[0], schedule[1], schedule[2]);
    }

    private void setReminder(int id, int start, int end, int interval) {
        if (interval != 0 && !WaterReminder.allowed(activity)) {
            fail(id, "Habilite as notificações do Gym Organizer nas configurações do Android.");
            return;
        }
        WaterReminder.configure(activity, start, end, interval);
        ok(id, true);
    }

    /** Até a 0.8 o app baixava vídeos; agora eles vêm no APK. Libera o espaço dos que sobraram. */
    private static void removeOldVideos(File directory) {
        File[] files = directory.listFiles();
        if (files == null) return;
        for (File file : files) file.delete();
        directory.delete();
    }
}
