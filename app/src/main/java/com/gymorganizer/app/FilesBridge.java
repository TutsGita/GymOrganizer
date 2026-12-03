package com.gymorganizer.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * window.GymFiles: backup automático numa pasta escolhida (ACTION_OPEN_DOCUMENT_TREE com permissão persistente),
 * exportar CSV, compartilhar ficha como arquivo (.gymplan.json) e receber ficha aberta/compartilhada por outro app.
 * Toda leitura e gravação roda em Background.file; os resultados voltam para a página como eventos
 * (gymautobackup, gymbackupfolder, gymplanfile).
 */
final class FilesBridge {
    static final int PICK_FOLDER = 32;
    static final int EXPORT_TEXT = 33;
    private static final int MAX_BACKUP = 20_000_000;
    private static final int MAX_TEXT = 20_000_000;
    private static final Pattern AUTO_NAME = Pattern.compile("gym-organizer-\\d{4}-\\d{2}-\\d{2}\\.json");
    private final Activity activity;
    private final Supplier<WebView> web;
    private final BooleanSupplier trusted;
    private final AtomicReference<String> sharedPlan = new AtomicReference<>();
    private byte[] pendingText;

    FilesBridge(Activity activity, Supplier<WebView> web, BooleanSupplier trusted) {
        this.activity = activity;
        this.web = web;
        this.trusted = trusted;
    }

    private SharedPreferences prefs() {
        return activity.getSharedPreferences("auto-backup", Context.MODE_PRIVATE);
    }

    private boolean alive() { return !activity.isFinishing() && !activity.isDestroyed(); }

    private void toast(String message) {
        activity.runOnUiThread(() -> { if (alive()) Toast.makeText(activity, message, Toast.LENGTH_SHORT).show(); });
    }

    /** Avisa a página com um CustomEvent. O detalhe é JSON montado aqui (nunca texto de fora sem aspas). */
    private void dispatch(String event, JSONObject detail) {
        String script = "window.dispatchEvent(new CustomEvent(" + JSONObject.quote(event) + ",{detail:" + detail + "}))";
        activity.runOnUiThread(() -> {
            WebView view = web.get();
            if (view != null && alive() && trusted.getAsBoolean()) view.evaluateJavascript(script, null);
        });
    }

    private static JSONObject detail(Object... pairs) {
        JSONObject out = new JSONObject();
        try {
            for (int i = 0; i + 1 < pairs.length; i += 2) out.put((String) pairs[i], pairs[i + 1] == null ? JSONObject.NULL : pairs[i + 1]);
        } catch (JSONException ignored) { }
        return out;
    }

    // ---------- Backup automático em pasta ----------

    @JavascriptInterface
    public void pickBackupFolder() {
        if (!trusted.getAsBoolean()) return;
        activity.runOnUiThread(() -> {
            if (!alive()) return;
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
            try {
                activity.startActivityForResult(pick, PICK_FOLDER);
            } catch (android.content.ActivityNotFoundException missing) {
                toast("Nenhum seletor de pastas disponível.");
            }
        });
    }

    /** {"name": "..."} da pasta escolhida, ou "" se não houver pasta (ou a permissão foi perdida). */
    @JavascriptInterface
    public String backupFolder() {
        if (!trusted.getAsBoolean()) return "";
        Uri tree = folderUri();
        if (tree == null) return "";
        return detail("name", prefs().getString("name", "")).toString();
    }

