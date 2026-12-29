import { Active, RestBar } from "@/components/fitness/Active";
import { ExercisePage, History, Summary, WorkoutDetail } from "@/components/fitness/History";
import { FitnessHome } from "@/components/fitness/Home";
import { RoutineProgress } from "@/components/fitness/Progress";
import { PasteRoutines, RoutineEditor } from "@/components/fitness/Routines";
import { useRoute } from "@/lib/route";

function Screen() {
  const [, screen, id] = useRoute();
  if (screen === "entreno") return <Active />;
  if (screen === "resumen") return <Summary id={id} />;
  if (screen === "historial") return id ? <WorkoutDetail key={id} id={id} /> : <History />;
  if (screen === "ejercicio" && id) return <ExercisePage id={id} />;
  if (screen === "rutina" && id) return <RoutineEditor id={id} />;
  if (screen === "progreso" && id) return <RoutineProgress key={id} id={id} />;
  if (screen === "pegar") return <PasteRoutines />;
  return <FitnessHome />;
}

export function Fitness() {
  return (
    <>
      <Screen />
      <RestBar />
    </>
  );
}
