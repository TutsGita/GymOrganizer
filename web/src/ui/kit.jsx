import { useEffect, useState } from "preact/hooks";
import { Icon } from "./icons.jsx";
import { back, paletteOpen } from "../app/router.js";
import { exercisePhoto } from "../catalog/catalog.js";

export function TopBar({ title, root = false, action, search = true }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header class={`topbar${scrolled ? " scrolled" : ""}`}>
      {!root && <button class="iconbtn" type="button" aria-label="Voltar" onClick={back}><Icon name="back" /></button>}
      <div class="grow">{root ? <h1>{title}</h1> : <h1 class="page">{title}</h1>}</div>
      {action}
      {search && <button class="iconbtn" type="button" aria-label="Buscar" onClick={() => { paletteOpen.value = true; }}><Icon name="search" /></button>}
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

export function Tile({ icon, tone = "" }) {
  return <span class={`tile ${tone}`}><Icon name={icon} /></span>;
}

export function Thumb({ id }) {
  const src = exercisePhoto(id);
  return src ? <img class="thumb" src={src} alt="" loading="lazy" /> : <Tile icon="dumbbell" />;
}

export function Section({ label, end, children }) {
  return (
    <section class="section">
      {(label || end) && <div class="section-head"><div class="label">{label}</div>{end}</div>}
      {children}
    </section>
  );
}

export function Empty({ text, action }) {
  return <div class="empty"><p>{text}</p>{action}</div>;
}

export function Seg({ options, value, onChange, label }) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map(([key, text]) => <button type="button" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}

export function Switch({ checked, onChange, label }) {
  return <button type="button" role="switch" class="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function Chips({ options, value, onChange, label, scroll = false }) {
  return (
    <div class={`chips${scroll ? " scroll" : ""}`} role="group" aria-label={label}>
      {options.map(([key, text]) => <button type="button" class="chip" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}

export function Stats({ items }) {
  return <div class="stats">{items.map(([label, value]) => <div key={label}><span class="small muted">{label}</span><strong class="num">{value}</strong></div>)}</div>;
}
