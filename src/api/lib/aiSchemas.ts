import { z } from "zod";

/**
 * Strutture che Gemini deve restituire ai quattro endpoint `/api/ai/*`.
 *
 * Sono **gli stessi campi** delle tabelle di destinazione (food_items,
 * exercises → workout_days → workout_plans, food_items → meals →
 * diet_plans), così la risposta si salva o si mostra in conferma senza
 * adattamenti. `coerce.number()` accetta anche i numeri scritti come
 * stringa: Gemini a volte produce `"12"` invece di `12` e un rigetto qui
 * diventerebbe un errore 502 a ogni risposta altrimenti corretta.
 */
/**
 * I modelli recenti scrivono i numeri anche come intervalli ("8-10") o con
 * la virgola ("72,5"): `Number()` su "8-10" dà `NaN` e la scheda veniva
 * scartata per un dettaglio di formato. Qui si estrae il primo numero del
 * campo (8), lasciando a zod il controllo di range e interezza. Le stringhe
 * senza numeri (es. "corpo libero" su weight_kg) diventano `undefined`, così
 * un campo opzionale resta vuoto invece di fallire con NaN.
 */
function numericValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const match = value.replace(/,/g, ".").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : undefined;
}

const float = (max: number, min = 0) =>
  z.preprocess(numericValue, z.coerce.number().min(min).max(max));
const int = (min: number, max: number) =>
  z.preprocess(numericValue, z.coerce.number().int().min(min).max(max));

/**
 * Varianti opzionali: `nullable/optional` vanno **dentro** il preprocess,
 * così una stringa senza numeri ("corpo libero") resta `undefined` invece di
 * essere coercita a NaN dal numero interno.
 */
const optionalFloat = (max: number, min = 0) =>
  z.preprocess(
    numericValue,
    z.coerce.number().min(min).max(max).nullable().optional(),
  );
const optionalInt = (min: number, max: number) =>
  z.preprocess(
    numericValue,
    z.coerce.number().int().min(min).max(max).nullable().optional(),
  );

/** Riga `food_items` (il frontend la mostra in conferma prima di salvare). */
export const aiFoodItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity_g: float(10000),
  calories: int(0, 10000),
  protein_g: float(1000),
  carbs_g: float(1000),
  fat_g: float(1000),
});
export type AiFoodItem = z.output<typeof aiFoodItemSchema>;

/** Risposta di `POST /api/ai/meal-photo`: solo stime, nessun salvataggio. */
export const aiMealPhotoSchema = z.object({
  items: z.array(aiFoodItemSchema).max(40),
  notes: z.string().max(600).optional(),
});
export type AiMealPhotoResult = z.output<typeof aiMealPhotoSchema>;

/** Riga `exercises`. */
export const aiExerciseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sets: int(1, 30),
  reps: int(1, 300),
  weight_kg: optionalFloat(1000),
  rest_seconds: optionalInt(0, 1800),
  notes: z.string().max(500).nullable().optional(),
});

/** Riga `workout_days` con gli esercizi annidati. */
export const aiWorkoutDaySchema = z.object({
  name: z.string().trim().min(1).max(120),
  exercises: z.array(aiExerciseSchema).min(1).max(30),
});

/** Piano generato: corrisponde a `workout_plans` + giorni + esercizi. */
export const aiWorkoutPlanSchema = z.object({
  name: z.string().trim().min(1).max(200),
  days: z.array(aiWorkoutDaySchema).min(1).max(7),
});
export type AiWorkoutPlan = z.output<typeof aiWorkoutPlanSchema>;

/** Pasto generato: `meals` con gli alimenti annidati. */
export const aiMealSchema = z.object({
  meal_type: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  name: z.string().trim().max(120).optional(),
  foods: z.array(aiFoodItemSchema).min(1).max(20),
});

/** Dieta generata: corrisponde a `diet_plans` + pasti + alimenti. */
export const aiDietPlanSchema = z.object({
  name: z.string().trim().min(1).max(200),
  daily_calorie_target: optionalInt(0, 20000),
  protein_g: optionalInt(0, 2000),
  carbs_g: optionalInt(0, 3000),
  fat_g: optionalInt(0, 1000),
  meals: z.array(aiMealSchema).min(1).max(8),
});
export type AiDietPlan = z.output<typeof aiDietPlanSchema>;

/**
 * Risposta di `POST /api/ai/file-read`: la struttura estratta dal file,
 * distinta tra scheda e dieta, restituita per conferma (nessun salvataggio).
 */
export const aiFileReadSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("workout"),
    workout: aiWorkoutPlanSchema,
    notes: z.string().max(600).optional(),
  }),
  z.object({
    kind: z.literal("diet"),
    diet: aiDietPlanSchema,
    notes: z.string().max(600).optional(),
  }),
]);
export type AiFileReadResult = z.output<typeof aiFileReadSchema>;
