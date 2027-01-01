// Fotos de progresso privadas: "photos" (grade por data e pose), "photo-add", "photo" (uma foto) e "photo-compare".
// As imagens ficam só no armazenamento interno do Android (PhotoStore.java); aqui vão só os metadados.
import { useEffect, useRef, useState } from "preact/hooks";
import { myPhotos } from "../../data/store.js";
import { back, confirm, open, replace, toast } from "../../app/router.js";
import { localDate } from "../../core/dates.js";
import { diffDays } from "../../domain/calendar.js";
import { plural } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Chips, Empty, Field, Section, Seg, TopBar, fieldProps } from "../../ui/kit.jsx";
import { addPhotoRecord, deletePhoto } from "./actions.js";
import { deletePhotoFile, loadPhoto, pickPhoto } from "./photo-bridge.js";
import { POSES, POSE_LABEL, PhotoThumb, dateBR } from "./parts.jsx";
import "./body.css";

const POSE_ORDER = { front: 0, side: 1, back: 2 };

export function PrivacyNote() {
  return <p class="small muted ph-private"><Icon name="shield" size={18} /> <span>As fotos ficam só neste aparelho. Não vão para o backup, para a nuvem nem para outros apps.</span></p>;
}

function byDate(photos) {
  const groups = new Map();
  for (const p of photos) {
    if (!groups.has(p.date)) groups.set(p.date, []);
    groups.get(p.date).push(p);
  }
  return [...groups].map(([date, list]) => ({ date, list: list.sort((a, b) => (POSE_ORDER[a.pose] ?? 9) - (POSE_ORDER[b.pose] ?? 9)) }));
}

export function PhotosPage({ embedded = false }) {
  const photos = myPhotos.value;
  const [pose, setPose] = useState("all");
  const shown = pose === "all" ? photos : photos.filter((p) => p.pose === pose);
  const groups = byDate(shown);
  const dates = new Set(photos.map((p) => p.date));
  const add = <button class="btn primary wide" type="button" onClick={() => open("photo-add")}><Icon name="plus" /> Adicionar foto</button>;
  const page = (content) => (embedded ? content : <div class="view"><TopBar title="Fotos de progresso" search={false} />{content}</div>);
  if (!photos.length) {
    return page(
      <>
        <Empty title="Nenhuma foto ainda" text="Uma foto de frente, de lado e de costas a cada mês mostra mudanças que o espelho esconde. Use a mesma luz e o mesmo lugar." action={add} />
        <PrivacyNote />
      </>
    );
  }
  return page(
    <>
      {add}
      {dates.size > 1 && <button class="btn wide" type="button" onClick={() => open("photo-compare", pose === "all" ? {} : { pose })}><Icon name="swap" /> Comparar duas datas</button>}
      <Chips label="Pose" value={pose} onChange={setPose} options={[["all", "Todas"], ...POSES]} />
      {groups.length ? groups.map((g) => (
        <Section key={g.date} label={dateBR(g.date)} end={<span class="small muted">{plural(g.list.length, "foto", "fotos")}</span>}>
          <div class="ph-grid">{g.list.map((p) => <PhotoThumb key={p.id} photo={p} onClick={() => open("photo", { id: p.id })} />)}</div>
        </Section>
      )) : <Empty mark={false} title={`Nenhuma foto de ${POSE_LABEL[pose].toLowerCase()}`} text="Mude o filtro ou adicione uma foto nesta pose." action={<button class="btn" type="button" onClick={() => setPose("all")}>Ver todas</button>} />}
      <PrivacyNote />
    </>
  );
}

