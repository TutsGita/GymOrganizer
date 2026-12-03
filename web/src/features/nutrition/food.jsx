// Página "food": adicionar alimento (busca TACO, código de barras via Open Food Facts, cadastro pelo rótulo)
// e editar um alimento do diário. Params: { day, meal?, id? }.
import { useEffect, useRef, useState } from "preact/hooks";
import { myWellness } from "../../data/store.js";
import { back, toast } from "../../app/router.js";
import { localDateOf } from "../../domain/calendar.js";
import * as N from "../../domain/nutrition.js";
import { num0, num1 } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Chips, Empty, Field, Section, Seg, TopBar, fieldProps } from "../../ui/kit.jsx";
import { deleteFood, saveFood } from "./actions.js";
import { hasWellness, loadTacoIndex, wellnessRequest } from "./wellness-bridge.js";
import { dayTitle, useGoals } from "./screen.jsx";
import "./nutrition.css";

// Ícone de leitura de código (mesma grade de 24 px e traço do kit).
function ScanIcon() {
  return (
    <svg class="ic" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 9v6M11 9v6M14 9v6M17 9v6" />
    </svg>
  );
}

const MEAL_OPTIONS = N.MEALS;

export function FoodPage({ day: givenDay, meal: givenMeal, id }) {
  const today = localDateOf(Date.now());
  const day = givenDay || today;
  const existing = id ? N.foodsOn(myWellness.value, day).find((f) => f.id === id) : null;
  const defaultMeal = givenMeal || N.mealForHour(new Date().getHours());
  const [draft, setDraft] = useState(() => (existing ? N.foodForm(existing, existing.meal || "other") : null));

  if (id && !existing) {
    return <div class="view"><TopBar title="Alimento" search={false} /><Empty tone="health" title="Alimento não encontrado" text="Ele foi removido do diário ou pertence a outro perfil." /></div>;
  }
  if (draft) return <FoodForm day={day} today={today} existing={existing} draft={draft} onChange={setDraft} onReset={existing ? null : () => setDraft(null)} />;
  return <FoodFinder day={day} today={today} onPick={(food) => setDraft(N.foodForm(food, defaultMeal))} />;
}

