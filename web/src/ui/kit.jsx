import { useEffect, useState } from "preact/hooks";
import { Icon } from "./icons.jsx";
import { back, open, paletteOpen } from "../app/router.js";
import { activeProfile } from "../data/store.js";
import { catalogVersion, exerciseClip, exerciseDrawing, exercisePhoto, getExercise } from "../catalog/catalog.js";
import { MuscleThumb } from "./MuscleThumb.jsx";

// Avatar no topo das abas: abre o Perfil (trocar de perfil, ajustes, backup).
function Avatar() {
  const name = activeProfile.value?.name?.trim();
  return <button class="avatar" type="button" aria-label={name ? `Perfil: ${name}` : "Perfil"} onClick={() => open("profile")}><span aria-hidden="true">{name ? [...name][0].toUpperCase() : <Icon name="user" />}</span></button>;
}

export function TopBar({ title, root = false, action, search = true }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header class={`topbar${scrolled ? " scrolled" : ""}${root ? " root" : ""}`}>
      {!root && <button class="iconbtn" type="button" aria-label="Voltar" onClick={back}><Icon name="back" /></button>}
      <div class="grow">{root ? <h1>{title}</h1> : <h1 class="page">{title}</h1>}</div>
      {action}
      {search && <button class="iconbtn" type="button" aria-label="Buscar" onClick={() => { paletteOpen.value = true; }}><Icon name="search" /></button>}
      {root && <Avatar />}
    </header>
  );
}

export function Row({ lead, title, meta, end, onClick, chevron = Boolean(onClick), class: cls = "", label }) {
  const body = (
    <>
      {lead}
      <div class="body"><h3>{title}</h3>{meta && <div class="small muted">{meta}</div>}</div>
      {end !== undefined && <div class="end">{end}</div>}
      {chevron && <Icon name="right" class="chev" />}
    </>
  );
  return onClick
    ? <button type="button" class={`row ${cls}`} onClick={onClick} aria-label={label}>{body}</button>
    : <div class={`row ${cls}`}>{body}</div>;
}

// tone: "" (neutro), "accent" (treino), "health" (saúde), "record" (recorde).
export function Tile({ icon, tone = "" }) {
  return <span class={`tile ${tone}`}><Icon name={icon} /></span>;
}

// Foto, desenho do movimento, músculo trabalhado ou, sem nada disso, o haltere.
function thumbImage(id) {
  const photo = exercisePhoto(id);
  if (photo) return <img class="thumb" src={photo} alt="" loading="lazy" />;
  const drawing = exerciseDrawing(id);
  if (drawing) return <img class="thumb drawing" src={drawing[0]} alt="" loading="lazy" />;
  return <MuscleThumb muscles={getExercise(id)?.primaryMuscles} fallback={<Tile icon="dumbbell" />} />;
}

// `clip`: marca com um triângulo a miniatura de quem tem vídeo no app.
export function Thumb({ id, clip = false }) {
  catalogVersion.value; // a foto chega depois do catálogo
  const image = thumbImage(id);
  return clip && exerciseClip(id) ? <span class="thumb-clip">{image}<Icon name="play" size={12} /></span> : image;
}

export function Section({ label, end, children, id }) {
  return (
    <section class="section" aria-labelledby={label && id ? id : undefined}>
      {(label || end) && <div class="section-head"><h2 class="label" id={id}>{label}</h2>{end}</div>}
      {children}
    </section>
  );
}

// Grade 4×4 da marca: blocos discretos e uma anilha redonda na posição da barra do G (linha 3, coluna 3).
// tone "accent" (azul) para treino, "health" (verde-água) para saúde.
export function GridMark({ tone = "accent", size = 32, busy = false }) {
  const cells = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const x = c * 11.6, y = r * 11.6;
      if (r === 2 && c === 2) cells.push(<circle key="anilha" class="mark-ring" cx={x + 4.6} cy={y + 4.6} r="4.9" />);
      else cells.push(<rect key={`${r}${c}`} class="mark-cell" style={busy ? `animation-delay:${(r * 4 + c) * 60}ms` : undefined} x={x} y={y} width="9.2" height="9.2" rx="2" />);
    }
  }
  return <svg class={`gridmark ${tone}${busy ? " busy" : ""}`} width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">{cells}</svg>;
}

// Estado vazio: o que vai aqui, por que vale preencher e uma ação. `text` sozinho continua aceito.
export function Empty({ title, text, action, tone = "accent", mark = true }) {
  return (
    <div class="empty">
      {mark && <GridMark tone={tone} />}
      {title && <h2>{title}</h2>}
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Seg({ options, value, onChange, label, labelledby }) {
  return (
    <div class="seg" role="group" aria-label={labelledby ? undefined : label} aria-labelledby={labelledby}>
      {options.map(([key, text]) => <button type="button" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}

export function Switch({ checked, onChange, label, tone = "" }) {
  return <button type="button" role="switch" class={`switch ${tone}`} aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function Chips({ options, value, onChange, label, scroll = false, labelledby, children }) {
  return (
    <div class={`chips${scroll ? " scroll" : ""}`} role="group" aria-label={labelledby ? undefined : label} aria-labelledby={labelledby}>
      {children}
      {options.map(([key, text]) => <button type="button" class="chip" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}

export function Stats({ items }) {
  return <div class="stats">{items.map(([label, value, note]) => <div key={label}><span class="small muted">{label}</span><strong class="num">{value}</strong>{note && <span class="small muted">{note}</span>}</div>)}</div>;
}

// Campo com rótulo visível, ajuda e erro no mesmo lugar (o erro substitui a ajuda).
// O controle recebe as ligações com fieldProps(id, error).
export function Field({ id, label, hint, error, children, as = "div" }) {
  const Tag = as;
  return (
    <Tag class={`field${error ? " invalid" : ""}`}>
      {as === "fieldset" ? <legend class="field-label" id={`${id}-label`}>{label}</legend> : <label class="field-label" for={id} id={`${id}-label`}>{label}</label>}
      {children}
      {(error || hint) && <p class={`field-msg${error ? " error" : ""}`} id={`${id}-msg`} role={error ? "alert" : undefined}>{error ? <><Icon name="alert" size={16} /> {error}</> : hint}</p>}
    </Tag>
  );
}
export const fieldProps = (id, error, hint) => ({
  id,
  "aria-invalid": error ? "true" : undefined,
  "aria-describedby": error || hint ? `${id}-msg` : undefined
});

// Número com − e + (despertares, intervalo). Alvos de 44 px.
export function Stepper({ id, value, onChange, min = 0, max = 99, label, unit }) {
  const n = Number(value) || 0;
  const set = (v) => onChange(Math.max(min, Math.min(max, v)));
  return (
    <div class="stepper" role="group" aria-labelledby={`${id}-label`}>
      <button type="button" class="iconbtn" aria-label={`Menos ${label}`} disabled={n <= min} onClick={() => set(n - 1)}><Icon name="minus" /></button>
      <output id={id} class="num" aria-live="polite">{n}{unit ? <span class="small muted"> {unit}</span> : null}</output>
      <button type="button" class="iconbtn" aria-label={`Mais ${label}`} disabled={n >= max} onClick={() => set(n + 1)}><Icon name="plus" /></button>
    </div>
  );
}