export function PhotoAddPage() {
  const today = localDate(Date.now());
  const taken = myPhotos.value.filter((p) => p.date === today).map((p) => p.pose);
  const [date, setDate] = useState(today);
  const [pose, setPose] = useState(() => POSES.map(([k]) => k).find((k) => !taken.includes(k)) || "front");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saved = useRef(false);
  const current = useRef(null);
  current.current = file;

  // Saiu sem salvar: o arquivo copiado não fica órfão no aparelho.
  useEffect(() => () => { if (!saved.current && current.current) deletePhotoFile(current.current); }, []);

  const choose = async () => {
    setBusy(true); setError("");
    const result = await pickPhoto();
    setBusy(false);
    if (result.cancelled) return;
    if (result.error) { setError(result.error); return; }
    if (file) deletePhotoFile(file);
    setFile(result.file);
    setPreview(await loadPhoto(result.file, true));
  };
  const dateError = !/^\d{4}-\d{2}-\d{2}$/.test(date) ? "Escolha a data." : date > today ? "A data não pode ser no futuro." : "";
  const same = myPhotos.value.some((p) => p.date === date && p.pose === pose);
  const submit = async (e) => {
    e.preventDefault();
    if (dateError) { document.getElementById("ph-date")?.focus(); return; }
    if (!file) { setError("Escolha uma foto."); document.getElementById("ph-pick")?.focus(); return; }
    saved.current = true;
    await addPhotoRecord({ date, pose, file });
    back();
    toast(`Foto de ${POSE_LABEL[pose].toLowerCase()} salva`);
  };
  return (
    <div class="view">
      <TopBar title="Adicionar foto" search={false} />
      <form class="form" noValidate onSubmit={submit}>
        <Field id="ph-date" label="Data" error={dateError || undefined}>
          <input class="field-in num" type="date" max={today} {...fieldProps("ph-date", dateError)} value={date} onInput={(e) => setDate(e.currentTarget.value)} />
        </Field>
        <Field as="fieldset" id="ph-pose" label="Pose" hint={same ? "Já há uma foto nesta pose e data. As duas ficam guardadas." : undefined}>
          <Seg labelledby="ph-pose-label" value={pose} onChange={setPose} options={POSES} />
        </Field>
        <Field id="ph-pick" label="Foto" error={error || undefined} hint="Abre o seletor de fotos do Android. O app guarda uma cópia reduzida, sem localização.">
          {preview && <div class="ph-cell ph-preview" role="img" aria-label="Foto escolhida"><img src={preview} alt="" /></div>}
          <button id="ph-pick" class="btn wide" type="button" disabled={busy} aria-describedby="ph-pick-msg" onClick={choose}>
            <Icon name="upload" /> {busy ? "Abrindo…" : file ? "Trocar foto" : "Escolher foto"}
          </button>
        </Field>
        <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar foto</button>
      </form>
      <PrivacyNote />
    </div>
  );
}

function FullPhoto({ photo }) {
  const [url, setUrl] = useState(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let alive = true;
    setUrl(null); setMissing(false);
    loadPhoto(photo.file, false).then((u) => { if (!alive) return; if (u) setUrl(u); else setMissing(true); });
    return () => { alive = false; };
  }, [photo.file]);
  return (
    <div class="ph-view" aria-busy={!url && !missing ? "true" : undefined}>
      {url ? <img src={url} alt={`${POSE_LABEL[photo.pose]}, ${dateBR(photo.date)}`} />
        : missing ? <p class="small muted">O arquivo desta foto não está mais no aparelho.</p>
          : <p class="small muted">Carregando…</p>}
    </div>
  );
}

export function PhotoPage({ id }) {
  const photo = myPhotos.value.find((p) => p.id === id);
  if (!photo) return <div class="view"><TopBar title="Foto" search={false} /><Empty title="Foto não encontrada" text="Ela foi excluída ou pertence a outro perfil." action={<button class="btn" type="button" onClick={back}>Voltar</button>} /></div>;
  const others = myPhotos.value.filter((p) => p.pose === photo.pose && p.date !== photo.date);
  const del = () => confirm({
    title: `Excluir a foto de ${dateBR(photo.date)}?`,
    text: `A foto de ${POSE_LABEL[photo.pose].toLowerCase()} sai do aparelho. Não dá para desfazer.`,
    action: "Excluir foto", danger: true,
    onConfirm: async () => { await deletePhoto(photo); back(); toast("Foto excluída"); }
  });
  return (
    <div class="view">
      <TopBar title={`${POSE_LABEL[photo.pose] || "Foto"} · ${dateBR(photo.date)}`} search={false} />
      <FullPhoto photo={photo} />
      {others.length > 0 && <button class="btn wide" type="button" onClick={() => replace("photo-compare", { pose: photo.pose, after: photo.date })}><Icon name="swap" /> Comparar com outra data</button>}
      <button class="btn quiet-danger wide" type="button" onClick={del}><Icon name="trash" /> Excluir foto</button>
      <PrivacyNote />
    </div>
  );
}

