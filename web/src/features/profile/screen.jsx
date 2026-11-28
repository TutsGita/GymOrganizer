import { MuscleMapCard } from "./MuscleMapCard.jsx";

// Prévia da aba Perfil (design/spec.md, 5.9). Por enquanto só o seletor de perfil e o mapa muscular.
export function ProfileScreen({ profiles, activeProfileId, sessions, onSelectProfile, now }) {
  const active = profiles.find((p) => p.id === activeProfileId) || profiles[0];
  if (!active) return <main class="page"><h1>Perfil</h1><p>Nenhum perfil ainda.</p></main>;
  const own = sessions.filter((s) => s.profileId === active.id);
  return (
    <main class="page">
      <h1>{active.name}</h1>
      {profiles.length > 1 && (
        <div class="chips" role="group" aria-label="Perfil">
          {profiles.map((p) => (
            <button type="button" class="chip" key={p.id} aria-pressed={p.id === active.id} onClick={() => onSelectProfile?.(p.id)}>{p.name}</button>
          ))}
        </div>
      )}
      <p class="small num">{own.length} {own.length === 1 ? "treino" : "treinos"} registrados</p>
      <MuscleMapCard sessions={own} profileId={active.id} now={now} />
    </main>
  );
}
