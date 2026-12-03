// Página "achievements": nível simples, missões da semana e conquistas com progresso (domain/achievements.js).
import { activeProfile, myReminderLog, myReminders, mySessions, mySleep, myWellness, settings } from "../../data/store.js";
import { open, openIn } from "../../app/router.js";
import { num0, plural } from "../../core/numbers.js";
import { achievements, weeklyMissions } from "../../domain/achievements.js";
import { formatDateBR, addDays } from "../../domain/calendar.js";
import { Icon } from "../../ui/icons.jsx";
import { Section, Tile, TopBar } from "../../ui/kit.jsx";
import { myActivities } from "./logic.js";
import "./activities.css";

export function achievementInput(now = Date.now()) {
  return {
    now, sessions: mySessions.value, activities: myActivities.value, sleep: mySleep.value,
    reminders: myReminders.value, reminderLog: myReminderLog.value, wellness: myWellness.value,
    weeklyGoal: activeProfile.value?.trainingHabits?.weeklyGoal || settings.value.weeklyGoal || 3
  };
}

function Bar({ value, label, done }) {
  return <div class={`meter lg${done ? " record" : ""}`} role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(value * 100)}><i style={`width:${Math.round(value * 100)}%`} /></div>;
}

const valueText = (a) => (a.id === "volume" ? `${num0(a.value)} de ${num0(a.next)} kg` : `${num0(a.value)} de ${num0(a.next)}`);

export function AchievementsPage({ now = Date.now() }) {
  const input = achievementInput(now);
  const result = achievements(input);
  const missions = weeklyMissions(input);
  const { level } = result;
  const groups = ["Treino", "Atividades", "Saúde"].map((g) => ({ g, items: result.list.filter((a) => a.group === g) }));
  const weekEnd = addDays(missions.week, 6);
  return (
    <div class="view">
      <TopBar title="Conquistas" search={false} />
      <div class="card ach-level">
        <div class="hero-line"><strong class="num">Nível {level.level}</strong><span class="muted num">{plural(result.medals, "medalha", "medalhas")} de {result.totalMedals}</span></div>
        <Bar value={level.into / level.per} label={`Progresso para o nível ${level.level + 1}`} />
        <p class="small muted">{level.toNext === 1 ? "Falta 1 medalha" : `Faltam ${level.toNext} medalhas`} para o nível {level.level + 1}. Cada degrau de conquista vale uma medalha.</p>
      </div>

      <Section label="Missões da semana" end={<span class="small muted num">{missions.done} de {missions.total} · até {formatDateBR(weekEnd).slice(0, 5)}</span>}>
        <div class="group">
          {missions.list.map((m) => (
            <div class="ach-item" key={m.id}>
              <Tile icon={m.done ? "check" : m.area === "saude" ? "heart" : "bolt"} tone={m.done ? (m.area === "saude" ? "health" : "accent") : ""} />
              <div class="grow">
                <h3>{m.title}</h3>
                <Bar value={m.value / m.target} label={m.title} done={false} />
                <div class="ach-meta small muted"><span class="num">{m.value} de {m.target}</span><span>{m.done ? "Feita" : ""}</span></div>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {groups.map(({ g, items }) => (
        <Section key={g} label={g}>
          <div class="group">
            {items.map((a) => (
              <div class={`ach-item${a.locked ? " locked" : ""}`} key={a.id}>
                <Tile icon={a.icon} tone={a.locked ? "" : a.tone || "accent"} />
                <div class="grow">
                  <h3>{a.locked ? a.nextTitle : a.title}</h3>
                  <p class="small muted">{a.hint || a.text}</p>
                  {!a.done && <Bar value={a.progress} label={a.nextTitle || a.title} />}
                  <div class="ach-meta small muted">
                    <span class="num">{a.done ? `${num0(a.value)} no total` : valueText(a)}</span>
                    <span class="num">{a.earned} de {a.total} medalhas</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Section>
      ))}
      <div class="group">
        <button type="button" class="row" onClick={() => open("activities")}><Tile icon="run" /><div class="body"><h3>Corridas e pedais</h3><div class="small muted">Registrar atividades que contam aqui</div></div><Icon name="right" class="chev" /></button>
        <button type="button" class="row" onClick={() => openIn("health", "health")}><Tile icon="heart" tone="health" /><div class="body"><h3>Saúde</h3><div class="small muted">Água, sono e lembretes</div></div><Icon name="right" class="chev" /></button>
      </div>
      <p class="small faint">Conquistas calculadas pelos seus registros neste aparelho. Missões renovam toda segunda.</p>
    </div>
  );
}
