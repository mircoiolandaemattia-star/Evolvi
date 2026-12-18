import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  DayOfWeek,
  Exercise,
  PerformedExercise,
  PerformedSet,
  WorkoutDay,
  WorkoutPlan,
  WorkoutSession,
} from "@/types";
import { api } from "./api";
import { MOCK_EXERCISE_LIBRARY, WEEKDAYS } from "./mock-data";
import { getUpdateRepsInPlan } from "./workoutSettings";

/**
 * Righe dell'API per la scheda (snake_case, come il DB) e conversione
 * verso i tipi dell'app: è l'unico posto che conosce entrambe le forme,
 * le schermate lavorano solo con i tipi di `@/types`.
 */
export interface ApiWorkoutPlan {
  id: string;
  user_id: string;
  name: string;
  source: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiExercise {
  id: string;
  workout_day_id: string;
  name: string;
  sets: number;
  reps: number;
  weight_kg: number | null;
  rest_seconds: number | null;
  order_index: number;
  notes: string | null;
}

export interface ApiWorkoutDay {
  id: string;
  workout_plan_id: string;
  name: string;
  day_order: number;
  created_at: string;
}

/** Risposta di GET /workout-plans/:id: giorni ed esercizi annidati. */
export interface ApiWorkoutPlanDetail extends ApiWorkoutPlan {
  workout_days: (ApiWorkoutDay & { exercises: ApiExercise[] })[];
}

export interface ApiWorkoutSession {
  id: string;
  user_id: string;
  workout_plan_id: string | null;
  workout_day_id: string | null;
  started_at: string;
  completed_at: string | null;
  performed_data: unknown;
  notes: string | null;
}

/* ------------------------------ Conversioni ------------------------------ */

/**
 * Convenzione giorno ↔ settimana: il backend ordina i giorni con
 * `day_order` (non conosce i giorni della settimana), quindi il client
 * usa 1 = lunedì … 7 = domenica. È la stessa numerazione che viene
 * inviata in scrittura.
 */
export function weekdayToDayOrder(weekday: DayOfWeek): number {
  return WEEKDAYS.indexOf(weekday) + 1;
}

/** Valori fuori intervallo (dati anomali) degradano sul primo giorno. */
export function dayOrderToWeekday(dayOrder: number): DayOfWeek {
  const index = Math.min(Math.max(dayOrder, 1), WEEKDAYS.length) - 1;
  return WEEKDAYS[index];
}

/** Gruppi muscolari ricavati dagli esercizi che l'app riconosce. */
function deriveMuscleGroups(exercises: ApiExercise[]): string[] {
  const groups = new Set<string>();
  for (const exercise of exercises) {
    const template = MOCK_EXERCISE_LIBRARY.find(
      (item) => item.name.toLowerCase() === exercise.name.toLowerCase(),
    );
    template?.muscleGroups.forEach((group) => groups.add(group));
  }
  return [...groups];
}

function mapExercise(row: ApiExercise): Exercise {
  return {
    id: row.id,
    dayId: row.workout_day_id,
    name: row.name,
    sets: row.sets,
    reps: row.reps,
    weightKg: row.weight_kg ?? 0,
    order: row.order_index,
    // Servono al form di modifica: senza questi due campi ogni modifica
    // avrebbe cancellato riposi e note della scheda generata.
    restSeconds: row.rest_seconds,
    notes: row.notes,
  };
}

function mapDay(row: ApiWorkoutDay & { exercises: ApiExercise[] }): WorkoutDay {
  return {
    id: row.id,
    planId: row.workout_plan_id,
    dayOfWeek: dayOrderToWeekday(row.day_order),
    name: row.name,
    muscleGroups: deriveMuscleGroups(row.exercises),
    // Nessuna colonna "riposo" nel DB: un giorno senza esercizi è recupero.
    isRestDay: row.exercises.length === 0,
    exercises: row.exercises.map(mapExercise),
  };
}

function mapPlan(row: ApiWorkoutPlan): WorkoutPlan {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    source: row.source,
    isActive: row.is_active,
    createdAt: row.created_at,
    // La lista non include i giorni: servono dal dettaglio.
    days: [],
  };
}

