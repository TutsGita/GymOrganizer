// O catálogo carrega depois da primeira tela: quem mostra um nome precisa ser avisado quando ele chega.
import { computed } from "@preact/signals";
import { expect, it } from "vitest";
import { exerciseName, getExercise, setCustomExercises } from "../src/catalog/catalog.js";

it("o nome na tela se atualiza quando o catálogo chega depois", () => {
  const name = computed(() => exerciseName("Incline_Dumbbell_Press"));
  const item = computed(() => getExercise("Incline_Dumbbell_Press"));
  expect(name.value).toBe("Incline Dumbbell Press");
  expect(item.value).toBeUndefined();
  setCustomExercises([{ id: "Incline_Dumbbell_Press", name: "Supino inclinado com halteres" }]);
  expect(name.value).toBe("Supino inclinado com halteres");
  expect(item.value.name).toBe("Supino inclinado com halteres");
});
