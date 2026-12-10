import { useMemo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  useWorkoutPlan,
  useWorkoutPlans,
  useWorkoutSessions,
} from "@/lib/workoutQueries";
import { ActiveWorkoutSession } from "@/components/scheda/ActiveWorkoutSession";

/**
 * Allenamento attivo del giorno di scheda: il giorno arriva dal dettaglio
 * del piano attivo (giorni/esercizi annidati), non da dati locali.
 */
export default function WorkoutDetailScreen() {
  // `resume=1` arriva dal banner "Riprendi": ripristina senza chiedere.
  const { dayId, resume } = useLocalSearchParams<{ dayId: string; resume?: string }>();

  const plansQuery = useWorkoutPlans();
  const plans = plansQuery.data ?? [];
  const activePlan = plans.find((plan) => plan.isActive) ?? plans[0] ?? null;
  const planQuery = useWorkoutPlan(activePlan?.id);
  const sessionsQuery = useWorkoutSessions();

  const isLoading = plansQuery.isLoading || planQuery.isLoading;
  const hasError = plansQuery.isError || planQuery.isError;
  const day = planQuery.data?.days.find((candidate) => candidate.id === dayId) ?? null;

  /**
   * Reps dell'ultima sessione chiusa su questo giorno, per esercizio.
   * L'id della scheda è stabile finché il piano non viene rigenerato, quindi
   * è la chiave giusta; gli esercizi sostituiti al volo si escludono perché
   * le loro serie appartengono a un altro movimento.
   */
  const previousReps = useMemo(() => {
    const previous = sessionsQuery.data?.find((session) => session.dayId === dayId);
    if (!previous?.performed) return {};
    const byExercise: Record<string, number[]> = {};
    for (const entry of previous.performed) {
      if (entry.replaced) continue;
      byExercise[entry.exerciseId] = entry.sets.map((set) => set.reps);
    }
    return byExercise;
  }, [sessionsQuery.data, dayId]);

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color="#F97316" />
      </View>
    );
  }

  if (hasError || !day || day.isRestDay) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-6">
        <Text className="font-inter-bold text-xl text-foreground">
          {hasError ? "Impossibile caricare la scheda" : "Allenamento non trovato"}
        </Text>
        <Pressable
          onPress={() => router.back()}
          className="mt-4 cursor-pointer items-center rounded-xl bg-primary px-6 py-3.5 active:opacity-80"
        >
          <Text className="font-inter-bold text-base text-primary-foreground">Indietro</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-background">
      <ActiveWorkoutSession
        day={day}
        autoResume={resume === "1"}
        previousReps={previousReps}
      />
    </SafeAreaView>
  );
}
