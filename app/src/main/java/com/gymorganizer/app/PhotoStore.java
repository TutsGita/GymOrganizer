package com.gymorganizer.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.graphics.Matrix;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.SecureRandom;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * window.GymPhotos: fotos de progresso privadas (frente C2, 0.7).
 *
 * - Escolha pelo seletor do sistema: Photo Picker (MediaStore.ACTION_PICK_IMAGES) no Android 13+ e
 *   ACTION_GET_CONTENT antes. Nenhuma permissão de armazenamento: o app só lê a imagem escolhida.
 * - A imagem é copiada redimensionada (lado maior até 1600 px, JPEG 85) para filesDir/photos/, com uma miniatura
 *   (até 480 px) em filesDir/photos/thumbs/. Sem EXIF (a cópia é reencodada, então GPS e câmera ficam de fora).
 * - Tudo fora da main thread (Background.file). Os resultados voltam como eventos "gymphoto" (foto importada) e
 *   "gymphotoread" (leitura pronta; o texto base64 é buscado com take(token), sem passar pela evaluateJavascript).
 * - Os nomes vêm só deste arquivo (foto-<epoch>-<aleatório>.jpg) e são validados em toda chamada: nada de caminho.
 * - A pasta photos/ fica fora do backup do Android (res/xml/backup_rules.xml e data_extraction_rules.xml).
 */
final class PhotoStore {
    static final int PICK_PHOTO = 34;
    private static final int MAX_SIDE = 1600;
    private static final int THUMB_SIDE = 480;
    private static final int QUALITY = 85;
    private static final int MAX_TAKEN = 48;
    private static final Pattern NAME = Pattern.compile("foto-[0-9]{10,16}-[a-z0-9]{6}\\.jpg");
    private static final SecureRandom RANDOM = new SecureRandom();
    private final Activity activity;
    private final Supplier<WebView> web;
    private final BooleanSupplier trusted;
    private final AtomicBoolean picking = new AtomicBoolean(false);
    private final Map<String, String> ready = new ConcurrentHashMap<>();

    PhotoStore(Activity activity, Supplier<WebView> web, BooleanSupplier trusted) {
        this.activity = activity;
        this.web = web;
        this.trusted = trusted;
    }

    private boolean alive() { return !activity.isFinishing() && !activity.isDestroyed(); }

    private File folder() { return new File(activity.getFilesDir(), "photos"); }
    private File thumbs() { return new File(folder(), "thumbs"); }

    static boolean validName(String name) { return name != null && NAME.matcher(name).matches(); }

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

    // ---------- Escolher e importar ----------

