package com.gymorganizer.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Entrega a outro app (só com a permissão temporária do Intent de compartilhar) as fichas exportadas em
 * cache/shared/. Não exportado, só leitura, sem caminhos: aceita exatamente content://<pacote>.files/shared/<nome>
 * com nome terminado em .gymplan.json e confere que o arquivo está dentro da pasta. Sem AndroidX (FileProvider).
 */
public final class SharedFileProvider extends ContentProvider {
    static final String DIR = "shared";
    private static final Pattern NAME = Pattern.compile("[\\p{L}\\p{N} ._-]{1,80}\\.gymplan\\.json");

    static String authority(android.content.Context c) { return c.getPackageName() + ".files"; }

    static File folder(android.content.Context c) { return new File(c.getCacheDir(), DIR); }

    static Uri uriFor(android.content.Context c, String name) {
        return new Uri.Builder().scheme("content").authority(authority(c)).appendPath(DIR).appendPath(name).build();
    }

    @Override
    public boolean onCreate() { return true; }

    private File fileFor(Uri uri) throws FileNotFoundException {
        if (getContext() == null) throw new FileNotFoundException();
        List<String> segments = uri.getPathSegments();
        if (segments.size() != 2 || !DIR.equals(segments.get(0)) || !NAME.matcher(segments.get(1)).matches()
                || segments.get(1).contains("..")) {
            throw new FileNotFoundException();
        }
        File dir = folder(getContext());
        File file = new File(dir, segments.get(1));
        try {
            if (!file.getCanonicalFile().getParentFile().equals(dir.getCanonicalFile())) throw new FileNotFoundException();
        } catch (IOException error) {
            throw new FileNotFoundException();
        }
        if (!file.isFile()) throw new FileNotFoundException();
        return file;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new SecurityException("Somente leitura");
        return ParcelFileDescriptor.open(fileFor(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        File file;
        try { file = fileFor(uri); } catch (FileNotFoundException missing) { return null; }
        String[] columns = projection == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
        MatrixCursor cursor = new MatrixCursor(columns, 1);
        Object[] row = new Object[columns.length];
        for (int i = 0; i < columns.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) row[i] = file.getName();
            else if (OpenableColumns.SIZE.equals(columns[i])) row[i] = file.length();
        }
        cursor.addRow(row);
        return cursor;
    }

    @Override
    public String getType(Uri uri) { return "application/json"; }

    @Override
    public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) { return 0; }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { return 0; }
}
