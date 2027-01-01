// Página "Planilha (CSV)" (rota csv): exportar as sessões e importar treinos de outros apps.
// Importar: escolher arquivo -> mapear colunas -> associar exercícios ao catálogo -> pré-visualizar -> gravar
// (com uma cópia completa em `snapshots` antes, como na restauração de backup).
import { useEffect, useMemo, useState } from "preact/hooks";
import { Field, Row, Section, Switch, Tile, TopBar, fieldProps } from "../../ui/kit.jsx";
import { Icon } from "../../ui/icons.jsx";
import { back, toast } from "../../app/router.js";
import { activeProfileId, data, mySessions, put, snapshotNow } from "../../data/store.js";
import { allExercises, catalogState, exerciseName, getExercise, loadCatalog, setCustomExercises } from "../../catalog/catalog.js";
import { bridge, exportCsv } from "../../platform/bridge.js";
import { newId } from "../../core/ids.js";
import { plural, num0 } from "../../core/numbers.js";
import { localDate, shortDate } from "../../core/dates.js";
import { IMPORT_FIELDS, groupSessions, guessMapping, looksLikePounds, parseCsv, rowsToSets, sessionsToRows, suggestExercises, toCsv } from "../../domain/csv.js";
import "./import.css";

const MAX_ROWS = 50_000;
const NEW = "__new";
const REQUIRED = ["date", "exercise", "reps"];
const today = () => localDate(Date.now());

function ExportSection() {
  const sessions = mySessions.value;
  const run = () => {
    if (!sessions.length) { toast("Ainda não há treinos para exportar."); return; }
    const text = toCsv(sessionsToRows(sessions, { nameOf: (id) => exerciseName(id) }));
    if (!exportCsv(text, `gym-organizer-treinos-${today()}.csv`)) toast("Exportação indisponível neste aparelho.");
  };
  return (
    <Section label="Exportar">
      <div class="group">
        <Row lead={<Tile icon="download" tone="accent" />} title="Exportar treinos em CSV"
          meta={`${plural(sessions.length, "sessão", "sessões")} · data, treino, exercício, série, kg, reps, RPE e nota`} onClick={run} />
      </div>
    </Section>
  );
}

// Lista do catálogo para sugestão: nome em português, nome original e o id legível.
function catalogList() {
  return allExercises().map((item) => ({
    id: item.id, name: exerciseName(item.id),
    aliases: [item.name, item.oldName, item.originalName, String(item.id).replace(/_/g, " ")].filter(Boolean)
  }));
}

function MappingStep({ table, mapping, setMapping, pounds, setPounds, errors, onNext, onCancel }) {
  const header = table[0];
  return (
    <>
      <Section label="Colunas">
        <p class="small muted ib-help">{plural(table.length - 1, "linha", "linhas")} no arquivo. Diga qual coluna é cada informação; Data, Exercício e Repetições são obrigatórias.</p>
        <div class="ib-fields">
          {IMPORT_FIELDS.map(([field, label]) => {
            const id = `csv-${field}`;
            return (
              <Field key={field} id={id} label={REQUIRED.includes(field) ? label : `${label} (opcional)`} error={errors[field]}>
                <select class="field-in" {...fieldProps(id, errors[field])} value={mapping[field] === undefined ? "" : String(mapping[field])}
                  onChange={(e) => { const v = e.currentTarget.value; const next = { ...mapping }; if (v === "") delete next[field]; else next[field] = Number(v); setMapping(next); }}>
                  <option value="">Não usar</option>
                  {header.map((name, index) => <option key={index} value={String(index)}>{name?.trim() || `Coluna ${index + 1}`}</option>)}
                </select>
              </Field>
            );
          })}
        </div>
        <div class="group">
          <Row title="Carga em libras" meta="Converte para kg ao importar" end={<Switch checked={pounds} onChange={setPounds} label="Carga em libras" />} chevron={false} />
        </div>
      </Section>
      <div class="ib-actions">
        <button class="btn primary wide" type="button" onClick={onNext}>Associar exercícios</button>
        <button class="btn wide" type="button" onClick={onCancel}>Escolher outro arquivo</button>
      </div>
    </>
  );
}