function FoodFinder({ day, today, onPick }) {
  const native = hasWellness();
  const [query, setQuery] = useState("");
  const [state, setState] = useState({ status: "idle", results: [], error: "" });
  const [code, setCode] = useState("");
  const [codeShown, setCodeShown] = useState(false);
  const [busy, setBusy] = useState("");
  const latest = useRef(0);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const codeError = codeShown && !N.validBarcode(code) ? "Use 8, 12, 13 ou 14 dígitos." : null;

  useEffect(() => {
    const ask = ++latest.current;
    if (query.trim().length < 2) { setState({ status: "idle", results: [], error: "" }); return undefined; }
    if (!native) { setState({ status: "error", results: [], error: "A busca na TACO funciona no app Android. Cadastre pelo rótulo." }); return undefined; }
    const timer = setTimeout(async () => {
      setState((s) => ({ ...s, status: "loading" }));
      try {
        const index = await loadTacoIndex();
        if (ask === latest.current && alive.current) setState({ status: "done", results: N.searchIndex(index, query), error: "" });
      } catch (error) {
        if (ask === latest.current && alive.current) setState({ status: "error", results: [], error: error.message });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const lookup = async (operation, argument, label) => {
    setBusy(label);
    try {
      const food = await wellnessRequest(operation, argument);
      if (!alive.current) return;
      if (!food) { onPick({ barcode: operation === "product" ? argument : "", source: "Rótulo / manual" }); toast("Produto não encontrado. Preencha pelo rótulo."); }
      else onPick(food);
    } catch (error) { if (alive.current) toast(error.message); }
    finally { if (alive.current) setBusy(""); }
  };

  const scan = async () => {
    setBusy("scan");
    try {
      const read = await wellnessRequest("barcode");
      if (!alive.current) return;
      setBusy("");
      if (read) { setCode(String(read)); await lookup("product", String(read), "product"); }
    } catch (error) { if (alive.current) { setBusy(""); toast(error.message); } }
  };

  const searchCode = (event) => {
    event.preventDefault();
    if (!N.validBarcode(code)) { setCodeShown(true); document.getElementById("food-code")?.focus(); return; }
    if (!native) { toast("A consulta funciona no app Android."); return; }
    lookup("product", code.trim(), "product");
  };

  return (
    <div class="view">
      <TopBar title={day === today ? "Adicionar alimento" : `Adicionar · ${dayTitle(day, today)}`} search={false} />

      <Section id="food-search-title" label="Buscar na TACO">
        <Field id="food-search" label="Alimento" hint="Tabela brasileira de alimentos. Ex.: arroz integral, banana prata.">
          <input class="field-in" type="search" autocomplete="off" enterkeyhint="search" placeholder="Ex.: arroz integral"
            {...fieldProps("food-search", null, true)} value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
        </Field>
        <div aria-live="polite">
          {state.status === "loading" && <p class="small muted food-status">Consultando a TACO…</p>}
          {state.status === "error" && <p class="small muted food-status">{state.error}</p>}
          {state.status === "done" && !state.results.length && <p class="small muted food-status">Nada encontrado para “{query.trim()}”. Tente outra palavra ou cadastre pelo rótulo.</p>}
        </div>
        {state.results.length > 0 && (
          <ul class="group" role="list" aria-label="Resultados da TACO">
            {state.results.map((r) => (
              <li key={r.id}>
                <button type="button" class="row" disabled={Boolean(busy)} aria-busy={busy === `taco-${r.id}` ? "true" : undefined} onClick={() => lookup("taco-food", r.id, `taco-${r.id}`)}>
                  <span class="body"><h3 class="wrap">{r.label}</h3>{busy === `taco-${r.id}` && <span class="small muted">Carregando…</span>}</span>
                  <Icon name="right" class="chev" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <form class="section" noValidate onSubmit={searchCode} aria-labelledby="food-code-title">
        <h2 class="label section-head" id="food-code-title">Produto embalado</h2>
        <div class="card">
          <button type="button" class="btn health wide" onClick={scan} disabled={!native || Boolean(busy)} aria-busy={busy === "scan" ? "true" : undefined}>
            <ScanIcon /> {busy === "scan" ? "Abrindo a câmera…" : "Ler código de barras"}
          </button>
          <Field id="food-code" label="Ou digite o código" error={codeError} hint={native ? "Os números abaixo das barras." : "A leitura e a consulta funcionam no app Android."}>
            <div class="inline-field">
              <input class="field-in num" type="text" inputmode="numeric" maxLength={14} placeholder="Ex.: 7891000100103"
                {...fieldProps("food-code", codeError, true)} value={code}
                onInput={(e) => { setCode(e.currentTarget.value.replace(/\D/g, "")); setCodeShown(false); }} onBlur={() => code && setCodeShown(true)} />
              <button class="btn" type="submit" disabled={Boolean(busy)} aria-busy={busy === "product" ? "true" : undefined}>{busy === "product" ? "Buscando…" : "Buscar"}</button>
            </div>
          </Field>
          <p class="small faint">Dados do Open Food Facts. Confira com o rótulo.</p>
        </div>
      </form>

      <Section id="food-manual-title" label="Sem internet ou sem resultado">
        <button type="button" class="btn wide" onClick={() => onPick({ source: "Rótulo / manual" })}><Icon name="note" /> Cadastrar pelo rótulo</button>
      </Section>
    </div>
  );
}

const FIELD_ORDER = ["name", "portion", ...N.NUTRIENTS.map(([k]) => k)];

function FoodForm({ day, today, existing, draft, onChange, onReset }) {
  const [shown, setShown] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const { goals } = useGoals();
  const { errors } = N.validateFood(draft);
  const err = (f) => (shown.has(f) ? errors[f] : undefined);
  const set = (field, value) => {
    onChange({ ...draft, [field]: value });
    setShown((s) => { const n = new Set(s); n.delete(field); return n; });
  };
  const show = (f) => setShown((s) => new Set(s).add(f));
  const check = N.validateFood(draft);
  const preview = check.valid ? check.food : null;
  const kcal = preview ? N.amountOf(preview, "energy") : null;
  const protein = preview ? N.amountOf(preview, "protein") : null;

  const submit = async (event) => {
    event.preventDefault();
    const result = N.validateFood(draft);
    if (!result.valid) {
      setShown(new Set(Object.keys(result.errors)));
      const first = FIELD_ORDER.find((f) => result.errors[f]);
      const el = document.getElementById(`food-${first}`);
      el?.focus?.(); el?.scrollIntoView?.({ block: "center" });
      return;
    }
    setSaving(true);
    try {
      const food = { ...(existing || {}), ...result.food, id: existing?.id };
      if (!result.food.meal) delete food.meal;
      await saveFood(day, food, goals.kcal);
      back();
      toast(existing ? `${food.name} atualizado` : `${food.name} no diário`);
    } catch (error) { setSaving(false); toast("Não foi possível salvar: " + (error?.message || error)); }
  };

  const remove = async () => {
    const result = await deleteFood(day, existing.id);
    back();
    if (result) toast(`${existing.name} removido`, result.undo);
  };

  const per = draft.unit === "mL" ? "100 mL" : "100 g";

  return (
    <div class="view">
      <TopBar title={existing ? "Editar alimento" : day === today ? "Registrar alimento" : `Registrar · ${dayTitle(day, today)}`} search={false} />
      <form class="form health" noValidate onSubmit={submit}>
        <Field id="food-name" label="Alimento" error={err("name")}>
          <input class="field-in" type="text" maxLength={N.FOOD_LIMITS.name} autocomplete="off" placeholder="Ex.: Iogurte natural"
            {...fieldProps("food-name", err("name"))} value={draft.name} onInput={(e) => set("name", e.currentTarget.value)} onBlur={() => show("name")} />
        </Field>

        <Field as="fieldset" id="food-meal" label="Refeição">
          <Chips labelledby="food-meal-label" value={draft.meal} onChange={(v) => set("meal", v)}
            options={draft.meal === "other" ? [...MEAL_OPTIONS, ["other", "Sem refeição"]] : MEAL_OPTIONS} />
        </Field>

        <div class="field-pair">
          <Field id="food-portion" label="Quantidade" error={err("portion")}>
            <input class="field-in num" type="text" inputmode="decimal" {...fieldProps("food-portion", err("portion"))} value={draft.portion}
              onInput={(e) => set("portion", e.currentTarget.value)} onBlur={() => show("portion")} />
          </Field>
          <Field as="fieldset" id="food-unit" label="Unidade">
            <Seg labelledby="food-unit-label" value={draft.unit} onChange={(v) => set("unit", v)} options={[["g", "g"], ["mL", "mL"]]} />
          </Field>
        </div>

        {preview && (kcal !== null || protein !== null) && (
          <p class="preview" aria-live="polite"><Icon name="food" size={18} />
            <span><strong class="num">{kcal !== null ? `${num0(kcal)} kcal` : "kcal sem dado"}{protein !== null ? ` · ${num1(protein)} g de proteína` : ""}</strong>
              <span class="small muted">Nesta porção de {num1(preview.portion)} {preview.unit}.</span></span>
          </p>
        )}

        <fieldset class="field nutrient-set">
          <legend class="field-label">Valores por {per}</legend>
          <p class="field-msg">Copie do rótulo. Deixe em branco o que não souber.</p>
          <div class="nutrient-grid">
            {N.NUTRIENTS.map(([key, label, unit]) => (
              <Field key={key} id={`food-${key}`} label={`${label} (${unit})`} error={err(key)}>
                <input class="field-in num" type="text" inputmode="decimal" {...fieldProps(`food-${key}`, err(key))} value={draft[key]}
                  onInput={(e) => set(key, e.currentTarget.value)} onBlur={() => show(key)} />
              </Field>
            ))}
          </div>
        </fieldset>
        <p class="small faint">Fonte: {draft.source || "Rótulo / manual"}{draft.barcode ? ` · código ${draft.barcode}` : ""}</p>

        <div class="form-actions">
          <button class="btn health wide" type="submit" aria-busy={saving ? "true" : undefined}><Icon name="check" /> {saving ? "Salvando…" : existing ? "Salvar alterações" : "Salvar no diário"}</button>
          {onReset && <button class="btn wide" type="button" onClick={onReset}><Icon name="search" /> Escolher outro alimento</button>}
          {existing && <button class="btn wide quiet-danger" type="button" onClick={remove}><Icon name="trash" /> Remover do diário</button>}
        </div>
      </form>
    </div>
  );
}
