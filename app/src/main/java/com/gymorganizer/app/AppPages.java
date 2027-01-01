package com.gymorganizer.app;

import java.util.Locale;

/** Decide se uma URL é uma página do próprio app (assets), a única que pode usar as pontes JavaScript. */
final class AppPages {
    static final String PREFIX = "file:///android_asset/";

    private AppPages() { }

    static boolean isAppPage(String url) {
        if (url == null || !url.startsWith(PREFIX)) return false;
        String path = url.substring(PREFIX.length());
        String lower = path.toLowerCase(Locale.ROOT);
        // Sem subir de pasta (nem codificado) e sem barra invertida.
        return !path.contains("..") && !lower.contains("%2e") && !lower.contains("%2f") && !lower.contains("%5c")
            && path.indexOf((char) 92) < 0;
    }
}