    /** Abre o seletor de fotos. false se já há uma escolha em andamento ou a página não é do app. */
    @JavascriptInterface
    public boolean pick() {
        if (!trusted.getAsBoolean() || !picking.compareAndSet(false, true)) return false;
        activity.runOnUiThread(() -> {
            if (!alive()) { picking.set(false); return; }
            Intent intent;
            if (Build.VERSION.SDK_INT >= 33) {
                intent = new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*");
            } else {
                intent = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE)
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true);
            }
            try {
                activity.startActivityForResult(intent, PICK_PHOTO);
            } catch (android.content.ActivityNotFoundException missing) {
                picking.set(false);
                dispatch("gymphoto", detail("ok", false, "error", "Nenhum seletor de fotos disponível neste aparelho."));
            }
        });
        return true;
    }

    /** Chamado por MainActivity.onActivityResult. true se o pedido era deste módulo. */
    boolean onResult(int request, int result, Intent data) {
        if (request != PICK_PHOTO) return false;
        picking.set(false);
        Uri picked = result == Activity.RESULT_OK && data != null ? data.getData() : null;
        Uri source = picked != null && "content".equals(picked.getScheme()) ? picked : null; // só content://, nunca file://
        if (source == null) {
            dispatch("gymphoto", detail("ok", false, "cancelled", true));
            return true;
        }
        Background.file(() -> {
            String error = null;
            String name = null;
            try {
                name = importImage(source);
            } catch (OutOfMemoryError tooBig) {
                error = "A imagem é grande demais. Escolha outra.";
            } catch (IOException | RuntimeException failure) {
                error = "Não foi possível ler a imagem. Escolha outra foto.";
            }
            dispatch("gymphoto", error == null ? detail("ok", true, "file", name) : detail("ok", false, "error", error));
        });
        return true;
    }

    private String importImage(Uri source) throws IOException {
        Bitmap bitmap = decode(source, MAX_SIDE);
        if (bitmap == null) throw new IOException("imagem inválida");
        File dir = folder();
        File thumbDir = thumbs();
        if (!thumbDir.isDirectory() && !thumbDir.mkdirs()) throw new IOException("sem pasta");
        String name = "foto-" + System.currentTimeMillis() + "-" + randomTag() + ".jpg";
        File target = new File(dir, name);
        File thumb = new File(thumbDir, name);
        try {
            write(bitmap, target);
            Bitmap small = scaled(bitmap, THUMB_SIDE);
            write(small, thumb);
            if (small != bitmap) small.recycle();
        } catch (IOException | RuntimeException | OutOfMemoryError failure) {
            //noinspection ResultOfMethodCallIgnored
            target.delete();
            //noinspection ResultOfMethodCallIgnored
            thumb.delete();
            throw failure;
        } finally {
            bitmap.recycle();
        }
        return name;
    }

    private static String randomTag() {
        String letters = "abcdefghijklmnopqrstuvwxyz0123456789";
        StringBuilder out = new StringBuilder(6);
        for (int i = 0; i < 6; i++) out.append(letters.charAt(RANDOM.nextInt(letters.length())));
        return out.toString();
    }

    /** Decodifica já reduzida (nunca a imagem inteira na memória) e na orientação certa. */
    private Bitmap decode(Uri source, int maxSide) throws IOException {
        if (Build.VERSION.SDK_INT >= 28) {
            ImageDecoder.Source input = ImageDecoder.createSource(activity.getContentResolver(), source);
            Bitmap decoded = ImageDecoder.decodeBitmap(input, (decoder, info, src) -> {
                int w = info.getSize().getWidth(), h = info.getSize().getHeight();
                if (w <= 0 || h <= 0) throw new IllegalArgumentException("tamanho inválido");
                float scale = Math.min(1f, maxSide / (float) Math.max(w, h));
                decoder.setTargetSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            });
            return scaled(decoded, maxSide);
        }
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream stream = activity.getContentResolver().openInputStream(source)) {
            if (stream == null) throw new IOException("sem imagem");
            BitmapFactory.decodeStream(stream, null, bounds);
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("imagem inválida");
        BitmapFactory.Options options = new BitmapFactory.Options();
        int sample = 1;
        while (Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2;
        options.inSampleSize = sample;
        Bitmap decoded;
        try (InputStream stream = activity.getContentResolver().openInputStream(source)) {
            if (stream == null) throw new IOException("sem imagem");
            decoded = BitmapFactory.decodeStream(stream, null, options);
        }
        if (decoded == null) throw new IOException("imagem inválida");
        int degrees = 0;
        try (InputStream stream = activity.getContentResolver().openInputStream(source)) {
            if (stream != null) {
                int orientation = new android.media.ExifInterface(stream).getAttributeInt(
                    android.media.ExifInterface.TAG_ORIENTATION, android.media.ExifInterface.ORIENTATION_NORMAL);
                if (orientation == android.media.ExifInterface.ORIENTATION_ROTATE_90) degrees = 90;
                else if (orientation == android.media.ExifInterface.ORIENTATION_ROTATE_180) degrees = 180;
                else if (orientation == android.media.ExifInterface.ORIENTATION_ROTATE_270) degrees = 270;
            }
        } catch (IOException ignored) { }
        Bitmap sized = scaled(decoded, maxSide);
        if (sized != decoded) decoded.recycle();
        if (degrees == 0) return sized;
        Matrix turn = new Matrix();
        turn.postRotate(degrees);
        Bitmap rotated = Bitmap.createBitmap(sized, 0, 0, sized.getWidth(), sized.getHeight(), turn, true);
        if (rotated != sized) sized.recycle();
        return rotated;
    }

    private static Bitmap scaled(Bitmap bitmap, int maxSide) {
        int w = bitmap.getWidth(), h = bitmap.getHeight();
        if (Math.max(w, h) <= maxSide) return bitmap;
        float scale = maxSide / (float) Math.max(w, h);
        return Bitmap.createScaledBitmap(bitmap, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), true);
    }

    private static void write(Bitmap bitmap, File file) throws IOException {
        try (FileOutputStream out = new FileOutputStream(file)) {
            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, QUALITY, out)) throw new IOException("falha ao gravar");
        }
    }

    // ---------- Ler sob demanda ----------

    /**
     * Lê a miniatura (thumb = true) ou a imagem inteira em outra thread. Devolve um token; quando o texto fica
     * pronto, o evento "gymphotoread" { token, ok } avisa e a página busca com take(token).
     */
    @JavascriptInterface
    public String load(String name, boolean thumb) {
        if (!trusted.getAsBoolean() || !validName(name)) return "";
        String token = randomTag() + System.nanoTime();
        Background.file(() -> {
            File file = new File(thumb ? thumbs() : folder(), name);
            if (thumb && !file.isFile()) file = new File(folder(), name); // miniatura perdida: usa a imagem
            String encoded = null;
            if (file.isFile() && file.length() <= 6_000_000) {
                try (InputStream in = new java.io.FileInputStream(file)) {
                    ByteArrayOutputStream buffer = new ByteArrayOutputStream((int) file.length());
                    byte[] chunk = new byte[16384];
                    int read;
                    while ((read = in.read(chunk)) != -1) buffer.write(chunk, 0, read);
                    encoded = Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP);
                } catch (IOException ignored) { }
            }
            if (encoded != null) {
                if (ready.size() >= MAX_TAKEN) ready.clear(); // ninguém buscou: não acumula memória
                ready.put(token, encoded);
            }
            dispatch("gymphotoread", detail("token", token, "file", name, "ok", encoded != null));
        });
        return token;
    }

    /** Texto base64 (JPEG) de uma leitura pronta. Ler consome. */
    @JavascriptInterface
    public String take(String token) {
        if (!trusted.getAsBoolean() || token == null) return "";
        String value = ready.remove(token);
        return value == null ? "" : value;
    }

    // ---------- Apagar ----------

    @JavascriptInterface
    public boolean remove(String name) {
        if (!trusted.getAsBoolean() || !validName(name)) return false;
        File file = new File(folder(), name);
        File thumb = new File(thumbs(), name);
        boolean gone = !file.exists() || file.delete();
        //noinspection ResultOfMethodCallIgnored
        thumb.delete();
        return gone;
    }

    /** Nomes dos arquivos guardados (JSON), para a página achar fotos sem registro ou registros sem arquivo. */
    @JavascriptInterface
    public String list() {
        if (!trusted.getAsBoolean()) return "[]";
        org.json.JSONArray out = new org.json.JSONArray();
        String[] names = folder().list();
        if (names != null) for (String name : names) if (validName(name)) out.put(name);
        return out.toString();
    }
}