function mapPlanDetail(row: ApiWorkoutPlanDetail): WorkoutPlan {
  return { ...mapPlan(row), days: row.workout_days.map(mapDay) };
}

/** Solo le sessioni chiuse entrano nello storico (hanno una durata). */
function mapSession(row: ApiWorkoutSession): WorkoutSession | null {
  if (!row.completed_at) return null;
  const durationMinutes = Math.max(
    1,
    Math.round((Date.parse(row.completed_at) - Date.parse(row.started_at)) / 60000),
  );
  return {
    id: row.id,
    userId: row.user_id,
    planId: row.workout_plan_id ?? "",
    dayId: row.workout_day_id ?? "",
    startedAt: row.started_at,
    endedAt: row.completed_at,
    durationMinutes,
    // Nessuna kcal: il backend non le calcola, il badge resta assente.
    performed: parsePerformed(row.performed_data),
  };
}

/**
 * `performed_data` è Json: qui viene ricondotto ai tipi dell'app, scartando
 * ogni riga malformata invece di rompere l'intera lista storico. Le sessioni
 * senza dettagli (o create da client vecchi) tornano `undefined`.
 */
function parsePerformed(raw: unknown): PerformedExercise[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const entries: PerformedExercise[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.exercise_id !== "string" || !Array.isArray(row.sets)) continue;
    const sets: PerformedSet[] = [];
    for (const setRow of row.sets) {
      if (!setRow || typeof setRow !== "object") continue;
      const set = setRow as Record<string, unknown>;
      if (typeof set.reps !== "number") continue;
      const weight = typeof set.weight_kg === "number" ? set.weight_kg : undefined;
      sets.push({ reps: set.reps, ...(weight != null ? { weightKg: weight } : {}) });
    }
    entries.push({
      exerciseId: row.exercise_id,
      sets,
      ...(typeof row.name === "string" && row.name ? { name: row.name } : {}),
      ...(row.replaced === true ? { replaced: true } : {}),
    });
  }
  return entries.length > 0 ? entries : undefined;
}

/* -------------------------------- Query ---------------------------------- */

export const workoutKeys = {
  all: ["workout"] as const,
  plans: ["workout", "plans"] as const,
  detail: (planId: string) => ["workout", "detail", planId] as const,
  sessions: ["workout", "sessions"] as const,
};

/** Lista dei piani, più recente in cima (GET /workout-plans). */
export function useWorkoutPlans() {
  return useQuery({
    queryKey: workoutKeys.plans,
    queryFn: () => api.get<ApiWorkoutPlan[]>("/workout-plans"),
    select: (rows) => rows.map(mapPlan),
  });
}

/** Dettaglio con giorni/esercizi annidati; nessun piano → query disattiva. */
export function useWorkoutPlan(planId: string | null | undefined) {
  return useQuery({
    queryKey: workoutKeys.detail(planId ?? "none"),
    queryFn: () => api.get<ApiWorkoutPlanDetail>(`/workout-plans/${planId}`),
    enabled: !!planId,
    select: mapPlanDetail,
  });
}

/** Storico delle sessioni completate (GET /workout-sessions). */
export function useWorkoutSessions() {
  return useQuery({
    queryKey: workoutKeys.sessions,
    queryFn: () => api.get<ApiWorkoutSession[]>("/workout-sessions"),
    select: (rows) =>
      rows.map(mapSession).filter((row): row is WorkoutSession => row !== null),
  });
}

/* ------------------------------- Mutazioni ------------------------------- */

export interface SaveWorkoutDayInput {
  /** Piano esistente; null = primo giorno: il piano viene creato qui. */
  planId: string | null;
  dayOfWeek: DayOfWeek;
  name: string;
  exercises: { name: string; sets: number; reps: number; weightKg: number }[];
}

/**
 * Salva un giorno della settimana: piano (se serve) → sostituzione di un
 * eventuale giorno dello stesso weekday → esercizi in ordine.
 * Restituisce piano e giorno creati, così la schermata sa dove reagire.
 */
