// window.GymPhotos (PhotoStore.java): fotos de progresso no armazenamento interno do app.
// O WebView não lê arquivos; as imagens chegam como data URL sob demanda e ficam num cache pequeno em memória.
// No navegador (desenvolvimento), escolher abre um <input type=file> e a imagem fica só na memória da aba.

const native = () => (typeof window !== "undefined" ? window.GymPhotos : undefined);
export const photosAvailable = () => Boolean(native());

function call(method, ...args) {
  const target = native();
  if (!target || typeof target[method] !== "function") return undefined;
  try { return target[method](...args); } catch (error) { console.warn(`GymPhotos.${method}`, error); return undefined; }
}

const devImages = new Map(); // só no navegador: nome → data URL

// Abre o seletor de fotos do sistema. Resolve { file } | { cancelled: true } | { error }.
export function pickPhoto() {
  if (native()) {
    return new Promise((resolve) => {
      const done = (event) => {
        window.removeEventListener("gymphoto", done);
        const d = event.detail || {};
        if (d.ok && d.file) resolve({ file: d.file });
        else if (d.cancelled) resolve({ cancelled: true });
        else resolve({ error: d.error || "Não foi possível importar a foto." });
      };
      window.addEventListener("gymphoto", done);
      if (!call("pick")) { window.removeEventListener("gymphoto", done); resolve({ error: "Termine a escolha de foto que já está aberta." }); }
    });
  }
  return new Promise((resolve) => {
    if (typeof document === "undefined") { resolve({ error: "Fotos indisponíveis aqui." }); return; }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) { resolve({ cancelled: true }); return; }
      const reader = new FileReader();
      reader.onload = () => {
        const name = `foto-${Date.now()}-${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}.jpg`;
        devImages.set(name, String(reader.result));
        resolve({ file: name });
      };
      reader.onerror = () => resolve({ error: "Não foi possível ler a imagem." });
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

// Cache de data URLs (miniaturas e imagens inteiras), limitado para não pesar na memória do WebView.
const cache = new Map();
const MAX_CACHE = 40;
const remember = (key, value) => {
  cache.set(key, value);
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
};

// Fila: no máximo 3 leituras ao mesmo tempo.
let running = 0;
const queue = [];
function pump() {
  while (running < 3 && queue.length) {
    const job = queue.shift();
    running++;
    job().finally(() => { running--; pump(); });
  }
}

function readNative(file, thumb) {
  return new Promise((resolve) => {
    let token = "";
    const timer = setTimeout(() => { window.removeEventListener("gymphotoread", done); resolve(null); }, 15000);
    function done(event) {
      const d = event.detail || {};
      if (d.token !== token) return;
      clearTimeout(timer);
      window.removeEventListener("gymphotoread", done);
      if (!d.ok) { resolve(null); return; }
      const base64 = call("take", token);
      resolve(typeof base64 === "string" && base64 ? `data:image/jpeg;base64,${base64}` : null);
    }
    window.addEventListener("gymphotoread", done);
    token = call("load", file, Boolean(thumb)) || "";
    if (!token) { clearTimeout(timer); window.removeEventListener("gymphotoread", done); resolve(null); }
  });
}

// Data URL da miniatura (thumb = true) ou da imagem inteira; null se o arquivo não existe mais.
export function loadPhoto(file, thumb = true) {
  const key = `${thumb ? "t" : "f"}:${file}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (!native()) return Promise.resolve(devImages.get(file) || null);
  return new Promise((resolve) => {
    queue.push(() => readNative(file, thumb).then((url) => { if (url) remember(key, url); resolve(url); }));
    pump();
  });
}

export const cachedPhoto = (file, thumb = true) => cache.get(`${thumb ? "t" : "f"}:${file}`) || (!native() ? devImages.get(file) : undefined);

// Apaga o arquivo (e a miniatura). true se não existe mais.
export function deletePhotoFile(file) {
  cache.delete(`t:${file}`);
  cache.delete(`f:${file}`);
  if (!native()) { devImages.delete(file); return true; }
  return Boolean(call("remove", file));
}
