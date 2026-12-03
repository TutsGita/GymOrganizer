package com.gymorganizer.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.WindowInsets;
import android.view.RoundedCorner;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebViewRenderProcess;
import android.webkit.WebViewRenderProcessClient;
import android.widget.FrameLayout;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;
import org.json.JSONTokener;

import java.util.concurrent.atomic.AtomicReference;


public final class MainActivity extends Activity {
    /** Rota pedida por widget ou notificação: "workout" ou "health". */
    static final String EXTRA_ROUTE = "com.gymorganizer.app.ROUTE";
    private static final String APP_PAGES = "file:///android_asset/";
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private WebView view;
    private FrameLayout safeArea;
    private int navInsetLeft;
    private int navInsetRight;
    private boolean foreground;
    private Runnable recoverRenderer;
    private static long lastRendererRestart;
    private OkokScan scale;
    private WellnessBridge wellness;
    /** As interfaces JavaScript só respondem enquanto a página principal for do próprio app. */
    private volatile boolean trustedPage;
    private final AtomicReference<String> pendingRoute = new AtomicReference<>();
    private boolean notificationRequestPending;
    private static final int EXPORT_CARD = 28;
    private static final int EXPORT_PLAN = 29;
    private static final int EXPORT_BACKUP = 30;
    private static final int IMPORT_BACKUP = 31;
    private static final int MAX_BACKUP_BYTES = 20_000_000;
    private byte[] backupData;
    private byte[] cardImage;
    private JSONObject pdfPlan;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state == null) takeRoute(getIntent());
        else if (getIntent() != null) getIntent().removeExtra(EXTRA_ROUTE);
        // Depuração remota do WebView (chrome://inspect) só em build de depuração.
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        view = new WebView(this);
        wellness = new WellnessBridge(this, view, () -> trustedPage);
        view.addJavascriptInterface(wellness, "GymWellness");
        view.addJavascriptInterface(new PlanExporter(), "GymPlan");
        view.addJavascriptInterface(new BackupBridge(), "GymBackup");
        view.addJavascriptInterface(new RemindersBridge(), "GymReminders");
        view.addJavascriptInterface(new WidgetsBridge(), "GymWidgets");
        view.addJavascriptInterface(new WorkoutBridge(), "GymWorkout");
        view.addJavascriptInterface(new ShareBridge(), "GymShare");
        view.setBackgroundColor(0xff0f1013);
        view.addJavascriptInterface(new ScreenAppearance(), "GymScreen");
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            view.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
        }
        if (android.os.Build.VERSION.SDK_INT >= 29) watchRenderer();
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBlockNetworkLoads(true);
        scale = new OkokScan(this, (status, message, mass, impedance) -> view.evaluateJavascript(
            "window.showScaleStatus(" + JSONObject.quote(status) + "," + JSONObject.quote(message)
                + "," + mass + "," + impedance + ")", null));
        view.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView webView, String url, Bitmap favicon) {
                trustedPage = isAppPage(url);
            }

            @Override
            public void onPageFinished(WebView webView, String url) {
                trustedPage = isAppPage(url);
                applyNavigationInsets();
            }

            @Override
            public boolean onRenderProcessGone(WebView failed, RenderProcessGoneDetail detail) {
                cancelRendererRecovery();
                scale.stop();
                safeArea.removeView(failed);
                failed.destroy();
                view = null;
                long now = android.os.SystemClock.elapsedRealtime();
                if (lastRendererRestart == 0 || now - lastRendererRestart > 15000) {
                    lastRendererRestart = now;
                    recreate();
                } else {
                    android.widget.Button retry = new android.widget.Button(MainActivity.this);
                    retry.setText("Reabrir Gym Organizer");
                    retry.setOnClickListener(button -> recreate());
                    FrameLayout.LayoutParams position = new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                        android.view.Gravity.CENTER);
                    safeArea.addView(retry, position);
                }
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest request) {
                if (!request.isForMainFrame()) return true;
                String url = request.getUrl().toString();
                // A interface nova (ui/index.html) e as telas da interface anterior (index.html) se abrem uma à outra.
                if (isAppPage(url)) return false;
                if ("gym://okok/cancel".equals(url)) scale.stop();
                if (request.hasGesture()) {
                    if ("gym://okok/scan".equals(url)) scale.request();
                    if ("gym://okok/diagnostic".equals(url)) scale.requestDiagnostic();
                    if ("gym://okok/weight".equals(url)) scale.confirmPending();
                    if ("gym://body-card/export".equals(url)) exportBodyCard();
                    // gym://updates/check: sem efeito desde a 0.6 (atualizações só pela Google Play).
                    Uri target = request.getUrl();
                    if (url.matches("https://commons\\.wikimedia\\.org/wiki/File:[A-Za-z0-9_-]+\\.(?i:webm|jpg)")
                            || url.matches("https://wger\\.de/media/exercise-images/[A-Za-z0-9_./%()\\-]+")
                            || url.matches("https://wger\\.de/media/exercise-video/[0-9]+/[A-Za-z0-9_-]+\\.(?i:mp4|mov|webm|m4v)")
                            || url.matches("https://creativecommons\\.org/(licenses/by(?:-sa)?/(?:3|4)\\.0|publicdomain/(?:mark|zero)/1\\.0)/?")
                            || "https://github.com/namnq/workout-free-videos/tree/v2.0.0".equals(url)) {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, target));
                        } catch (android.content.ActivityNotFoundException ignored) { }
                    }
                    if ("gym://wellness/tbca".equals(url)) {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.tbca.net.br/base-dados/composicao_alimentos.php")));
                        } catch (android.content.ActivityNotFoundException ignored) { }
                    }
                }
                return true;
            }
        });
        safeArea = new FrameLayout(this);
        safeArea.setBackgroundColor(0xff0f1013);
        safeArea.addView(view);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(android.graphics.Color.TRANSPARENT);
            getWindow().setNavigationBarColor(android.graphics.Color.TRANSPARENT);
            safeArea.setOnApplyWindowInsetsListener((container, insets) -> {
                android.graphics.Insets safe = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                container.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                if (android.os.Build.VERSION.SDK_INT >= 31) {
                    int left = cornerSideInset(insets, RoundedCorner.POSITION_BOTTOM_LEFT, safe.bottom, safe.left);
                    int right = cornerSideInset(insets, RoundedCorner.POSITION_BOTTOM_RIGHT, safe.bottom, safe.right);
                    if (left != navInsetLeft || right != navInsetRight) {
                        navInsetLeft = left;
                        navInsetRight = right;
                        applyNavigationInsets();
                    }
                }
                return WindowInsets.CONSUMED;
            });
        } else if (android.os.Build.VERSION.SDK_INT >= 28) {
            android.view.WindowManager.LayoutParams layout = getWindow().getAttributes();
            layout.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_NEVER;
            getWindow().setAttributes(layout);
        }
        setContentView(safeArea);
        safeArea.requestApplyInsets();
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            getWindow().setStatusBarContrastEnforced(false);
            getWindow().setNavigationBarContrastEnforced(false);
        }
        getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        if (android.os.Build.VERSION.SDK_INT >= 33) registerBackCallback();
        // Liberado antes do carregamento: os scripts da página podem rodar antes de onPageStarted.
        trustedPage = true;
        view.loadUrl(APP_PAGES + "ui/index.html");
    }

    private static boolean isAppPage(String url) {
        return url != null && url.startsWith(APP_PAGES) && !url.contains("..");
    }

    /** Guarda a rota pedida (só valores conhecidos) e a retira do Intent para não repetir. */
    private void takeRoute(Intent intent) {
        if (intent == null) return;
        String route;
        try {
            route = intent.getStringExtra(EXTRA_ROUTE);
            intent.removeExtra(EXTRA_ROUTE);
        } catch (RuntimeException malformed) {
            return;
        }
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        if ("workout".equals(route) || "health".equals(route)) pendingRoute.set(route);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        takeRoute(intent);
        if (pendingRoute.get() != null && view != null) {
            view.evaluateJavascript("window.dispatchEvent(new Event('gymroute'))", null);
        }
    }

    private void rescheduleReminders() {
        android.content.Context app = getApplicationContext();
        new Thread(() -> Reminders.reschedule(app), "gym-reminders").start();
    }

    private void notifyPermissionResult(boolean granted) {
        if (view == null || isFinishing() || isDestroyed()) return;
        view.evaluateJavascript("(function(g){window.gymNotificationsResult&&window.gymNotificationsResult(g);"
            + "window.dispatchEvent(new CustomEvent('gymnotifications',{detail:{granted:g}}));})(" + granted + ")", null);
    }

    /** window.GymReminders: lembretes de remédios e suplementos (veja Reminders). */
    private final class RemindersBridge {
        @JavascriptInterface
        public int sync(String json) {
            if (!trustedPage) return -1;
            return Reminders.sync(getApplicationContext(), json);
        }

        @JavascriptInterface
        public boolean canNotify() {
            return trustedPage && Reminders.allowed(getApplicationContext());
        }

        @JavascriptInterface
        public void requestNotifications() {
            if (!trustedPage) return;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed() || notificationRequestPending) return;
                if (android.os.Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    notificationRequestPending = true;
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, Reminders.PERMISSION);
                } else {
                    notifyPermissionResult(Reminders.allowed(MainActivity.this));
                }
            });
        }

        @JavascriptInterface
        public void openAppNotificationSettings() {
            if (!trustedPage) return;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                try {
                    startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                } catch (android.content.ActivityNotFoundException missing) {
                    try {
                        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", getPackageName(), null)));
                    } catch (android.content.ActivityNotFoundException ignored) { }
                }
            });
        }

        @JavascriptInterface
        public String pullEvents() {
            if (!trustedPage) return "[]";
            return Reminders.pullEvents(getApplicationContext());
        }

        @JavascriptInterface
        public boolean markTaken(String id, String date, String time) {
            if (!trustedPage) return false;
            return Reminders.take(getApplicationContext(), id, date, time, false);
        }

        @JavascriptInterface
        public boolean unmarkTaken(String id, String date, String time) {
            if (!trustedPage) return false;
            return Reminders.untake(getApplicationContext(), id, date, time);
        }
    }

    /** window.GymShare: salva (e oferece compartilhar) uma imagem PNG gerada pela interface, como o relatório do mês. */
    private final class ShareBridge {
        @JavascriptInterface
        public void savePng(String base64, String filename) {
            if (!trustedPage || base64 == null) return;
            if (base64.length() > 8_000_000) { runOnUiThread(() -> showCardMessage("A imagem ficou grande demais.")); return; }
            String name = filename == null ? "" : filename.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
            if (name.length() > 100) name = name.substring(0, 100);
            String title = name.isEmpty() ? "Gym Organizer.png" : (name.toLowerCase().endsWith(".png") ? name : name + ".png");
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                if (cardImage != null) { showCardMessage("Salve a imagem anterior primeiro."); return; }
                try {
                    cardImage = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("image/png")
                        .putExtra(Intent.EXTRA_TITLE, title), EXPORT_CARD);
                } catch (IllegalArgumentException | android.content.ActivityNotFoundException error) {
                    cardImage = null;
                    showCardMessage("Não foi possível preparar a imagem.");
                }
            });
        }
    }

    /** window.GymWorkout: notificação fixa do treino em andamento (veja WorkoutNotice). */
    private final class WorkoutBridge {
        @JavascriptInterface
        public boolean update(String json) {
            if (!trustedPage) return false;
            return WorkoutNotice.update(getApplicationContext(), json);
        }

        @JavascriptInterface
        public void clear() {
            if (!trustedPage) return;
            WorkoutNotice.clear(getApplicationContext());
        }
    }

    /** window.GymWidgets: dados dos widgets e rota pendente (widget/notificação). */
    private final class WidgetsBridge {
        @JavascriptInterface
        public boolean update(String json) {
            if (!trustedPage) return false;
            return WidgetData.save(getApplicationContext(), json);
        }

        @JavascriptInterface
        public String consumeRoute() {
            if (!trustedPage) return "";
            String route = pendingRoute.getAndSet(null);
            return route == null ? "" : route;
        }
    }

    @android.annotation.TargetApi(31) // chamado só dentro de SDK_INT >= 31
    private static int cornerSideInset(WindowInsets insets, int position, int bottom, int side) {
        RoundedCorner corner = insets.getRoundedCorner(position);
        if (corner == null || bottom >= corner.getRadius()) return 0;
        int radius = corner.getRadius();
        double y = radius - bottom;
        return Math.max(0, (int) Math.ceil(radius - Math.sqrt((double) radius * radius - y * y)) - side);
    }

    private void applyNavigationInsets() {
        if (view == null) return;
        float density = getResources().getDisplayMetrics().density;
        view.evaluateJavascript(
            "document.documentElement.style.setProperty('--nav-safe-left', '" + Math.ceil(navInsetLeft / density) + "px');"
                + "document.documentElement.style.setProperty('--nav-safe-right', '" + Math.ceil(navInsetRight / density) + "px');",
            null);
    }

    private final class ScreenAppearance {
        @android.webkit.JavascriptInterface
        public void apply(String top, String bottom) {
            if (!trustedPage || top == null || bottom == null || !top.matches("#[0-9a-fA-F]{6}") ||
                    !bottom.matches("#[0-9a-fA-F]{6}")) return;
            int statusColor = android.graphics.Color.parseColor(top);
            int navigationColor = android.graphics.Color.parseColor(bottom);
            mainHandler.post(() -> {
                if (isFinishing() || isDestroyed() || view == null) return;
                safeArea.setBackground(new android.graphics.drawable.GradientDrawable(
                    android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
                    new int[]{statusColor, statusColor, navigationColor, navigationColor}));
                view.setBackgroundColor(statusColor);
                if (android.os.Build.VERSION.SDK_INT < 30) {
                    getWindow().setStatusBarColor(statusColor);
                    getWindow().setNavigationBarColor(navigationColor);
                }
                boolean lightTop = android.graphics.Color.luminance(statusColor) > 0.5;
                boolean lightBottom = android.graphics.Color.luminance(navigationColor) > 0.5;
                if (android.os.Build.VERSION.SDK_INT >= 30) {
                    android.view.WindowInsetsController controller = getWindow().getInsetsController();
                    if (controller != null) {
                        int topFlag = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
                        int bottomFlag = android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                        controller.setSystemBarsAppearance(
                            (lightTop ? topFlag : 0) | (lightBottom ? bottomFlag : 0), topFlag | bottomFlag);
                    }
                } else {
                    getWindow().getDecorView().setSystemUiVisibility(
                        (lightTop ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0)
                        | (lightBottom ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0));
                }
            });
        }
    }

    @android.annotation.TargetApi(29) // chamado só dentro de SDK_INT >= 29
    private void watchRenderer() {
        view.setWebViewRenderProcessClient(new WebViewRenderProcessClient() {
            @Override
            public void onRenderProcessUnresponsive(WebView affected, WebViewRenderProcess process) {
                if (!foreground || process == null || recoverRenderer != null) return;
                recoverRenderer = () -> {
                    recoverRenderer = null;
                    if (foreground && view == affected && !isFinishing()) process.terminate();
                };
                mainHandler.postDelayed(recoverRenderer, 5000);
            }

            @Override
            public void onRenderProcessResponsive(WebView affected, WebViewRenderProcess process) {
                cancelRendererRecovery();
            }
        });
    }

    private void cancelRendererRecovery() {
        if (recoverRenderer != null) mainHandler.removeCallbacks(recoverRenderer);
        recoverRenderer = null;
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = true;
        WorkoutNotice.appInFront = true;
        // A permissão de notificação pode ter mudado nas configurações do Android.
        rescheduleReminders();
    }

    @Override
    protected void onPause() {
        foreground = false;
        WorkoutNotice.appInFront = false;
        cancelRendererRecovery();
        super.onPause();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == OkokScan.PERMISSION) scale.afterPermission();
        if (code == WaterReminder.PERMISSION) {
            wellness.afterReminderPermission();
            rescheduleReminders();
        }
        if (code == Reminders.PERMISSION) {
            notificationRequestPending = false;
            boolean granted = Reminders.allowed(this);
            if (granted) WaterReminder.schedule(this);
            rescheduleReminders();
            notifyPermissionResult(granted);
        }
    }

    @Override
    protected void onStop() {
        scale.suspend();
        wellness.onStop();
        super.onStop();
    }

    private void exportBodyCard() {
        if (cardImage != null) return;
        view.evaluateJavascript("window.bodyCardPng()", result -> {
            try {
                Object encoded = new JSONTokener(result).nextValue();
                if (!(encoded instanceof String) || ((String) encoded).length() > 2_000_000) {
                    throw new IllegalArgumentException("Imagem inválida");
                }
                cardImage = android.util.Base64.decode((String) encoded, android.util.Base64.DEFAULT);
                Intent destination = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/png")
                    .putExtra(Intent.EXTRA_TITLE, "Gym Organizer - Pesagem.png");
                startActivityForResult(destination, EXPORT_CARD);
            } catch (Exception error) {
                cardImage = null;
                showCardMessage("Não foi possível preparar o cartão.");
            }
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == EXPORT_PLAN) {
            JSONObject plan = pdfPlan;
            pdfPlan = null;
            if (result == RESULT_OK && data != null && data.getData() != null) {
                if (plan == null) showCardMessage("Exporte o plano novamente.");
                else savePlanPdf(plan, data.getData());
            }
            return;
        }
        if (request == EXPORT_BACKUP) {
            byte[] bytes = backupData;
            backupData = null;
            if (result == RESULT_OK && data != null && data.getData() != null) {
                if (bytes == null) showCardMessage("Exporte o backup novamente.");
                else saveBackup(bytes, data.getData());
            }
            return;
        }
        if (request == IMPORT_BACKUP) {
            if (result == RESULT_OK && data != null && data.getData() != null) loadBackup(data.getData());
            return;
        }
        if (request != EXPORT_CARD) return;
        byte[] pixels = cardImage;
        cardImage = null;
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        if (pixels == null) { showCardMessage("Gere o cartão novamente."); return; }
        Uri destination = data.getData();
        try (java.io.OutputStream stream = getContentResolver().openOutputStream(destination)) {
            if (stream == null) throw new java.io.IOException("Destino indisponível");
            stream.write(pixels);
        } catch (java.io.IOException | SecurityException error) {
            showCardMessage("Não foi possível salvar a imagem.");
            return;
        }
        Intent share = new Intent(Intent.ACTION_SEND).setType("image/png")
            .putExtra(Intent.EXTRA_STREAM, destination)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        share.setClipData(android.content.ClipData.newUri(getContentResolver(), "Imagem do Gym Organizer", destination));
        startActivity(Intent.createChooser(share, "Compartilhar imagem"));
    }

    private final class PlanExporter {
        @android.webkit.JavascriptInterface
        public void exportPdf(String json) {
            if (!trustedPage || json == null || json.length() > 2_000_000) return;
            runOnUiThread(() -> {
                if (pdfPlan != null || isFinishing() || isDestroyed()) return;
                try {
                    pdfPlan = new JSONObject(json);
                    String filename = pdfPlan.getString("name").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
                    Intent destination = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/pdf")
                        .putExtra(Intent.EXTRA_TITLE, (filename.isEmpty() ? "Plano de treino" : filename) + ".pdf");
                    startActivityForResult(destination, EXPORT_PLAN);
                } catch (Exception error) {
                    pdfPlan = null;
                    showCardMessage("Não foi possível preparar o PDF.");
                }
            });
        }
    }

    private void savePlanPdf(JSONObject plan, Uri destination) {
        new Thread(() -> {
            String message;
            try (java.io.OutputStream stream = getContentResolver().openOutputStream(destination)) {
                if (stream == null) throw new java.io.IOException("Destino indisponível");
                PlanPdf.write(plan, stream);
                message = "Plano salvo em PDF.";
            } catch (Exception error) {
                message = "Não foi possível salvar o plano em PDF.";
            }
            String result = message;
            runOnUiThread(() -> showCardMessage(result));
        }, "gym-plan-pdf").start();
    }

    private final class BackupBridge {
        @android.webkit.JavascriptInterface
        public void exportJson(String json, String filename) {
            if (!trustedPage || json == null || json.length() > MAX_BACKUP_BYTES) return;
            if (filename != null && filename.length() > 120) filename = filename.substring(0, 120);
            String requested = filename;
            byte[] bytes = json.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            runOnUiThread(() -> {
                if (backupData != null || isFinishing() || isDestroyed()) return;
                backupData = bytes;
                String name = requested == null ? "" : requested.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
                Intent destination = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, name.isEmpty() ? "gym-organizer-backup.json" : name);
                try {
                    startActivityForResult(destination, EXPORT_BACKUP);
                } catch (android.content.ActivityNotFoundException error) {
                    backupData = null;
                    showCardMessage("Nenhum seletor de arquivos disponível.");
                }
            });
        }

        @android.webkit.JavascriptInterface
        public void pickJson() {
            if (!trustedPage) return;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                Intent source = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*");
                try {
                    startActivityForResult(source, IMPORT_BACKUP);
                } catch (android.content.ActivityNotFoundException error) {
                    showCardMessage("Nenhum seletor de arquivos disponível.");
                }
            });
        }
    }

    private void saveBackup(byte[] bytes, Uri destination) {
        new Thread(() -> {
            String message;
            try (java.io.OutputStream stream = getContentResolver().openOutputStream(destination, "wt")) {
                if (stream == null) throw new java.io.IOException("Destino indisponível");
                stream.write(bytes);
                message = "Backup salvo.";
            } catch (java.io.IOException | SecurityException error) {
                message = "Não foi possível salvar o backup.";
            }
            String result = message;
            runOnUiThread(() -> showCardMessage(result));
        }, "gym-backup-save").start();
    }

    private void loadBackup(Uri source) {
        new Thread(() -> {
            String text = null;
            String error = null;
            try (java.io.InputStream stream = getContentResolver().openInputStream(source)) {
                if (stream == null) throw new java.io.IOException("Origem indisponível");
                java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
                byte[] chunk = new byte[16384];
                int read;
                while ((read = stream.read(chunk)) != -1) {
                    if (buffer.size() + read > MAX_BACKUP_BYTES) throw new java.io.IOException("grande");
                    buffer.write(chunk, 0, read);
                }
                text = buffer.toString("UTF-8");
            } catch (java.io.IOException | SecurityException failure) {
                error = "grande".equals(failure.getMessage())
                    ? "O arquivo é grande demais para ser um backup." : "Não foi possível ler o arquivo.";
            }
            String payload = text == null ? "null" : JSONObject.quote(text);
            String reason = error == null ? "null" : JSONObject.quote(error);
            runOnUiThread(() -> {
                if (view != null && !isFinishing() && !isDestroyed()) {
                    view.evaluateJavascript("window.gymBackupLoaded(" + payload + "," + reason + ")", null);
                }
            });
        }, "gym-backup-load").start();
    }

    private void showCardMessage(String message) {
        android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_SHORT).show();
    }

    /** Android 13+: com targetSdk 36 o Android 16 não chama mais onBackPressed (predictive back). */
    @android.annotation.TargetApi(33) // chamado só dentro de SDK_INT >= 33
    private void registerBackCallback() {
        getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        if (view == null) { finish(); return; }
        view.evaluateJavascript("window.gymBack ? window.gymBack() : false", result -> {
            if ("false".equals(result)) finish();
        });
    }
}