export function useSaveWorkoutDay() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      input: SaveWorkoutDayInput,
    ): Promise<{ planId: string; dayId: string }> => {
      // 1. Primo giorno di un utente senza piano: lo creiamo qui.
      let planId = input.planId;
      if (!planId) {
        const plan = await api.post<ApiWorkoutPlan>("/workout-plans", {
          name: "La mia scheda",
          source: "manual",
        });
        planId = plan.id;
      }

      // 2. Un giorno per weekday: se ce n'è già uno va sostituito.
      //    (Dal dettaglio in cache, o da una GET al volo se non c'è.)
      const dayOrder = weekdayToDayOrder(input.dayOfWeek);
      const detail =
        queryClient.getQueryData<ApiWorkoutPlanDetail>(workoutKeys.detail(planId)) ??
        (await api.get<ApiWorkoutPlanDetail>(`/workout-plans/${planId}`));
      const existing = detail.workout_days.find((day) => day.day_order === dayOrder);
      if (existing) {
        // Le sessioni collegate sopravvivono: il FK su workout_days è SetNull.
        await api.delete(`/workout-days/${existing.id}`);
      }

      const day = await api.post<ApiWorkoutDay>("/workout-days", {
        workout_plan_id: planId,
        name: input.name,
        day_order: dayOrder,
      });

      // 3. Esercizi in parallelo: l'ordine è esplicito in order_index.
      await Promise.all(
        input.exercises.map((exercise, index) =>
          api.post("/exercises", {
            workout_day_id: day.id,
            name: exercise.name,
            sets: exercise.sets,
            reps: exercise.reps,
            ...(exercise.weightKg > 0 ? { weight_kg: exercise.weightKg } : {}),
            order_index: index + 1,
          }),
        ),
      );

      return { planId, dayId: day.id };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workoutKeys.all }),
  });
}

export interface EditExerciseInput {
  /** Id esistente: assente = esercizio nuovo da inserire. */
  id?: string | null;
  name: string;
  sets: number;
  reps: number;
  weightKg: number;
  restSeconds?: number | null;
  notes?: string | null;
}

export interface EditWorkoutDayInput {
  dayId: string;
  /** Piano di appartenenza: serve per leggere gli altri giorni. */
  planId: string;
  dayOfWeek: DayOfWeek;
  name: string;
  exercises: EditExerciseInput[];
}

/**
 * Modifica un giorno **senza** ricrearlo: il giorno viene aggiornato
 * (nome e posizione in settimana) e gli esercizi vengono aggiunti,
 * aggiornati o cancellati uno per uno.
 *
 * È la differenza sostanziale con la creazione (che fa delete + create):
 * qui il giorno tiene il suo id, quindi le sessioni storiche restano
 * collegate e il nome in "Storico sessioni" non va perso.
 */
