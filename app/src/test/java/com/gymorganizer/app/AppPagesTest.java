package com.gymorganizer.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class AppPagesTest {
    @Test
    public void aceitaPaginasDoApp() {
        assertTrue(AppPages.isAppPage("file:///android_asset/ui/index.html"));
        assertTrue(AppPages.isAppPage("file:///android_asset/ui/index.html#/home"));
    }

    @Test
    public void recusaOutrosEsquemasEHosts() {
        assertFalse(AppPages.isAppPage(null));
        assertFalse(AppPages.isAppPage(""));
        assertFalse(AppPages.isAppPage("https://exemplo.com/"));
        assertFalse(AppPages.isAppPage("file:///sdcard/Download/x.html"));
        assertFalse(AppPages.isAppPage("content://com.exemplo/arquivo.html"));
        assertFalse(AppPages.isAppPage("file:///android_asset"));
    }

    @Test
    public void recusaSubirDePasta() {
        assertFalse(AppPages.isAppPage("file:///android_asset/../sdcard/x.html"));
        assertFalse(AppPages.isAppPage("file:///android_asset/ui/%2e%2e/%2E%2e/x.html"));
        assertFalse(AppPages.isAppPage("file:///android_asset/ui/..%2fx.html"));
        assertFalse(AppPages.isAppPage("file:///android_asset/ui" + (char) 92 + ".." + (char) 92 + "x.html"));
    }
}
