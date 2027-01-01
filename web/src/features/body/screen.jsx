// Página "body" (Corpo): peso, composição, medidas e fotos de progresso num lugar só.
import { useState } from "preact/hooks";
import { activeProfile, myMeasurements, myPhotos } from "../../data/store.js";
import { open, openSheet } from "../../app/router.js";
import { DAY_MS, fromKey } from "../../core/dates.js";
import { fromKg, getDisplayUnit, num1 } from "../../core/numbers.js";
import { circumferenceSummary } from "../../domain/body.js";
import { Icon } from "../../ui/icons.jsx";
import { Row, Section, Seg, Tile, TopBar } from "../../ui/kit.jsx";
import { LineChart } from "../../ui/charts.jsx";
import { WeightSheet } from "../profile/WeightSheet.jsx";
import { BodyIcon, BodyTile, CompositionGrid, PhotoThumb, compositionRows, dateBR, kgDelta, signed } from "./parts.jsx";
import { PrivacyNote } from "./photos.jsx";
import "./body.css";

const PERIODS = [["30", "30 d"], ["90", "90 d"], ["365", "1 ano"], ["all", "Tudo"]];

// `embedded`: dentro da aba Progresso, sem barra própria e sem a seção de fotos (que tem a sua).
export function BodyPage({ now = Date.now(), embedded = false }) {
  const profile = activeProfile.value || {};
  const [period, setPeriod] = useState("90");
  const weighings = myMeasurements.value.filter((m) => Number(m.weight) > 0);
  const last = weighings.at(-1);
  const since = period === "all" ? -Infinity : now - Number(period) * DAY_MS;
  const points = weighings.filter((m) => fromKey(m.date).getTime() >= since).map((m) => ({ x: fromKey(m.date).getTime(), y: m.weight }));
  const monthAgo = [...weighings].reverse().find((m) => fromKey(m.date).getTime() <= now - 28 * DAY_MS);
  const comp = last ? compositionRows(profile, last.weight, last.impedance) : null;
  const measures = circumferenceSummary(myMeasurements.value).filter((s) => s.count);
  const photos = myPhotos.value;
  const weigh = () => openSheet((close) => <WeightSheet onDone={close} />, "Registrar peso");

  const content = (
    <>
      <Section label="Peso">
        <div class="card">
          {last ? (
            <div class="hero-line">
              <strong class="num">{num1(fromKg(last.weight))}</strong><span class="muted">{getDisplayUnit()} · {dateBR(last.date)}</span>
              {monthAgo && <span class="small muted num">{kgDelta(last.weight - monthAgo.weight)} em 4 semanas</span>}
            </div>
          ) : <p class="muted">Nenhuma pesagem ainda. Pese com a balança Bluetooth ou digite o peso.</p>}
          <LineChart points={points} empty="Registre duas pesagens para ver a linha do seu peso." />
          {weighings.length > 1 && <Seg label="Período" value={period} onChange={setPeriod} options={PERIODS} />}
          <div class="bd-actions">
            <button class="btn primary" type="button" onClick={() => open("scale")}><BodyIcon name="bluetooth" /> Usar balança</button>
            <button class="btn" type="button" onClick={weigh}><Icon name="plus" /> Digitar peso</button>
          </div>
        </div>
      </Section>

      {comp && (
        <Section label="Composição estimada" end={<button class="ghost" type="button" onClick={() => open("scale")}>Pesagens</button>}>
          <CompositionGrid rows={comp.rows} />
          <p class="small muted">{comp.c.message}</p>
        </Section>
      )}

      <Section label="Medidas" end={<button class="ghost" type="button" onClick={() => open("measure-edit")}>Registrar</button>}>
        {measures.length ? (
          <div class="group">
            {measures.map((s) => (
              <Row key={s.key} lead={<BodyTile name="ruler" />} title={s.label}
                meta={s.count > 1 ? `${signed(s.change, " cm")} desde ${dateBR(s.first.date)}` : `Primeira medida em ${dateBR(s.first.date)}`}
                end={<span class="num">{num1(s.last.value)} cm</span>} onClick={() => open("measures", { measure: s.key })} />
            ))}
          </div>
        ) : (
          <div class="group">
            <Row lead={<BodyTile name="ruler" />} title="Registrar medidas" meta="Cintura, quadril, peito, braço, coxa e panturrilha" onClick={() => open("measure-edit")} />
          </div>
        )}
      </Section>

      {!embedded && <Section label="Fotos de progresso" end={photos.length ? <button class="ghost" type="button" onClick={() => open("photos")}>Ver todas</button> : undefined}>
        {photos.length ? (
          <div class="ph-strip">{photos.slice(0, 4).map((p) => <PhotoThumb key={p.id} photo={p} onClick={() => open("photo", { id: p.id })} />)}</div>
        ) : (
          <div class="group">
            <Row lead={<BodyTile name="image" />} title="Adicionar foto" meta="Frente, lado e costas, só neste aparelho" onClick={() => open("photo-add")} />
          </div>
        )}
        {photos.length > 0 && <PrivacyNote />}
      </Section>}

      <div class="group">
        <Row lead={<Tile icon="user" />} title="Dados do corpo" meta={profile.height && profile.age && profile.sex ? `${num1(profile.height)} cm · ${profile.age} anos` : "Altura, idade e sexo para as estimativas"} onClick={() => open("body-profile")} />
      </div>
      <p class="small faint">Composição corporal estimada. Não substitui avaliação profissional.</p>
    </>
  );
  return embedded ? content : <div class="view"><TopBar title="Corpo" search={false} />{content}</div>;
}
