// Miniatura de quem não tem foto nem desenho: o pedaço do corpo com o músculo trabalhado aceso.
import { muscleFocus } from "../domain/muscles.js";
import { BODY_MAP_VIEWS } from "./body-map-data.js";

// Listas longas repetem os mesmos músculos: cada recorte é montado uma vez, em dois traçados.
const cache = new Map();

function artFor(muscles) {
  const key = muscles.join();
  if (!cache.has(key)) {
    const focus = muscleFocus(muscles);
    if (!focus) return null;
    const paths = (on) => BODY_MAP_VIEWS[focus.view].filter(([region]) => focus.isOn(region) === on).map(([, path]) => path).join(" ");
    cache.set(key, { viewBox: focus.viewBox, body: paths(false), lit: paths(true) });
  }
  return cache.get(key);
}

export function MuscleThumb({ muscles = [], fallback = null }) {
  const art = artFor(muscles);
  if (!art) return fallback;
  return <svg class="thumb muscle-thumb" viewBox={art.viewBox} aria-hidden="true"><path d={art.body} /><path class="lit" d={art.lit} /></svg>;
}