    @JavascriptInterface
    public void forgetBackupFolder() {
        if (!trusted.getAsBoolean()) return;
        Background.file(() -> {
            Uri tree = storedTree();
            if (tree != null) {
                try {
                    activity.getContentResolver().releasePersistableUriPermission(tree,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                } catch (SecurityException ignored) { }
            }
            prefs().edit().remove("tree").remove("name").apply();
        });
    }

    /**
     * Grava gym-organizer-AAAA-MM-DD.json na pasta escolhida (substitui o do mesmo dia) e apaga os mais antigos
     * com esse padrão de nome além de {@code keep}. Resultado no evento "gymautobackup" {ok, name?, error?}.
     */
    @JavascriptInterface
    public boolean writeAutoBackup(String json, int keep) {
        if (!trusted.getAsBoolean() || json == null || json.length() > MAX_BACKUP) return false;
        int limit = Math.max(1, Math.min(30, keep));
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        Background.file(() -> {
            String name = "gym-organizer-" + LocalDate.now() + ".json";
            try {
                writeToFolder(name, bytes, limit);
                dispatch("gymautobackup", detail("ok", true, "name", name));
            } catch (IOException | SecurityException | IllegalArgumentException | IllegalStateException failure) {
                String message = failure instanceof NoFolder ? failure.getMessage() : "Não foi possível gravar o backup na pasta.";
                dispatch("gymautobackup", detail("ok", false, "error", message));
            }
        });
        return true;
    }

    private static final class NoFolder extends IOException {
        NoFolder() { super("Escolha de novo a pasta do backup automático."); }
    }

    private Uri storedTree() {
        String raw = prefs().getString("tree", null);
        return raw == null ? null : Uri.parse(raw);
    }

    /** A pasta guardada, só se o app ainda tiver permissão persistente de escrita nela. */
    private Uri folderUri() {
        Uri tree = storedTree();
        if (tree == null) return null;
        for (UriPermission permission : activity.getContentResolver().getPersistedUriPermissions()) {
            if (permission.getUri().equals(tree) && permission.isWritePermission() && permission.isReadPermission()) return tree;
        }
        return null;
    }

    private void writeToFolder(String name, byte[] bytes, int keep) throws IOException {
        Uri tree = folderUri();
        if (tree == null) throw new NoFolder();
        ContentResolver resolver = activity.getContentResolver();
        String root = DocumentsContract.getTreeDocumentId(tree);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, root);
        List<String[]> backups = new ArrayList<>(); // {nome, documentId}
        String existing = null;
        try (Cursor cursor = resolver.query(children, new String[]{
                DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            while (cursor != null && cursor.moveToNext()) {
                String id = cursor.getString(0), display = cursor.getString(1);
                if (display == null || !AUTO_NAME.matcher(display).matches()) continue;
                if (display.equals(name)) existing = id;
                backups.add(new String[]{display, id});
            }
        }
        Uri target;
        if (existing != null) {
            target = DocumentsContract.buildDocumentUriUsingTree(tree, existing);
        } else {
            target = DocumentsContract.createDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, root),
                "application/json", name);
            if (target == null) throw new IOException("Não foi possível criar o arquivo");
            backups.add(new String[]{name, DocumentsContract.getDocumentId(target)});
        }
        try (OutputStream stream = resolver.openOutputStream(target, "wt")) {
            if (stream == null) throw new IOException("Destino indisponível");
            stream.write(bytes);
        }
        // Mais novos primeiro (o nome tem a data); apaga só os que seguem o padrão, além dos N mais recentes.
        Collections.sort(backups, (a, b) -> b[0].compareTo(a[0]));
        for (int i = keep; i < backups.size(); i++) {
            try {
                DocumentsContract.deleteDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, backups.get(i)[1]));
            } catch (IOException | SecurityException | IllegalArgumentException | UnsupportedOperationException ignored) {
                // Um arquivo antigo que não sai não impede o backup de hoje.
            }
        }
    }

    private void onFolderPicked(Uri tree, int flags) {
        Background.file(() -> {
            ContentResolver resolver = activity.getContentResolver();
            try {
                resolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (SecurityException denied) {
                dispatch("gymbackupfolder", detail("ok", false, "error", "Não foi possível usar essa pasta."));
                return;
            }
            // Só uma pasta por vez: solta a permissão das anteriores.
            for (UriPermission old : resolver.getPersistedUriPermissions()) {
                if (!old.getUri().equals(tree)) {
                    try {
                        resolver.releasePersistableUriPermission(old.getUri(),
                            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    } catch (SecurityException ignored) { }
                }
            }
            String name = "";
            try (Cursor cursor = resolver.query(DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)),
                    new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
                if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) name = cursor.getString(0);
            } catch (RuntimeException ignored) { }
            if (name.length() > 80) name = name.substring(0, 80);
            prefs().edit().putString("tree", tree.toString()).putString("name", name).apply();
            dispatch("gymbackupfolder", detail("ok", true, "name", name));
        });
    }

    // ---------- Exportar texto (CSV) ----------

    /** Abre "salvar como" para um CSV. Grava fora da main thread depois da escolha. */
    @JavascriptInterface
    public boolean exportCsv(String text, String filename) {
        if (!trusted.getAsBoolean() || text == null || text.length() > MAX_TEXT) return false;
        String name = filename == null ? "" : filename.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (name.length() > 100) name = name.substring(0, 100);
        String title = name.isEmpty() ? "gym-organizer.csv" : (name.toLowerCase().endsWith(".csv") ? name : name + ".csv");
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        activity.runOnUiThread(() -> {
            if (!alive()) return;
            if (pendingText != null) { toast("Salve o arquivo anterior primeiro."); return; }
            pendingText = bytes;
            try {
                activity.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("text/csv")
                    .putExtra(Intent.EXTRA_TITLE, title), EXPORT_TEXT);
            } catch (android.content.ActivityNotFoundException missing) {
                pendingText = null;
                toast("Nenhum seletor de arquivos disponível.");
            }
        });
        return true;
    }

    // ---------- Compartilhar ficha como arquivo ----------

    /** Valida a ficha, grava em cache/shared/ e abre o compartilhar do Android. */
    @JavascriptInterface
    public boolean sharePlan(String json, String title) {
        if (!trusted.getAsBoolean() || json == null) return false;
        JSONObject clean;
        try {
            clean = PlanFile.clean(json);
        } catch (PlanFile.Invalid invalid) {
            toast(invalid.getMessage());
            return false;
        }
        String name = PlanFile.filename(title);
        byte[] bytes = clean.toString().getBytes(StandardCharsets.UTF_8);
        Background.file(() -> {
            File dir = SharedFileProvider.folder(activity);
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) if (!f.getName().equals(name)) f.delete();
            if (!dir.isDirectory() && !dir.mkdirs()) { toast("Não foi possível preparar o arquivo."); return; }
            try (FileOutputStream out = new FileOutputStream(new File(dir, name))) {
                out.write(bytes);
            } catch (IOException failure) {
                toast("Não foi possível preparar o arquivo.");
                return;
            }
            Uri uri = SharedFileProvider.uriFor(activity, name);
            activity.runOnUiThread(() -> {
                if (!alive()) return;
                Intent send = new Intent(Intent.ACTION_SEND).setType("application/json")
                    .putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(android.content.ClipData.newUri(activity.getContentResolver(), name, uri));
                try {
                    activity.startActivity(Intent.createChooser(send, "Compartilhar ficha"));
                } catch (android.content.ActivityNotFoundException missing) {
                    toast("Nenhum app para compartilhar.");
                }
            });
        });
        return true;
    }

    // ---------- Receber ficha de outro app ----------

    /**
     * Ficha recebida (aberta ou compartilhada por outro app), já validada: {"plan": {...}} ou {"error": "..."}.
     * Ler consome. "" se não houver nada.
     */
    @JavascriptInterface
    public String takeSharedPlan() {
        if (!trusted.getAsBoolean()) return "";
        String value = sharedPlan.getAndSet(null);
        return value == null ? "" : value;
    }

    /**
     * Intent de fora (ACTION_VIEW/ACTION_SEND com application/json). Só aceita content:// de outro app;
     * lê no máximo PlanFile.MAX_BYTES e valida antes de guardar. A Intent não é repassada a nada.
     * Devolve true se a Intent era um arquivo (para o chamador limpar e não repetir).
     */
    boolean handleIncoming(Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        Uri source;
        try {
            if (Intent.ACTION_VIEW.equals(action)) source = intent.getData();
            else if (Intent.ACTION_SEND.equals(action)) source = streamOf(intent);
            else return false;
        } catch (RuntimeException malformed) {
            return true;
        }
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return true;
        if (source == null || !ContentResolver.SCHEME_CONTENT.equals(source.getScheme())
                || SharedFileProvider.authority(activity).equals(source.getAuthority())) {
            rejectShared("Não foi possível abrir esse arquivo.");
            return true;
        }
        Uri uri = source;
        Background.file(() -> {
            String text;
            try (InputStream stream = activity.getContentResolver().openInputStream(uri)) {
                if (stream == null) throw new IOException("Origem indisponível");
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int read;
                while ((read = stream.read(chunk)) != -1) {
                    if (buffer.size() + read > PlanFile.MAX_BYTES) { rejectShared("O arquivo é grande demais para ser uma ficha."); return; }
                    buffer.write(chunk, 0, read);
                }
                text = buffer.toString("UTF-8");
            } catch (IOException | SecurityException | IllegalArgumentException failure) {
                rejectShared("Não foi possível ler o arquivo.");
                return;
            }
            try {
                sharedPlan.set(detail("plan", PlanFile.clean(text)).toString());
                dispatch("gymplanfile", detail("ready", true));
            } catch (PlanFile.Invalid invalid) {
                rejectShared(invalid.getMessage());
            }
        });
        return true;
    }

    @SuppressWarnings("deprecation")
    private static Uri streamOf(Intent intent) {
        if (android.os.Build.VERSION.SDK_INT >= 33) return streamTyped(intent);
        Object value = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return value instanceof Uri ? (Uri) value : null;
    }

    @android.annotation.TargetApi(33) // chamado só com SDK_INT >= 33
    private static Uri streamTyped(Intent intent) {
        return intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
    }

    private void rejectShared(String message) {
        sharedPlan.set(detail("error", message).toString());
        dispatch("gymplanfile", detail("ready", true));
    }

    // ---------- Resultados de Activity ----------

    /** Devolve true se o resultado era deste bridge. */
    boolean onResult(int request, int result, Intent data) {
        if (request == PICK_FOLDER) {
            if (result == Activity.RESULT_OK && data != null && data.getData() != null) onFolderPicked(data.getData(), data.getFlags());
            return true;
        }
        if (request == EXPORT_TEXT) {
            byte[] bytes = pendingText;
            pendingText = null;
            if (result != Activity.RESULT_OK || data == null || data.getData() == null) return true;
            if (bytes == null) { toast("Exporte o arquivo novamente."); return true; }
            Uri destination = data.getData();
            Background.file(() -> {
                try (OutputStream stream = activity.getContentResolver().openOutputStream(destination, "wt")) {
                    if (stream == null) throw new IOException("Destino indisponível");
                    stream.write(bytes);
                    toast("Arquivo salvo.");
                } catch (IOException | SecurityException failure) {
                    toast("Não foi possível salvar o arquivo.");
                }
            });
            return true;
        }
        return false;
    }
}