function MatchStep({ names, choices, setChoices, suggestions, preview, onImport, onBack, busy }) {
  return (
    <>
      <Section label="Exercícios">
        <p class="small muted ib-help">Escolha o exercício do catálogo para cada nome do arquivo, ou crie um exercício próprio com o mesmo nome.</p>
        <div class="ib-fields">
          {names.map((name, index) => {
            const id = `csv-ex-${index}`;
            return (
              <Field key={name} id={id} label={name}>
                <select class="field-in" {...fieldProps(id)} value={choices[name]} onChange={(e) => setChoices({ ...choices, [name]: e.currentTarget.value })}>
                  {suggestions[name].map((s) => <option key={s.id} value={s.id}>{s.name}{s.score >= 0.99 ? "" : ` (${num0(s.score * 100)}% parecido)`}</option>)}
                  <option value={NEW}>Criar exercício próprio "{name}"</option>
                </select>
              </Field>
            );
          })}
        </div>
      </Section>
      <Section label="Pré-visualização">
        <div class="group">
          <Row lead={<Tile icon="calendar" tone="accent" />} title={plural(preview.sessions.length, "sessão nova", "sessões novas")}
            meta={preview.sessions.length ? `${shortDate(preview.first)} a ${shortDate(preview.last)} · ${plural(preview.sets, "série", "séries")}` : "Nada novo para importar"} chevron={false} />
          {(preview.skipped > 0 || preview.duplicates > 0) && (
            <Row lead={<Tile icon="info" />} title="Ficam de fora"
              meta={[preview.skipped && plural(preview.skipped, "linha sem data, exercício ou reps válidos", "linhas sem data, exercício ou reps válidos"),
                preview.duplicates && plural(preview.duplicates, "sessão que já existe", "sessões que já existem")].filter(Boolean).join(" · ")} chevron={false} />
          )}
        </div>
        <p class="small muted ib-help">Antes de gravar, o app guarda uma cópia completa dos seus dados.</p>
      </Section>
      <div class="ib-actions">
        <button class="btn primary wide" type="button" disabled={busy || !preview.sessions.length} onClick={onImport}>
          <Icon name="check" /> {preview.sessions.length ? `Importar ${plural(preview.sessions.length, "sessão", "sessões")}` : "Nada para importar"}
        </button>
        <button class="btn wide" type="button" onClick={onBack}>Voltar às colunas</button>
      </div>
    </>
  );
}

