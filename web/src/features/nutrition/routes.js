// Páginas da pilha da frente C1 (nutrição e água), registradas em app/App.jsx.
import { openIn } from "../../app/router.js";
import { FoodPage } from "./food.jsx";
import { NutritionGoalsPage } from "./goals.jsx";
import { WaterPage } from "../health/water.jsx";
import { healthView } from "../health/screen.jsx";

export const NUTRITION_PAGES = { food: FoodPage, "nutrition-goals": NutritionGoalsPage, water: WaterPage };

// Atalhos para outras telas (ex.: Perfil › "Nutrição e água", que antes abria o legado).
export function openNutrition() {
  healthView.value = "nutrition";
  openIn("health", "health");
}
export const openWater = () => openIn("health", "water");
