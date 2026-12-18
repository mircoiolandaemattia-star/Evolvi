import { useSyncExternalStore } from "react";
import { getJson, setJson } from "./storage";

/**
 * Preferenza in-app "aggiorna reps nella scheda", salvata sul dispositivo.
 *
 * Accesa: a fine allenamento le ripetizioni più alte svolte sostituiscono
 * quelle prescritte nella scheda (insieme al peso, che si aggiorna sempre).
 * Spenta: la scheda resta com'è e la sessione mostra a parte "prec. N".
 * Il default è spento, così un salvataggio non modifica la scheda da solo.
 */
const STORAGE_KEY = "evolvi_update_reps_in_plan";

/** Valore corrente (aggiornato da `loadUpdateRepsInPlan` all'avvio). */
let enabled = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** Legge la preferenza da disco la prima volta (all'avvio dell'app). */
export async function loadUpdateRepsInPlan(): Promise<void> {
  const stored = await getJson<boolean>(STORAGE_KEY);
  if (typeof stored === "boolean" && stored !== enabled) {
    enabled = stored;
    emit();
  }
}

/** Cambia e persiste la preferenza. */
export async function setUpdateRepsInPlan(value: boolean): Promise<void> {
  enabled = value;
  emit();
  try {
    await setJson(STORAGE_KEY, value);
  } catch {
    // AsyncStorage non disponibile (es. storage di browser bloccato):
    // la preferenza resta valida per questa sessione.
  }
}

/** Valore corrente per il salvataggio della sessione (lettura sincrona). */
export function getUpdateRepsInPlan(): boolean {
  return enabled;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Preferenza corrente per la UI (SSR: false). */
export function useUpdateRepsInPlan(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => enabled,
    () => false,
  );
}