export function PhotoComparePage({ pose: initialPose, after: initialAfter }) {
  const all = myPhotos.value;
  const posesWithPairs = POSES.filter(([k]) => new Set(all.filter((p) => p.pose === k).map((p) => p.date)).size > 1);
  const [pose, setPose] = useState(() => (posesWithPairs.some(([k]) => k === initialPose) ? initialPose : posesWithPairs[0]?.[0] || "front"));
  const list = all.filter((p) => p.pose === pose).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const dates = [...new Set(list.map((p) => p.date))];
  const [pick, setPick] = useState(() => ({ before: null, after: initialAfter || null }));
  const [mode, setMode] = useState("slide");
  const [cut, setCut] = useState(50);
  const afterDate = dates.includes(pick.after) ? pick.after : dates.at(-1);
  const beforeDate = dates.includes(pick.before) && pick.before !== afterDate ? pick.before : dates.find((d) => d !== afterDate);
  const before = list.find((p) => p.date === beforeDate);
  const after = [...list].reverse().find((p) => p.date === afterDate);
  const [urls, setUrls] = useState({});
  useEffect(() => {
    let alive = true;
    for (const p of [before, after]) if (p && !urls[p.file]) loadPhoto(p.file, false).then((u) => { if (alive) setUrls((x) => ({ ...x, [p.file]: u || "" })); });
    return () => { alive = false; };
  }, [before?.file, after?.file]);

  if (!posesWithPairs.length) {
    return <div class="view"><TopBar title="Comparar" search={false} /><Empty title="Faltam fotos para comparar" text="Adicione fotos da mesma pose em duas datas diferentes." action={<button class="btn primary" type="button" onClick={() => replace("photo-add")}><Icon name="plus" /> Adicionar foto</button>} /></div>;
  }
  const days = before && after ? Math.abs(diffDays(before.date, after.date)) : 0;
  const select = (id, label, value, onChange) => (
    <Field id={id} label={label}>
      <select id={id} class="field-in" value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        {dates.map((d) => <option key={d} value={d}>{dateBR(d)}</option>)}
      </select>
    </Field>
  );
  const img = (p) => (urls[p?.file] ? <img src={urls[p.file]} alt="" /> : null);
  return (
    <div class="view">
      <TopBar title="Comparar fotos" search={false} />
      {posesWithPairs.length > 1 && <Seg label="Pose" value={pose} onChange={(v) => { setPose(v); setPick({ before: null, after: null }); }} options={posesWithPairs} />}
      <div class="field-pair">
        {select("cmp-before", "Antes", beforeDate, (v) => setPick((x) => ({ ...x, before: v })))}
        {select("cmp-after", "Depois", afterDate, (v) => setPick((x) => ({ ...x, after: v })))}
      </div>
      {before && after && <p class="small muted">{days ? `${plural(days, "dia", "dias")} entre as fotos.` : "Mesma data."}</p>}
      <Seg label="Modo de comparação" value={mode} onChange={setMode} options={[["slide", "Deslizar"], ["side", "Lado a lado"]]} />
      {mode === "slide" ? (
        <>
          <div class="cmp" style={`--cut:${cut}%`} role="img" aria-label={`Foto de ${dateBR(beforeDate)} à esquerda e de ${dateBR(afterDate)} à direita`}>
            {img(before)}
            <div class="cmp-after" style="position:absolute;inset:0">{img(after)}</div>
            <span class="cmp-line" />
            <span class="cmp-tag l">{dateBR(beforeDate)}</span><span class="cmp-tag r">{dateBR(afterDate)}</span>
          </div>
          <input class="cmp-range" type="range" min="0" max="100" step="1" value={cut} aria-label="Divisão entre antes e depois"
            aria-valuetext={`${cut}% da foto de antes visível`} onInput={(e) => setCut(Number(e.currentTarget.value))} />
        </>
      ) : (
        <div class="cmp-side">
          {[before, after].map((p, i) => (
            <figure key={i}>
              <div class="ph-cell" role="img" aria-label={`${i ? "Depois" : "Antes"}: ${dateBR(p?.date)}`}>{img(p)}</div>
              <figcaption class="small muted num">{i ? "Depois" : "Antes"} · {dateBR(p?.date)}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <PrivacyNote />
    </div>
  );
}
