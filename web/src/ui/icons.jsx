// Ícones de linha, grade de 24 px, traço 1,75 (estilo Lucide). Mesmo desenho do protótipo em design/.
const P = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-6h4v6" /></>,
  dumbbell: <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 20.5c1.5-3.8 4.5-5.5 8-5.5s6.5 1.7 8 5.5" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  back: <path d="m15 5-7 7 7 7" />, right: <path d="m9 5 7 7-7 7" />, down: <path d="m5 9 7 7 7-7" />, up: <path d="m5 15 7-7 7 7" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />, plus: <path d="M12 5v14M5 12h14" />, x: <path d="M6 6l12 12M18 6 6 18" />,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  play: <path d="M7 4.5v15l12-7.5z" />,
  trophy: <><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20.5h7M10 17h4v3.5h-4z" /></>,
  timer: <><circle cx="12" cy="13.5" r="7" /><path d="M12 10v3.5l2 2M10 3h4" /></>,
  scale: <><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M8 9a5 5 0 0 1 8 0l-3 2.5" /></>,
  drop: <path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z" />,
  note: <><path d="M6 3.5h9l3.5 3.5v13.5H6z" /><path d="M9 11h6M9 15h6M9 7h3" /></>,
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />, edit: <path d="M14.5 5.5 18.5 9.5 8.5 19.5H4.5v-4z" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V4.5H4.5V16H8" /></>,
  folder: <path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  flame: <path d="M12 21a6 6 0 0 0 6-6c0-4-3-6-4-9-1 2-2 3-3.5 3.5C9 8 8.5 6.5 9 5c-2.5 2-3 6-3 10a6 6 0 0 0 6 6z" />,
  swap: <path d="M7 4 3.5 7.5 7 11M3.5 7.5h13M17 13l3.5 3.5L17 20M20.5 16.5h-13" />,
  min: <path d="m6 9 6 6 6-6" />,
  video: <><rect x="3.5" y="6" width="12.5" height="12" rx="2" /><path d="m16 10.5 4.5-3v9l-4.5-3" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  download: <path d="M12 4v11M7 10.5l5 5 5-5M4.5 19.5h15" />, upload: <path d="M12 16V5M7 9.5l5-5 5 5M4.5 19.5h15" />,
  run: <><circle cx="14" cy="4.5" r="1.8" /><path d="M8 21l3-6 3 2v4M6 12l3-3.5 4 1.5 2.5 3.5H19" /></>,
  food: <path d="M7 3v8a2 2 0 0 0 2 2v8M7 3v5M11 3v5M17 3c-2 2-2.5 5-2.5 8H18V21" />,
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  refresh: <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" />,
  layers: <path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8zM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
};

export function Icon({ name, size = 20, class: cls = "" }) {
  return <svg class={`ic ${cls}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{P[name]}</svg>;
}
