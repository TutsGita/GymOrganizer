import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// A interface nova é gerada em app/src/main/assets/ui/ e entra no APK como está (o Gradle não precisa de Node).
// A WebView abre file:///android_asset/ui/index.html. Em file://, scripts type="module" são bloqueados,
// então o pacote sai como um único script clássico (IIFE) e o HTML é ajustado no fim do build.
// Rode `npm run build` e faça commit da pasta ui/ junto com as mudanças em web/.
function classicScript() {
  return {
    name: "classic-script",
    enforce: "post",
    transformIndexHtml: {
      order: "post",
      handler: (html) => html.replace(/<script type="module" crossorigin src=/g, "<script defer src=").replace(/ crossorigin/g, "")
    }
  };
}

export default defineConfig(({ command }) => ({
  plugins: [preact(), classicScript()],
  base: "./",
  // No `npm run dev`, a pasta de assets do app fica na raiz (catálogo, fotos e a interface anterior).
  publicDir: command === "serve" ? "../app/src/main/assets" : false,
  build: {
    outDir: "../app/src/main/assets/ui",
    emptyOutDir: true,
    target: "es2020",
    modulePreload: false,
    cssCodeSplit: false,
    assetsDir: "assets",
    rollupOptions: {
      output: { format: "iife", entryFileNames: "assets/app.js", assetFileNames: "assets/[name][extname]" }
    }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{js,jsx}"]
  }
}));
