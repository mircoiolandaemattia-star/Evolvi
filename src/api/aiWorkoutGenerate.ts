import { z } from "zod";
import { prisma } from "../lib/prisma";
import { assertPremium, recordAiUsage } from "./lib/aiAccess";
import { aiWorkoutPlanSchema } from "./lib/aiSchemas";
import { generateGemini } from "./lib/gemini";
import type { Handler } from "./types";
import { parse } from "./validate";

/**
 * Generazione di una scheda allenamento: obiettivo, livello, giorni
 * disponibili, attrezzatura ed eventuali opzioni aggiuntive scritte
 * dall'utente (testo libero, es. "focus su petto") → piano con giorni ed
 * esercizi, salvato direttamente come `workout_plans` (`source: "ai"`).
 *
 * Accesso: solo `users.subscription_status === "premium"`, riletto dalla
 * tabella ad ogni richiesta → altrimenti 403 `PREMIUM_REQUIRED`.
 * L'uso viene loggato **dopo** il salvataggio riuscito: un salvataggio che
 * fallisce non deve consumare la quota.
 */
const createBody = z.object({
  goal: z.string().trim().min(2).max(300),
  level: z.string().trim().max(60).default(""),
  days_per_week: z.number().int().min(1).max(7),
  equipment: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  /** Opzioni aggiuntive libere dell'utente (campo opzionale in fondo al form). */
  notes: z.string().trim().max(600).default(""),
  /** Nome del piano: se omesso si usa quello generato da Gemini. */
  name: z.string().trim().min(1).max(200).optional(),
});

const SYSTEM =
  "Sei un personal trainer che programma in multifrequenza. Ogni gruppo " +
  "muscolare va allenato 2-3 volte nella settimana: preferisci split full " +
  "body, upper/lower o push/pull/legs ripetuti, mai un muscolo lavorato una " +
  "sola volta a settimana. Componi schede realistiche e coerenti con " +
  "obiettivo, livello e attrezzatura indicati, mettendo in testa gli " +
  "esercizi composti, con serie, ripetizioni e riposi plausibili. " +
  "Rispondi esclusivamente con JSON valido, " +
  "senza testo fuori dal JSON e senza markdown.";

/**
 * Split consigliato in funzione dei giorni richiesti: passa nel prompt così
 * il modello riparte da una struttura a multifrequenza invece di dividere i
 * muscoli in sedute singole (il classico errore delle schede generate).
 */
function splitSuggestion(days: number): string {
  switch (days) {
    case 1:
      return "1 giorno → full body: tutti i gruppi principali in un'unica seduta.";
    case 2:
      return "2 giorni → full body A/B: ogni gruppo 2 volte a settimana.";
    case 3:
      return "3 giorni → full body A/B/C oppure Upper / Lower / Full body.";
    case 4:
      return "4 giorni → Upper / Lower ripetuti due volte.";
    case 5:
      return "5 giorni → Upper / Lower più Push, Pull, Legs.";
    case 6:
      return "6 giorni → Push, Pull, Legs ripetuti due volte.";
    default:
      return "7 giorni → Upper / Lower tre volte più un full body.";
  }
}

const PROMPT_FORMAT =
  'Rispondi SOLO con questo JSON: {"name":"Full body A/B", "days":[' +
  '{"name":"Giorno 1 — Full body","exercises":[{"name":"Squat", "sets":4, ' +
  '"reps":8,"rest_seconds":150,"notes":"scendere in 2 secondi"}]}]} ' +
  "— esattamente il numero di days richiesti, almeno 3 esercizi per giorno; " +
  "sets e reps sono numeri interi singoli (4 e 8), mai intervalli o stringhe " +
  'come "8-10" o "3x10": per le progressioni usa un solo numero. ' +
  "Non indicare i pesi (niente weight_kg): il carico non fa parte della " +
  "scheda generata e lo sceglie l'utente in palestra. rest_seconds e notes " +
  "sono opzionali. Nel name della scheda indica lo split usato.";

export const generateWorkout: Handler = async (req) => {
  const data = parse(createBody, req.body);

  // Gating premium: nessun valore arriva dal client, si legge il DB.
  await assertPremium(req.user_id);

  const generated = await generateGemini({
    schema: aiWorkoutPlanSchema,
    system: SYSTEM,
    prompt:
      `Obiettivo: ${data.goal}\n` +
      (data.level ? `Livello: ${data.level}\n` : "") +
      `Giorni a settimana: ${data.days_per_week}\n` +
      `Attrezzatura disponibile: ${data.equipment.length ? data.equipment.join(", ") : "nessuna indicazione"}\n` +
      (data.notes
        ? `Opzioni aggiuntive richieste dall'utente: rispettale, hanno ` +
          `priorità sulle linee guida generali. ${data.notes}\n`
        : "") +
      `Genera esattamente ${data.days_per_week} giorni.\n` +
      `Multifrequenza obbligatoria: ogni gruppo muscolare deve comparire 2 o ` +
      `3 volte nei giorni generati; i giorni possono ripetere gli stessi ` +
      `esercizi base (non creare uno split in cui un muscolo lavora una volta sola).\n` +
      `Split consigliato: ${splitSuggestion(data.days_per_week)}\n` +
      `Volume: 4-8 serie per gruppo muscolare in ogni seduta e 10-20 serie ` +
      `a settimana per i grandi gruppi.\n` +
      PROMPT_FORMAT,
    temperature: 0.6,
  });

  // Il piano generato diventa l'attivo: i precedenti vengono disattivati
  // nella stessa transazione, così non restano più piani "attivi" insieme.
  const [, plan] = await prisma.$transaction([
    prisma.workout_plans.updateMany({
      where: { user_id: req.user_id, is_active: true },
      data: { is_active: false },
    }),
    // Piano + giorni + esercizi in una sola scrittura annidata
    prisma.workout_plans.create({
      data: {
        user_id: req.user_id,
        name: data.name ?? generated.name,
        source: "ai",
        workout_days: {
          create: generated.days.map((day, dayIndex) => ({
            name: day.name,
            // Convenzione del client (lib/workoutQueries): 1 = lunedì …
            // 7 = domenica. Con day_order 0-based il primo giorno veniva
            // mappato due volte sul lunedì e uno dei due risultava invisibile
            // nella vista settimanale.
            day_order: dayIndex + 1,
            exercises: {
              create: day.exercises.map((exercise, exerciseIndex) => ({
                name: exercise.name,
                sets: exercise.sets,
                reps: exercise.reps,
                // Il carico non viene generato: una scheda AI non può sapere
                // quanto solleva l'utente, quindi resta vuoto e si compila in
                // palestra (o con la sincronizzazione di fine sessione).
                weight_kg: null,
                rest_seconds: exercise.rest_seconds ?? null,
                notes: exercise.notes ?? null,
                order_index: exerciseIndex,
              })),
            },
          })),
        },
      },
      // Stessa forma del GET /workout-plans/:id: giorni ed esercizi già ordinati
      include: {
        workout_days: {
          orderBy: { day_order: "asc" },
          include: { exercises: { orderBy: { order_index: "asc" } } },
        },
      },
    }),
  ]);

  await recordAiUsage(req.user_id, "workout_generation");
  return { status: 201, body: plan };
};