export function useUpdateWorkoutDay() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: EditWorkoutDayInput): Promise<{ dayId: string }> => {
      const targetOrder = weekdayToDayOrder(input.dayOfWeek);
      const detail =
        queryClient.getQueryData<ApiWorkoutPlanDetail>(workoutKeys.detail(input.planId)) ??
        (await api.get<ApiWorkoutPlanDetail>(`/workout-plans/${input.planId}`));
      const current = detail.workout_days.find((day) => day.id === input.dayId);
      const previousOrder = current?.day_order ?? targetOrder;

      // Il posto di destinazione è già occupato: si scambiano i due giorni
      // invece di cancellarne uno (le sessioni di entrambi restano valide).
      const occupant = detail.workout_days.find(
        (day) => day.day_order === targetOrder && day.id !== input.dayId,
      );
      if (occupant) {
        await api.put(`/workout-days/${occupant.id}`, { day_order: previousOrder });
      }
      await api.put(`/workout-days/${input.dayId}`, {
        name: input.name,
        day_order: targetOrder,
      });

      // 1..n in ordine di riga: l'ordine nel form è l'ordine di salvataggio.
      const existingIds = new Set(
        detail.workout_days.find((day) => day.id === input.dayId)?.exercises.map((e) => e.id) ?? [],
      );
      const keptIds = new Set<string>();

      // Aggiornamenti **in serie**: il pool del backend (Render free +
      // pooler Supabase) sotto carico concorrente risponde 500 a una parte
      // delle richieste. Una alla volta il salvataggio è affidabile; con
      // pochi esercizi il tempo resta di pochi secondi.
      for (const [index, exercise] of input.exercises.entries()) {
        const body = {
          name: exercise.name,
          sets: exercise.sets,
          reps: exercise.reps,
          // Il backend accetta solo numeri (mai null): 0 = "cancellato",
          // la stessa semantica che usano le schermate in lettura.
          weight_kg: Math.max(0, exercise.weightKg),
          rest_seconds: Math.max(0, exercise.restSeconds ?? 0),
          notes: (exercise.notes ?? "").trim(),
          order_index: index + 1,
        };
        if (exercise.id && existingIds.has(exercise.id)) {
          keptIds.add(exercise.id);
          await api.put(`/exercises/${exercise.id}`, body);
        } else {
          await api.post("/exercises", { workout_day_id: input.dayId, ...body });
        }
      }

      // Cancellati solo dopo il salvataggio: un errore non perde i dati.
      const removed = [...existingIds].filter((id) => !keptIds.has(id));
      for (const id of removed) {
        await api.delete(`/exercises/${id}`);
      }

      return { dayId: input.dayId };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workoutKeys.all }),
  });
}

/**
 * Cancella un giorno: le sessioni collegate sopravvivono (FK SetNull),
 * gli esercizi cadono in cascata.
 */
