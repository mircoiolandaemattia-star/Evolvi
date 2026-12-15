import { Platform } from "react-native";
import type { DayOfWeek, WorkoutDay } from "@/types";
import { getDayLabel, MOCK_EXERCISE_LIBRARY, WEEKDAYS } from "./mock-data";

/**
 * Esportazione della scheda in PDF.
 *
 * Il documento viene costruito come HTML print-friendly (nessuna risorsa
 * esterna, font di sistema) e poi:
 * - su iOS/Android diventa un vero PDF nella cache, condiviso col foglio
 *   di sistema (Salva su File, Invia, Stampa…);
 * - sul web si apre in una nuova scheda e parte la stampa del browser:
 *   da lì "Salva come PDF" produce il file.
 *
 * Il contenuto è sempre la scheda intera (lunedì → domenica), inclusi i
 * giorni di recupero e quelli senza allenamento previsto.
 */

export type WorkoutPlanPdfInput = {
  planName: string;
  /** Sette voci, lunedì → domenica; `null` = nessun allenamento previsto. */
  days: (WorkoutDay | null)[];
  /** Data stampata in testa; passarla rende il risultato riproducibile. */
  generatedAt?: Date;
};

const DATE_FORMATTER = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Testo utente (nomi, note) → HTML sicuro. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

/**
 * Nomi che indicano un esercizio davvero a corpo libero anche quando non
 * arrivano dalla libreria interna (es. esercizi generati o importati):
 * dip, trazioni, flessioni, plank… Un carico lasciato vuoto su "Panca
 * piana" non deve invece diventare "Corpo libero".
 */
const BODYWEIGHT_NAME_PATTERN =
  /\b(flessioni|push[- ]?ups?|dips?|trazioni|pull[- ]?ups?|chin[- ]?ups?|plank|crunch(es)?|sit[- ]?ups?|burpees?|muscle[- ]?ups?|hollow|superman)\b/i;

/**
 * Vero solo per gli esercizi che si svolgono senza carico esterno. La
 * libreria interna li marca "corpo-libero" con peso 0; per i nomi fuori
 * libreria si usa un elenco di parole chiave. Un esercizio con carico
 * esterno impostato resta sempre "kg", anche se il nome somiglia.
 */
function isBodyweightExercise(name: string, weightKg: number): boolean {
  if (weightKg > 0) return false;
  const normalized = name.trim().toLowerCase();
  const template = MOCK_EXERCISE_LIBRARY.find(
    (item) => item.name.toLowerCase() === normalized,
  );
  if (template) {
    return template.equipment.includes("corpo-libero") && template.weightKg <= 0;
  }
  return BODYWEIGHT_NAME_PATTERN.test(name);
}

/**
 * Carico da stampare: vuoto quando non è indicato nulla, "Corpo libero"
 * solo per gli esercizi che davvero non hanno carico esterno.
 */
function formatWeight(name: string, weightKg: number): string {
  if (weightKg > 0) return `${weightKg} kg`;
  return isBodyweightExercise(name, weightKg) ? "Corpo libero" : "";
}

function formatRest(restSeconds?: number | null): string {
  if (!restSeconds || restSeconds <= 0) return "—";
  if (restSeconds < 60) return `${restSeconds} s`;
  const minutes = Math.floor(restSeconds / 60);
  const seconds = restSeconds % 60;
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
}

function renderExerciseRows(day: WorkoutDay): string {
  return day.exercises
    .map((exercise) => {
      const note = exercise.notes?.trim();
      return `
        <tr>
          <td class="exercise">
            <span class="exercise-name">${escapeHtml(exercise.name)}</span>
            ${note ? `<span class="note">${escapeHtml(note)}</span>` : ""}
          </td>
          <td class="num">${exercise.sets}</td>
          <td class="num">${exercise.reps}</td>
          <td class="num">${escapeHtml(formatWeight(exercise.name, exercise.weightKg))}</td>
          <td class="num">${escapeHtml(formatRest(exercise.restSeconds))}</td>
        </tr>`;
    })
    .join("");
}

