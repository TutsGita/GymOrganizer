// Vídeo curto do exercício, guardado dentro do app: mudo, em repetição, toca sozinho e pausa ao toque.
// Sem vídeo (ou se ele falhar) mostra a foto; sem foto, o desenho do movimento; sem nada, não ocupa espaço.
import { useEffect, useRef, useState } from "preact/hooks";
import { catalogVersion, exerciseClip, exerciseDrawing, exercisePhoto } from "../catalog/catalog.js";
import { Icon } from "./icons.jsx";

const reducedMotion = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

function Player({ src, poster, name, onFail }) {
  const ref = useRef();
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = true; // sem isto o autoplay é recusado
    if (!reducedMotion()) Promise.resolve(video.play()).catch(() => {}); // recusado: fica o botão de tocar
  }, []);
  const toggle = () => { const v = ref.current; if (v.paused) Promise.resolve(v.play()).catch(() => {}); else v.pause(); };
  return (
    <button type="button" class="clip" onClick={toggle} aria-label={`${playing ? "Pausar" : "Tocar"} vídeo: ${name}`}>
      <video ref={ref} src={src} poster={poster || undefined} muted loop playsInline preload="auto" tabIndex={-1} aria-hidden="true"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={onFail} />
      {!playing && <span class="clip-play" aria-hidden="true"><Icon name="play" size={24} /></span>}
    </button>
  );
}

// Desenho: alterna o início e o fim do movimento; o toque pausa. Com movimento reduzido, o toque troca o quadro.
function Drawing({ frames, name }) {
  const still = reducedMotion();
  const [on, setOn] = useState(!still);
  const action = still ? (on ? "Ver o início do movimento" : "Ver o fim do movimento") : `${on ? "Pausar" : "Animar"} desenho`;
  return (
    <button type="button" class={`drawing-hero${on ? (still ? " end" : " playing") : ""}`} onClick={() => setOn(!on)} aria-label={`${action}: ${name}`}>
      {frames.map((src) => <img key={src} class="drawing" src={src} alt="" />)}
    </button>
  );
}

export function Clip({ id, name }) {
  catalogVersion.value;
  const [failed, setFailed] = useState(null);
  const src = exerciseClip(id), photo = exercisePhoto(id);
  if (src && failed !== src) return <Player key={src} src={src} poster={photo} name={name} onFail={() => setFailed(src)} />;
  if (photo) return <img class="hero-photo" src={photo} alt="" />;
  const frames = exerciseDrawing(id);
  return frames ? <Drawing key={id} frames={frames} name={name} /> : null;
}
