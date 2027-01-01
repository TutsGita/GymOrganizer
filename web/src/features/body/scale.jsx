// Página "scale": balança Bluetooth (OkokScan.java pela ponte gym://okok/*), composição, histórico de pesagens e cartão PNG.
// Página "body-profile": altura, idade e sexo usados nas estimativas.
import { useEffect, useRef, useState } from "preact/hooks";
import { activeProfile, myMeasurements } from "../../data/store.js";
import { back, closeSheet, confirm, open, openSheet, toast } from "../../app/router.js";
import { bridge, savePng } from "../../platform/bridge.js";
import { localDate } from "../../core/dates.js";
import { num0, num1, parseDecimal } from "../../core/numbers.js";
import { SEXES, bmiInfo, scaleState } from "../../domain/body.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Field, GridMark, Row, Section, Seg, Tile, TopBar, fieldProps } from "../../ui/kit.jsx";
import { WeightSheet } from "../profile/WeightSheet.jsx";
import { deleteWeighing, restoreMeasurement, saveBodyProfile, saveScaleReading } from "./actions.js";
import { BodyIcon, CompositionGrid, compositionRows, dateBR, drawBodyCard, kgDelta, kgText } from "./parts.jsx";
import "./body.css";

const native = () => bridge.available;
// Navegação com gesto: o Android só aceita scan, weight e diagnostic vindos de um toque (shouldOverrideUrlLoading).
const cancelScan = () => { if (native()) window.location.href = "gym://okok/cancel"; };

function ScaleLink({ href, class: cls, children, onTap }) {
  return (
    <a class={cls} href={href} role="button" onClick={(e) => {
      if (!native()) { e.preventDefault(); toast("A balança Bluetooth funciona no app Android."); return; }
      onTap?.();
    }}>{children}</a>
  );
}

// Cartão e detalhes de uma pesagem (folha).
function WeighingSheet({ m }) {
  const person = activeProfile.value || {};
  const { rows, c } = compositionRows(person, m.weight, m.impedance);
  const saveCard = () => {
    try { savePng(drawBodyCard({ name: person.name, date: m.date, mass: m.weight, ohms: m.impedance, rows }), `Gym Organizer - Pesagem ${m.date}.png`); }
    catch { toast("Não foi possível gerar a imagem."); }
  };
  const del = () => confirm({
    title: `Excluir a pesagem de ${dateBR(m.date)}?`,
    text: `${kgText(m.weight)} sai do gráfico e do histórico.${m.circumferences ? " As medidas do dia continuam." : ""}`,
    action: "Excluir pesagem", danger: true,
    onConfirm: async () => { const before = { ...m }; closeSheet(); await deleteWeighing(m); toast("Pesagem excluída", () => restoreMeasurement(before)); }
  });
  return (
    <div class="section">
      <CompositionGrid rows={rows} />
      <p class="small muted">{c.message}</p>
      <button class="btn primary wide" type="button" onClick={saveCard}><Icon name="download" /> Salvar cartão PNG</button>
      <button class="btn quiet-danger wide" type="button" onClick={del}><Icon name="trash" /> Excluir pesagem</button>
    </div>
  );
}
export const openWeighing = (m) => openSheet(() => <WeighingSheet m={m} />, `Pesagem de ${dateBR(m.date)}`);