function renderDay(day: WorkoutDay | null, weekday: DayOfWeek): string {
  const weekdayLabel = getDayLabel(weekday);

  if (!day) {
    return `
      <section class="day empty">
        <div class="day-head">
          <div>
            <div class="weekday">${escapeHtml(weekdayLabel)}</div>
            <h2>Nessun allenamento previsto</h2>
          </div>
          <span class="badge">Riposo</span>
        </div>
      </section>`;
  }

  if (day.isRestDay) {
    return `
      <section class="day empty">
        <div class="day-head">
          <div>
            <div class="weekday">${escapeHtml(weekdayLabel)}</div>
            <h2>${escapeHtml(day.name)}</h2>
          </div>
          <span class="badge">Recupero</span>
        </div>
      </section>`;
  }

  const muscles = day.muscleGroups
    .map((group) => `<span class="chip">${escapeHtml(group)}</span>`)
    .join("");
  const exerciseCount = `${day.exercises.length} ${
    day.exercises.length === 1 ? "esercizio" : "esercizi"
  }`;

  return `
    <section class="day">
      <div class="day-head">
        <div>
          <div class="weekday">${escapeHtml(weekdayLabel)}</div>
          <h2>${escapeHtml(day.name)}</h2>
          ${muscles ? `<div class="chips">${muscles}</div>` : ""}
        </div>
        <span class="badge">${exerciseCount}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>Esercizio</th>
            <th class="num">Serie</th>
            <th class="num">Rip.</th>
            <th class="num">Carico</th>
            <th class="num">Recupero</th>
          </tr>
        </thead>
        <tbody>${renderExerciseRows(day)}</tbody>
      </table>
    </section>`;
}

/** Documento HTML completo: è l'unica sorgente del PDF (nativo e web). */
export function buildWorkoutPlanHtml({
  planName,
  days,
  generatedAt = new Date(),
}: WorkoutPlanPdfInput): string {
  const orderedDays = WEEKDAYS.map((weekday, index) => ({ weekday, day: days[index] ?? null }));
  const trainingDays = orderedDays.filter(({ day }) => day && !day.isRestDay).length;
  const totalExercises = orderedDays.reduce(
    (sum, { day }) => sum + (day && !day.isRestDay ? day.exercises.length : 0),
    0,
  );
  const daysLabel = `${trainingDays} ${trainingDays === 1 ? "giorno" : "giorni"} di allenamento`;
  const exercisesLabel = `${totalExercises} ${totalExercises === 1 ? "esercizio" : "esercizi"}`;
  const title = `Scheda - ${planName}`;

  return `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    @page { size: A4; margin: 13mm 12mm; }
    html, body { margin: 0; padding: 0; background: #ffffff; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #0f172a;
      font-size: 10.5px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .hero {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 24px;
      padding-bottom: 12px;
      margin-bottom: 18px;
      border-bottom: 2px solid #f97316;
    }
    .brand {
      color: #f97316;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.22em;
      text-transform: uppercase;
    }
    h1 {
      margin: 4px 0 0;
      font-size: 24px;
      line-height: 1.12;
      letter-spacing: -0.02em;
      overflow-wrap: anywhere;
    }
    .meta { margin-top: 5px; color: #64748b; font-size: 10px; }
    .stamp { color: #64748b; font-size: 9.5px; text-align: right; white-space: nowrap; }
    .stamp strong { display: block; color: #0f172a; font-size: 11px; }
    .day {
      margin-bottom: 10px;
      padding: 11px 13px 12px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      break-inside: avoid;
    }
    .day.empty { border-style: dashed; background: #f8fafc; }
    .day.empty .day-head { margin-bottom: 0; }
    .day-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 9px;
    }
    .weekday {
      color: #f97316;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
    }
    h2 { margin: 2px 0 0; font-size: 14px; line-height: 1.25; }
    .chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
    .chip {
      padding: 1px 7px;
      border-radius: 999px;
      background: #fff7ed;
      color: #c2410c;
      font-size: 8.5px;
      font-weight: 600;
    }
    .badge {
      flex-shrink: 0;
      padding: 2px 8px;
      border-radius: 999px;
      background: #f1f5f9;
      color: #475569;
      font-size: 8.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    table { width: 100%; border-collapse: collapse; }
    th {
      padding: 0 6px 5px;
      border-bottom: 1px solid #e2e8f0;
      color: #94a3b8;
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      text-align: left;
    }
    td {
      padding: 6px;
      border-top: 1px solid #f1f5f9;
      vertical-align: top;
    }
    tr:first-child td { border-top: 0; }
    .num { text-align: center; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .exercise-name { display: block; font-weight: 600; overflow-wrap: anywhere; }
    .note {
      display: block;
      margin-top: 1px;
      color: #64748b;
      font-size: 9px;
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .foot {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      margin-top: 14px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      color: #94a3b8;
      font-size: 8.5px;
    }
    @media print {
      .day { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <header class="hero">
    <div>
      <div class="brand">Evolvi</div>
      <h1>${escapeHtml(planName)}</h1>
      <div class="meta">${daysLabel} · ${exercisesLabel}</div>
    </div>
    <div class="stamp">
      <strong>Scheda settimanale</strong>
      ${escapeHtml(DATE_FORMATTER.format(generatedAt))}
    </div>
  </header>

  <main>${orderedDays.map(({ weekday, day }) => renderDay(day, weekday)).join("")}</main>

  <footer class="foot">
    <span>Evolvi · Scheda di allenamento</span>
    <span>${escapeHtml(planName)}</span>
  </footer>
</body>
</html>`;
}