export function useDeleteWorkoutDay() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dayId: string) => api.delete(`/workout-days/${dayId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workoutKeys.all }),
  });
}

/** Rinomina il piano (PUT /workout-plans/:id). */
export function useUpdateWorkoutPlan() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { planId: string; name: string }) =>
      api.put<ApiWorkoutPlan>(`/workout-plans/${input.planId}`, { name: input.name }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workoutKeys.all }),
  });
}

export interface SaveWorkoutPlanInput {
  name: string;
  source: "ai" | "upload" | "manual";
  days: {
    name: string;
    exercises: {
      name: string;
      sets: number;
      reps: number;
      weightKg: number;
      restSeconds?: number | null;
      notes?: string | null;
    }[];
  }[];
}

/**
 * Salva un'intera scheda (piano → giorni → esercizi) in sequenza.
 *
 * Serve all'importazione di un file: la bozza è multi-giorno e non
 * corrisponde ai giorni scelti dal form manuale, quindi occupa un piano
 * nuovo con i giorni in fila da 1 (stessa convenzione 1 = lunedì di
 * `weekdayToDayOrder`, altrimenti il primo giorno collasserebbe sul
 * lunedì con il secondo). Il primo id tornato serve alla schermata per
 * aprire il giorno appena creato.
 */
export function useSaveWorkoutPlan() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      input: SaveWorkoutPlanInput,
    ): Promise<{ planId: string; firstDayId: string }> => {
      // 1. Un piano nuovo: diventa l'attivo e disattiva i precedenti
      //    (l'invariante è applicata dal backend nella stessa transazione).
      const plan = await api.post<ApiWorkoutPlan>("/workout-plans", {
        name: input.name,
        source: input.source,
      });

      // 2. Giorni in fila da 1, poi gli esercizi di ciascuno in ordine.
      let firstDayId = "";
      for (const [index, day] of input.days.entries()) {
        const createdDay = await api.post<ApiWorkoutDay>("/workout-days", {
          workout_plan_id: plan.id,
          name: day.name,
          day_order: index + 1,
        });
        if (index === 0) firstDayId = createdDay.id;
        await Promise.all(
          day.exercises.map((exercise, exerciseIndex) =>
            api.post("/exercises", {
              workout_day_id: createdDay.id,
              name: exercise.name,
              sets: exercise.sets,
              reps: exercise.reps,
              ...(exercise.weightKg > 0 ? { weight_kg: exercise.weightKg } : {}),
              ...(exercise.restSeconds != null ? { rest_seconds: exercise.restSeconds } : {}),
              ...(exercise.notes ? { notes: exercise.notes } : {}),
              order_index: exerciseIndex + 1,
            }),
          ),
        );
      }

      return { planId: plan.id, firstDayId };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workoutKeys.all }),
  });
}

export interface CreateWorkoutSessionInput {
  planId: string;
  dayId: string;
  startedAt: Date;
  completedAt: Date;
  /**
   * Serie effettivamente svolte: [{exercise_id, name?, replaced?,
   * sets: [{reps, weight_kg?}]}]. `name` dicitura della scheda al momento
   * della sessione, `replaced` segnala un esercizio sostituito al volo.
   */
  performed: {
    exercise_id: string;
    name?: string;
    replaced?: boolean;
    sets: { reps: number; weight_kg?: number }[];
  }[];
}

/** Registra la sessione chiusa (POST /workout-sessions). */
export function useCreateWorkoutSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateWorkoutSessionInput): Promise<ApiWorkoutSession> => {
      const session = await api.post<ApiWorkoutSession>("/workout-sessions", {
        workout_plan_id: input.planId,
        workout_day_id: input.dayId,
        started_at: input.startedAt.toISOString(),
        completed_at: input.completedAt.toISOString(),
        performed_data: input.performed,
      });
      // Il carico usato in sessione diventa sempre il nuovo peso della scheda;
      // le ripetizioni si aggiornano solo se la preferenza lo consente.
      await applySessionUpdates(input.performed);
      return session;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workoutKeys.all }),
  });
}

/**
 * Riallinea la scheda a quello che l'utente ha davvero svolto: il peso
 * diventa sempre il carico più alto tra le serie completate (il "peso di
 * lavoro"). Le ripetizioni diventano quelle più alte **solo** se la
 * preferenza "aggiorna reps nella scheda" è attiva; altrimenti restano
 * quelle prescritte e la sessione mostra a parte la volta precedente.
 *
 * Gli esercizi **sostituiti** in sessione sono esclusi: il loro carico e le
 * loro ripetizioni appartengono a un altro movimento e non devono diventare
 * la prescrizione della riga originale.
 *
 * Gli aggiornamenti sono **in serie**: il pool del backend (Render free +
 * pooler Supabase) sotto carico concorrente può rispondere 500 a una parte
 * delle richieste, e qui basta una PUT per esercizio. È best-effort: se la
 * riga è stata nel frattempo eliminata o riscritta (404/409) la sessione
 * resta salvata e la scheda semplicemente non cambia.
 */
async function applySessionUpdates(
  performed: CreateWorkoutSessionInput["performed"],
): Promise<void> {
  const updateReps = getUpdateRepsInPlan();

  for (const entry of performed) {
    if (entry.replaced) continue;

    const patch: { weight_kg?: number; reps?: number } = {};

    const weights = entry.sets
      .map((set) => set.weight_kg)
      .filter((weight): weight is number => typeof weight === "number" && weight > 0);
    if (weights.length > 0) patch.weight_kg = Math.max(...weights);

    if (updateReps) {
      // Le serie completate senza un valore valido restano fuori: `reps` deve
      // essere almeno 1, altrimenti l'API rifiuta l'intero aggiornamento.
      const reps = entry.sets.map((set) => set.reps).filter((value) => value > 0);
      if (reps.length > 0) patch.reps = Math.max(...reps);
    }

    if (Object.keys(patch).length === 0) continue;
    await api.put(`/exercises/${entry.exercise_id}`, patch).catch(() => undefined);
  }
}

/* --------------------------- Segnale "fatto" ----------------------------- */

/**
 * Indica alla Scheda che una sessione è appena stata salvata, per il
 * banner "Allenamento completato!" (consumato una volta sola).
 */
let completedNotice = false;

export function markWorkoutCompleted(): void {
  completedNotice = true;
}

export function consumeWorkoutCompletedNotice(): boolean {
  const value = completedNotice;
  completedNotice = false;
  return value;
}
