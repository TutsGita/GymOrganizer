import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// A saída vai para app/build/generated/web/ (ver docs/arquitetura.md, tarefa 1.1).
// O Gradle ainda não consome esta pasta: o APK continua usando app/src/main/assets/.
export default defineConfig({
  plugins: [preact()],
  base: "./",
  build: {
    outDir: "../app/build/generated/web",
    emptyOutDir: true,
    target: "es2020"
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{js,jsx}"]
  }
});
