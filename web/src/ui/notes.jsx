import { open, workoutOpen } from "../app/router.js";
import { allExercises, exerciseName } from "../catalog/catalog.js";
import { normalize } from "../core/text.js";

// Notas com Markdown simples: **negrito**, listas com "- ", e [[Nome do exercício]] como link.
function findExercise(name) {
  const key = normalize(name);
  return allExercises().find((item) => normalize(exerciseName(item.id)) === key || normalize(item.name) === key);
}

function inline(text, keyBase) {
  const parts = [];
  const re = /\[\[([^\]]+)\]\]|\*\*([^*]+)\*\*/g;
  let last = 0, m, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) {
      const target = findExercise(m[1]);
      parts.push(target
        ? <a key={`${keyBase}-${i++}`} class="wl" href="#" onClick={(e) => { e.preventDefault(); workoutOpen.value = false; open("exercise", { id: target.id }); }}>{m[1]}</a>
        : <span key={`${keyBase}-${i++}`} class="wl unknown">{m[1]}</span>);
    } else parts.push(<strong key={`${keyBase}-${i++}`}>{m[2]}</strong>);
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function NoteText({ text }) {
  const lines = String(text || "").split("\n");
  return (
    <div class="text">
      {lines.map((line, i) => line.startsWith("- ")
        ? <div key={i}>• {inline(line.slice(2), i)}</div>
        : <div key={i}>{line ? inline(line, i) : " "}</div>)}
    </div>
  );
}
