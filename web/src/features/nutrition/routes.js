// Páginas da pilha da frente C1 (nutrição e água), registradas em app/App.jsx.
import { FoodPage } from "./food.jsx";
import { NutritionGoalsPage } from "./goals.jsx";
import { WaterPage } from "../health/water.jsx";

export const NUTRITION_PAGES = { food: FoodPage, "nutrition-goals": NutritionGoalsPage, water: WaterPage };
