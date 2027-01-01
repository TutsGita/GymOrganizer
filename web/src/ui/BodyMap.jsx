import { BODY_MAP_VIEWS } from "./body-map-data.js";
import { regionLevel } from "../domain/muscles.js";
import "./body-map.css";

const VIEWS = [
  { label: "Frente", viewBox: "0 0 35 93" },
  { label: "Costas", viewBox: "37 0 35 93" }
];

// Mapa corporal (frente e costas) colorido pelo nível de cada grupo muscular (0 a 4).
export function BodyMap({ levels, summary }) {
  return (
    <div class="body-map" role="img" aria-label={summary || "Mapa dos grupos musculares"}>
      {VIEWS.map((view, index) => (
        <figure key={view.label}>
          <svg viewBox={view.viewBox} aria-hidden="true">
            {BODY_MAP_VIEWS[index].map(([id, path]) => (
              <path key={id} d={path} data-region={id} data-level={regionLevel(id, levels)} />
            ))}
          </svg>
          <figcaption class="small">{view.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}
