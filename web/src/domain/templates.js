// Fichas-modelo para o primeiro uso (frente B, 0.7). Cada modelo vira fichas normais e uma rotina em sequência,
// editáveis como qualquer outra. Ids do catálogo offline (app/src/main/assets/catalog.js).
// Exercício: { id, sets, repsMin, repsMax, rest (s) } — `reps` recebe repsMax para quem não conhece a faixa.

const ex = (id, sets, repsMin, repsMax, rest) => ({ id, sets, repsMin, repsMax, rest });

export const TEMPLATES = [
  {
    id: "full-body",
    name: "Full body iniciante",
    short: "Full body 3×",
    days: 3,
    text: "Corpo todo em cada treino, alternando A e B. Bom para quem está começando.",
    plans: [
      { name: "Full body A", exercises: [
        ex("Barbell_Squat", 3, 8, 12, 120),
        ex("Dumbbell_Bench_Press", 3, 8, 12, 90),
        ex("Seated_Cable_Rows", 3, 10, 12, 90),
        ex("Dumbbell_Shoulder_Press", 2, 10, 12, 90),
        ex("Crunches", 2, 12, 20, 60)
      ] },
      { name: "Full body B", exercises: [
        ex("Leg_Press", 3, 10, 12, 120),
        ex("Wide-Grip_Lat_Pulldown", 3, 10, 12, 90),
        ex("Pushups", 3, 8, 15, 60),
        ex("Romanian_Deadlift", 3, 8, 12, 120),
        ex("Dumbbell_Bicep_Curl", 2, 10, 12, 60),
        ex("Triceps_Pushdown", 2, 10, 12, 60)
      ] }
    ]
  },
  {
    id: "abc",
    name: "ABC",
    short: "ABC",
    days: 3,
    text: "Peito, ombro e tríceps; costas e bíceps; pernas.",
    plans: [
      { name: "A · Peito, ombro e tríceps", exercises: [
        ex("Barbell_Bench_Press_-_Medium_Grip", 4, 6, 10, 120),
        ex("Incline_Dumbbell_Press", 3, 8, 12, 90),
        ex("Dumbbell_Flyes", 3, 10, 15, 60),
        ex("Dumbbell_Shoulder_Press", 3, 8, 12, 90),
        ex("Side_Lateral_Raise", 3, 12, 15, 60),
        ex("Triceps_Pushdown", 3, 10, 12, 60)
      ] },
      { name: "B · Costas e bíceps", exercises: [
        ex("Wide-Grip_Lat_Pulldown", 4, 8, 12, 90),
        ex("Bent_Over_Barbell_Row", 3, 6, 10, 120),
        ex("Seated_Cable_Rows", 3, 10, 12, 90),
        ex("Face_Pull", 3, 12, 15, 60),
        ex("Barbell_Curl", 3, 8, 12, 60),
        ex("Hammer_Curls", 2, 10, 12, 60)
      ] },
      { name: "C · Pernas", exercises: [
        ex("Barbell_Squat", 4, 6, 10, 150),
        ex("Leg_Press", 3, 10, 12, 120),
        ex("Romanian_Deadlift", 3, 8, 12, 120),
        ex("Leg_Extensions", 3, 12, 15, 60),
        ex("Seated_Leg_Curl", 3, 10, 12, 60),
        ex("Standing_Calf_Raises", 4, 10, 15, 60)
      ] }
    ]
  },
  {
    id: "abcde",
    name: "ABCDE",
    short: "ABCDE",
    days: 5,
    text: "Um grupo por dia, cinco treinos por semana. Para quem já treina há algum tempo.",
    plans: [
      { name: "A · Peito", exercises: [
        ex("Barbell_Bench_Press_-_Medium_Grip", 4, 6, 10, 120),
        ex("Barbell_Incline_Bench_Press_-_Medium_Grip", 3, 8, 12, 90),
        ex("Dumbbell_Flyes", 3, 10, 15, 60),
        ex("Cable_Crossover", 3, 12, 15, 60)
      ] },
      { name: "B · Costas", exercises: [
        ex("Pullups", 3, 6, 10, 120),
        ex("Wide-Grip_Lat_Pulldown", 3, 8, 12, 90),
        ex("Bent_Over_Barbell_Row", 3, 6, 10, 120),
        ex("One-Arm_Dumbbell_Row", 3, 8, 12, 90),
        ex("Hyperextensions_Back_Extensions", 2, 12, 15, 60)
      ] },
      { name: "C · Pernas", exercises: [
        ex("Barbell_Squat", 4, 6, 10, 150),
        ex("Leg_Press", 3, 10, 12, 120),
        ex("Romanian_Deadlift", 3, 8, 12, 120),
        ex("Leg_Extensions", 3, 12, 15, 60),
        ex("Lying_Leg_Curls", 3, 10, 12, 60),
        ex("Seated_Calf_Raise", 4, 12, 15, 60)
      ] },
      { name: "D · Ombros", exercises: [
        ex("Standing_Military_Press", 4, 6, 10, 120),
        ex("Side_Lateral_Raise", 4, 12, 15, 60),
        ex("Reverse_Flyes", 3, 12, 15, 60),
        ex("Face_Pull", 3, 12, 15, 60),
        ex("Barbell_Shrug", 3, 10, 12, 60)
      ] },
      { name: "E · Braços", exercises: [
        ex("Barbell_Curl", 3, 8, 12, 60),
        ex("Close-Grip_Barbell_Bench_Press", 3, 6, 10, 90),
        ex("Hammer_Curls", 3, 10, 12, 60),
        ex("Lying_Triceps_Press", 3, 8, 12, 60),
        ex("Dumbbell_Bicep_Curl", 2, 10, 15, 60),
        ex("Triceps_Pushdown_-_Rope_Attachment", 2, 10, 15, 60)
      ] }
    ]
  },
  {
    id: "upper-lower",
    name: "Superior e inferior",
    short: "Superior/Inferior",
    days: 4,
    text: "Parte de cima e parte de baixo alternadas, quatro treinos por semana.",
    plans: [
      { name: "Superior", exercises: [
        ex("Barbell_Bench_Press_-_Medium_Grip", 4, 6, 10, 120),
        ex("Bent_Over_Barbell_Row", 4, 6, 10, 120),
        ex("Dumbbell_Shoulder_Press", 3, 8, 12, 90),
        ex("Wide-Grip_Lat_Pulldown", 3, 8, 12, 90),
        ex("Dumbbell_Bicep_Curl", 2, 10, 12, 60),
        ex("Triceps_Pushdown", 2, 10, 12, 60)
      ] },
      { name: "Inferior", exercises: [
        ex("Barbell_Squat", 4, 6, 10, 150),
        ex("Romanian_Deadlift", 3, 8, 12, 120),
        ex("Leg_Press", 3, 10, 12, 120),
        ex("Seated_Leg_Curl", 3, 10, 12, 60),
        ex("Standing_Calf_Raises", 4, 10, 15, 60),
        ex("Crunches", 3, 12, 20, 60)
      ] }
    ]
  },
  {
    id: "ppl",
    name: "Push, Pull, Legs",
    short: "Push/Pull/Legs",
    days: 3,
    text: "Empurrar, puxar e pernas. Rode três ou seis vezes por semana.",
    plans: [
      { name: "Push · Empurrar", exercises: [
        ex("Barbell_Bench_Press_-_Medium_Grip", 4, 6, 10, 120),
        ex("Standing_Military_Press", 3, 6, 10, 120),
        ex("Incline_Dumbbell_Press", 3, 8, 12, 90),
        ex("Side_Lateral_Raise", 3, 12, 15, 60),
        ex("Triceps_Pushdown", 3, 10, 12, 60)
      ] },
      { name: "Pull · Puxar", exercises: [
        ex("Barbell_Deadlift", 3, 5, 8, 180),
        ex("Pullups", 3, 6, 10, 120),
        ex("Seated_Cable_Rows", 3, 8, 12, 90),
        ex("Face_Pull", 3, 12, 15, 60),
        ex("Barbell_Curl", 3, 8, 12, 60)
      ] },
      { name: "Legs · Pernas", exercises: [
        ex("Barbell_Squat", 4, 6, 10, 150),
        ex("Romanian_Deadlift", 3, 8, 12, 120),
        ex("Leg_Press", 3, 10, 12, 120),
        ex("Leg_Extensions", 3, 12, 15, 60),
        ex("Seated_Leg_Curl", 3, 10, 12, 60),
        ex("Standing_Calf_Raises", 4, 10, 15, 60)
      ] }
    ]
  }
];

export const getTemplate = (id) => TEMPLATES.find((t) => t.id === id) || null;

// Monta as fichas e a rotina (sequência A/B/C…) de um modelo. `newId(prefixo)` vem de core/ids.js.
// Devolve registros sem profileId/order: quem grava (savePlan/saveProgram) completa.
export function buildTemplate(template, { newId }) {
  const plans = template.plans.map((plan) => ({
    id: newId("ficha"),
    name: plan.name,
    note: "",
    templateId: template.id,
    exercises: plan.exercises.map((e) => ({ id: e.id, sets: e.sets, reps: e.repsMax, repsMin: e.repsMin, repsMax: e.repsMax, rest: e.rest, weight: 0, note: "" }))
  }));
  const program = { id: newId("plano"), name: template.name, mode: "sequence", slots: plans.map((p) => p.id), next: 0, templateId: template.id };
  return { plans, program };
}