/** Nome file leggibile: "scheda-la-mia-scheda.pdf". */
function pdfFileName(planName: string): string {
  const slug = planName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `scheda-${slug || "evolvi"}.pdf`;
}

/**
 * Genera e consegna il PDF. Su nativo apre il foglio di condivisione, sul
 * web la stampa del browser (dove "Salva come PDF" crea il file).
 */
export async function exportWorkoutPlanPdf(input: WorkoutPlanPdfInput): Promise<void> {
  const html = buildWorkoutPlanHtml(input);

  if (Platform.OS === "web") {
    // `window.open` deve restare nel gesto utente: qui non c'è ancora un await.
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      throw new Error("Il browser ha bloccato la finestra di stampa.");
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();

    const triggerPrint = () => {
      try {
        printWindow.focus();
        printWindow.print();
      } catch {
        // La finestra è già stata chiusa dall'utente: niente da fare.
      }
    };
    printWindow.onafterprint = () => printWindow.close();
    if (printWindow.document.readyState === "complete") {
      setTimeout(triggerPrint, 150);
    } else {
      printWindow.onload = () => setTimeout(triggerPrint, 150);
    }
    return;
  }

  const [Print, FileSystem, Sharing] = await Promise.all([
    import("expo-print"),
    import("expo-file-system/legacy"),
    import("expo-sharing"),
  ]);

  // A4 a 72 PPI (595 × 842 pt): il default di expo-print è il formato US
  // Letter, sbagliato per la stampa in Europa.
  const { uri } = await Print.printToFileAsync({
    html,
    width: 595,
    height: 842,
    base64: false,
  });

  // Nome file parlante nella cache, così il foglio di condivisione mostra
  // "scheda-....pdf" invece del nome temporaneo generato da expo-print.
  const target = `${FileSystem.cacheDirectory ?? ""}${pdfFileName(input.planName)}`;
  let fileUri = uri;
  try {
    await FileSystem.deleteAsync(target, { idempotent: true });
    await FileSystem.copyAsync({ from: uri, to: target });
    fileUri = target;
  } catch {
    // Copia non riuscita: si condivide comunque il PDF temporaneo.
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Condivisione non disponibile su questo dispositivo.");
  }
  await Sharing.shareAsync(fileUri, {
    mimeType: "application/pdf",
    UTI: "com.adobe.pdf",
    dialogTitle: "Scheda Evolvi",
  });
}