export function CsvPage() {
  const [table, setTable] = useState(null);          // [header, ...linhas]
  const [mapping, setMapping] = useState({});
  const [pounds, setPounds] = useState(false);
  const [errors, setErrors] = useState({});
  const [step, setStep] = useState("pick");          // pick | map | match
  const [choices, setChoices] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadCatalog(data.value?.customExercises || []).catch(() => {}); }, []);

  const parsed = useMemo(() => (table && step === "match" ? rowsToSets(table.slice(1), mapping, { pounds }) : null), [table, mapping, pounds, step]);
  const names = useMemo(() => (parsed ? [...new Set(parsed.sets.map((s) => s.exercise))] : []), [parsed]);
  const suggestions = useMemo(() => {
    if (!names.length || catalogState.value === "loading" || catalogState.value === "idle") return {};
    // Sem catálogo (erro ao carregar), cada nome vira exercício próprio.
    const list = catalogState.value === "ready" ? catalogList() : [];
    return Object.fromEntries(names.map((name) => [name, suggestExercises(name, list)]));
  }, [names, catalogState.value]);

  // Escolha inicial: a melhor sugestão se for bem parecida; senão, exercício próprio.
  useEffect(() => {
    if (!names.length || !Object.keys(suggestions).length) return;
    setChoices((current) => Object.fromEntries(names.map((name) => {
      const best = suggestions[name]?.[0];
      return [name, current[name] ?? (best && best.score >= 0.6 ? best.id : NEW)];
    })));
  }, [suggestions]);

  const preview = useMemo(() => {
    if (!parsed) return { sessions: [], sets: 0, skipped: 0, duplicates: 0 };
    // Compara por minuto: o CSV (inclusive o exportado por este app) não traz segundos.
    const keyOf = (s) => `${Math.floor((s.started ?? 0) / 60000)}|${s.name}`;
    const existing = new Set(mySessions.value.map(keyOf));
    const all = groupSessions(parsed.sets);
    const sessions = all.filter((s) => !existing.has(keyOf(s)));
    return {
      sessions, skipped: parsed.skipped, duplicates: all.length - sessions.length,
      sets: sessions.reduce((n, s) => n + s.records.reduce((m, r) => m + r.sets.length, 0), 0),
      first: sessions[0]?.started, last: sessions.at(-1)?.started
    };
  }, [parsed]);

  const pick = () => bridge.pickText((text, error) => {
    if (error || typeof text !== "string") { toast(error || "Não foi possível ler o arquivo."); return; }
    const rows = parseCsv(text);
    if (rows.length < 2) { toast("O arquivo não tem linhas de treino."); return; }
    if (rows.length > MAX_ROWS + 1) { toast(`O arquivo tem mais de ${num0(MAX_ROWS)} linhas. Divida em partes.`); return; }
    const guess = guessMapping(rows[0]);
    setTable(rows);
    setMapping(guess);
    setPounds(looksLikePounds(rows[0], guess));
    setErrors({});
    setChoices({});
    setStep("map");
  });

  const toMatch = () => {
    const missing = Object.fromEntries(REQUIRED.filter((f) => mapping[f] === undefined).map((f) => [f, "Escolha a coluna."]));
    setErrors(missing);
    if (Object.keys(missing).length) { document.getElementById(`csv-${Object.keys(missing)[0]}`)?.focus(); return; }
    setStep("match");
  };

  const runImport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await snapshotNow("antes de importar CSV");
      const created = {};
      const customs = [];
      for (const name of names) {
        if ((choices[name] ?? NEW) !== NEW && getExercise(choices[name])) continue;
        const list = data.value.customExercises || [];
        const item = { id: newId("custom"), name, equipment: "", primaryMuscles: [], secondaryMuscles: [], instructions: [], images: [], custom: true, order: list.length };
        await put("customExercises", item);
        customs.push(item);
        created[name] = item.id;
      }
      if (customs.length) setCustomExercises(customs);
      const profileId = activeProfileId.value;
      for (const s of preview.sessions) {
        const records = s.records.map((r) => {
          const id = created[r.name] || choices[r.name];
          return {
            id, name: exerciseName(id, r.name), method: "normal", note: "", primaryMuscles: getExercise(id)?.primaryMuscles || [],
            sets: r.sets.map((entry, index) => {
              const set = { number: index + 1, weight: entry.weight, reps: entry.reps };
              if (entry.rpe !== undefined) set.rpe = entry.rpe;
              if (entry.note) set.note = entry.note;
              return set;
            })
          };
        });
        const total = records.reduce((n, r) => n + r.sets.length, 0);
        await put("sessions", {
          id: newId("sessao"), name: s.name, profileId, started: s.started, ended: s.started, seconds: 0, program: null,
          sets: total, exercises: records.length, total, exerciseTotal: records.length, records, order: -s.started, importedFrom: "csv"
        });
      }
      toast(`${plural(preview.sessions.length, "sessão importada", "sessões importadas")}`);
      back();
    } catch (error) {
      console.warn("importar CSV", error);
      toast("Não foi possível importar. Seus dados anteriores estão na cópia de segurança.");
      setBusy(false);
    }
  };

  return (
    <div class="view">
      <TopBar title="Planilha (CSV)" search={false} />
      {step === "pick" && (
        <>
          <ExportSection />
          <Section label="Importar">
            <p class="small muted ib-help">Traga o histórico de outro app ou de uma planilha. Aceita separador ";" ou ",", decimal com vírgula e uma linha por série.</p>
            <div class="group">
              <Row lead={<Tile icon="folder" tone="accent" />} title="Escolher arquivo CSV" meta="Você confere tudo antes de gravar" onClick={pick} />
            </div>
          </Section>
        </>
      )}
      {step === "map" && table && (
        <MappingStep table={table} mapping={mapping} setMapping={(m) => { setMapping(m); setErrors({}); }} pounds={pounds} setPounds={setPounds}
          errors={errors} onNext={toMatch} onCancel={() => { setTable(null); setStep("pick"); }} />
      )}
      {step === "match" && (!Object.keys(suggestions).length && names.length
        ? <p class="muted" aria-busy="true">Carregando o catálogo de exercícios…</p>
        : names.length
          ? <MatchStep names={names} choices={choices} setChoices={setChoices} suggestions={suggestions} preview={preview} busy={busy} onImport={runImport} onBack={() => setStep("map")} />
          : (
            <div class="ib-actions">
              <p class="muted">Nenhuma linha válida com essas colunas. Confira o mapeamento.</p>
              <button class="btn wide" type="button" onClick={() => setStep("map")}>Voltar às colunas</button>
            </div>
          ))}
    </div>
  );
}