export function ScalePage() {
  const profile = activeProfile.value;
  const [state, setState] = useState({ phase: "idle" });
  const [slow, setSlow] = useState(false);
  const [saving, setSaving] = useState(false);
  const owner = useRef(null); // perfil ativo quando a busca começou
  const phase = useRef("idle");
  phase.current = state.phase;

  // window.showScaleStatus só enquanto a página está aberta; ao sair, devolve o anterior e cancela a busca.
  useEffect(() => {
    const previous = window.showScaleStatus;
    window.showScaleStatus = (status, message, mass, ohms) => {
      const next = scaleState(status, message, mass, ohms);
      if (status === "start") owner.current = activeProfile.value?.id || null;
      setSlow(false);
      setState(next);
    };
    return () => {
      window.showScaleStatus = previous;
      if (["requested", "searching", "measuring"].includes(phase.current)) cancelScan();
    };
  }, []);

  // Pediu a busca e nada chegou: o Android pode estar pedindo permissão, ou o Bluetooth está desligado.
  useEffect(() => {
    if (state.phase !== "requested") return undefined;
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [state.phase]);

  const weighings = myMeasurements.value.filter((m) => Number(m.weight) > 0);
  const recent = [...weighings].reverse().slice(0, 30);
  const person = profile || {};
  const start = () => { setSlow(false); setState({ phase: "requested" }); };
  const stop = () => { cancelScan(); setState({ phase: "idle" }); };

  const save = async () => {
    if (owner.current && owner.current !== activeProfile.value?.id) { toast("O perfil mudou durante a pesagem. Meça de novo."); setState({ phase: "idle" }); return; }
    setSaving(true);
    try {
      const today = localDate(Date.now());
      const replaced = weighings.find((m) => m.date === today);
      await saveScaleReading(today, state.mass, state.ohms);
      setState({ phase: "idle" });
      toast(replaced ? "Pesagem de hoje atualizada" : "Pesagem salva");
    } catch (error) { toast("Não foi possível salvar: " + (error?.message || error)); }
    setSaving(false);
  };

  const preview = state.phase === "ready" ? compositionRows(person, state.mass, state.ohms) : null;
  const last = weighings.at(-1);
  const lastRows = last ? compositionRows(person, last.weight, last.impedance) : null;

  return (
    <div class="view">
      <TopBar title="Balança" search={false} />

      <div class="card scale-stage" aria-live="polite">
        {state.phase === "idle" && <>
          <BodyIcon name="bluetooth" size={32} />
          <h2>Pesar com a balança</h2>
          <ol class="scale-steps">
            <li>Ligue o Bluetooth do celular.</li>
            <li>Toque em Procurar balança e suba descalço.</li>
            <li>Fique parado até a leitura aparecer aqui.</li>
          </ol>
          <ScaleLink href="gym://okok/scan" class="btn primary" onTap={start}><BodyIcon name="bluetooth" /> Procurar balança</ScaleLink>
          <p class="small muted">Modelos: OKOK V20/C0, Xiaomi Mi Body Composition Scale 2, PICOOC Mini Lite e QN/Renpho (inclui FITINDEX FT-26R). Use a balança em kg.</p>
        </>}

        {state.phase === "requested" && <>
          <GridMark size={40} busy />
          <h2>Abrindo a busca</h2>
          <p class="muted">{slow ? "Nada aconteceu? Confira se o Bluetooth está ligado e se o app pode encontrar dispositivos por perto (permissões do app)." : "Se o Android pedir, permita encontrar dispositivos por perto."}</p>
          <button class="btn" type="button" onClick={stop}>Cancelar</button>
        </>}

        {state.phase === "searching" && <>
          <GridMark size={40} busy />
          <h2>Procurando a balança</h2>
          <p class="muted">{state.message || "Suba descalço e aguarde a balança concluir a pesagem."}</p>
          {profile && <p class="small muted">Pesagem para {profile.name}</p>}
          <button class="btn" type="button" onClick={stop}>Cancelar busca</button>
        </>}

        {state.phase === "measuring" && <>
          <GridMark size={40} busy />
          <h2>Medindo</h2>
          <strong class="scale-reading num">{num1(state.mass)}<small>kg</small></strong>
          <p class="muted">{state.message || "Permaneça na balança para captar a impedância."}</p>
          <ScaleLink href="gym://okok/weight" class="btn">Usar só o peso</ScaleLink>
          <button class="btn quiet-danger" type="button" onClick={stop}>Cancelar</button>
        </>}

        {state.phase === "ready" && <>
          <h2>Confirme a pesagem</h2>
          <strong class="scale-reading num">{num1(state.mass)}<small>kg</small></strong>
          <p class="small muted">{state.ohms > 0 ? `Impedância ${num0(state.ohms)} Ω · ` : "Só o peso, sem impedância · "}{profile?.name}</p>
          {preview && <div style="width:100%"><CompositionGrid rows={preview.rows} /></div>}
          <p class="small muted">Salvar substitui a pesagem de hoje, se houver.</p>
          <button class="btn primary" type="button" disabled={saving} onClick={save}><Icon name="check" /> {saving ? "Salvando…" : "Salvar pesagem"}</button>
          <button class="btn" type="button" onClick={() => setState({ phase: "idle" })}>Descartar</button>
        </>}

        {state.phase === "error" && <>
          <h2>A balança não respondeu</h2>
          <p class="scale-error"><Icon name="alert" size={18} /> <span>{state.message}</span></p>
          <p class="small muted scale-help">{state.help}</p>
          <ScaleLink href="gym://okok/scan" class="btn primary" onTap={start}><Icon name="refresh" /> Tentar de novo</ScaleLink>
          <ScaleLink href="gym://okok/diagnostic" class="ghost">Diagnóstico Bluetooth</ScaleLink>
        </>}
      </div>

      {last && (
        <Section label="Composição da última pesagem" end={<span class="small muted num">{dateBR(last.date)}</span>}>
          <CompositionGrid rows={lastRows.rows} />
          <p class="small muted">{lastRows.c.message}</p>
          {lastRows.c.needsProfile && <button class="btn wide" type="button" onClick={() => open("body-profile")}><Icon name="user" /> Informar altura, idade e sexo</button>}
          <button class="btn wide" type="button" onClick={() => openWeighing(last)}><Icon name="download" /> Cartão desta pesagem</button>
        </Section>
      )}

      <Section label="Pesagens" end={<button class="ghost" type="button" onClick={() => openSheet((close) => <WeightSheet onDone={close} />, "Registrar peso")}>Digitar peso</button>}>
        {recent.length ? (
          <div class="group">
            {recent.map((m, i) => {
              const prev = recent[i + 1];
              const delta = prev ? m.weight - prev.weight : null;
              return <Row key={m.id} lead={<Tile icon="scale" />} title={<span class="num">{kgText(m.weight)}</span>}
                meta={[dateBR(m.date), m.impedance > 0 ? "com impedância" : null].filter(Boolean).join(" · ")}
                end={delta !== null && Math.abs(delta) >= 0.05 ? <span class="num">{kgDelta(delta)}</span> : undefined}
                onClick={() => openWeighing(m)} />;
            })}
          </div>
        ) : <Empty title="Nenhuma pesagem ainda" text="Pese com a balança ou digite o peso. Cada pesagem entra no gráfico do Corpo e nas metas de peso." mark={false} />}
      </Section>
      <p class="small faint">Composição corporal estimada. Não substitui avaliação profissional.</p>
    </div>
  );
}

// Altura, idade e sexo para as estimativas (composição, IMC, calorias).
export function BodyProfilePage() {
  const profile = activeProfile.value;
  const [form, setForm] = useState(() => ({
    height: profile?.height ? num1(profile.height) : "", age: profile?.age ? String(profile.age) : "", sex: profile?.sex || ""
  }));
  const [shown, setShown] = useState(() => new Set());
  if (!profile) return <div class="view"><TopBar title="Dados do corpo" search={false} /><Empty title="Nenhum perfil" text="Toque no avatar no topo para criar um perfil." /></div>;
  const h = parseDecimal(form.height), a = parseDecimal(form.age);
  const errors = {
    height: form.height.trim() === "" ? "" : h === null || h < 80 || h > 250 ? "Informe a altura em cm, de 80 a 250." : "",
    age: form.age.trim() === "" ? "" : a === null || !Number.isInteger(a) || a < 10 || a > 120 ? "Informe a idade em anos, de 10 a 120." : ""
  };
  const err = (f) => (shown.has(f) ? errors[f] || undefined : undefined);
  const set = (f, v) => { setForm((x) => ({ ...x, [f]: v })); setShown((s) => { const n = new Set(s); n.delete(f); return n; }); };
  const bmi = h && !errors.height ? bmiInfo(h, myMeasurements.value.filter((m) => m.weight).at(-1)?.weight) : null;
  const submit = async (e) => {
    e.preventDefault();
    const first = ["height", "age"].find((f) => errors[f]);
    if (first) { setShown(new Set(["height", "age"])); document.getElementById(`bp-${first}`)?.focus(); return; }
    await saveBodyProfile({ height: h ? Math.round(h * 10) / 10 : null, age: a || null, sex: form.sex });
    back();
    toast("Dados salvos");
  };
  return (
    <div class="view">
      <TopBar title="Dados do corpo" search={false} />
      <p class="muted">Usados para estimar a composição corporal, o IMC e as calorias. Ficam só no perfil {profile.name}.</p>
      <form class="form" noValidate onSubmit={submit}>
        <div class="field-pair">
          <Field id="bp-height" label="Altura (cm)" error={err("height")}>
            <input class="field-in num" inputmode="decimal" placeholder="Ex.: 172" {...fieldProps("bp-height", err("height"))} value={form.height}
              onInput={(e) => set("height", e.currentTarget.value)} onBlur={() => setShown((s) => new Set(s).add("height"))} />
          </Field>
          <Field id="bp-age" label="Idade (anos)" error={err("age")}>
            <input class="field-in num" inputmode="numeric" placeholder="Ex.: 30" {...fieldProps("bp-age", err("age"))} value={form.age}
              onInput={(e) => set("age", e.currentTarget.value)} onBlur={() => setShown((s) => new Set(s).add("age"))} />
          </Field>
        </div>
        <Field as="fieldset" id="bp-sex" label="Sexo usado na estimativa" hint="As fórmulas de composição mudam com o sexo biológico.">
          <Seg labelledby="bp-sex-label" value={form.sex} onChange={(v) => set("sex", v)} options={SEXES} />
        </Field>
        {bmi?.bmi && <p class="small muted">IMC atual {num1(bmi.bmi)} kg/m². Faixa de referência para adultos (CDC): {kgText(bmi.low)} a menos de {kgText(bmi.high)}.</p>}
        <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar dados</button>
      </form>
    </div>
  );
}
