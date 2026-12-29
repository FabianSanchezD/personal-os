import { useMemo } from "react";
import type { Exercise, Muscle } from "./os";
import { lang, locale, tx } from "./i18n";
import { useItems } from "./store";

export interface Ex extends Exercise {
  id: string;
  /** Other names people use, mostly English, for the search and the pasted routines. */
  aliases: string[];
}

export const MUSCLES: Muscle[] = ["pecho", "espalda", "hombros", "bíceps", "tríceps", "piernas", "glúteos", "abdomen", "cardio", "otro"];

// id | name | w(eight), b(ody) or t(ime) | aliases
const CATALOG: Partial<Record<Muscle, string>> = {
  pecho: `
press-banca|Press de banca|w|bench press, press banca plano, press banca barra, press plano, press pecho, press de pecho
press-banca-mancuernas|Press de banca con mancuernas|w|dumbbell bench press, press plano mancuernas, press pecho mancuernas
press-inclinado|Press inclinado con barra|w|incline bench press, press inclinado, press banca inclinado, press banca inclinado barra
press-inclinado-mancuernas|Press inclinado con mancuernas|w|incline dumbbell press, incline dumbbell bench press, press banca inclinado mancuernas
press-declinado|Press declinado|w|decline bench press, press banca declinado
press-pecho-maquina|Press de pecho en máquina|w|chest press, machine chest press, press maquina
aperturas-mancuernas|Aperturas con mancuernas|w|dumbbell fly, chest fly, aperturas, aperturas planas
aperturas-inclinadas|Aperturas inclinadas|w|incline dumbbell fly, aperturas inclinadas mancuernas
cruce-poleas|Cruce de poleas|w|cable crossover, cable fly, cruces en polea, aperturas en polea
peck-deck|Peck deck|w|pec deck, contractora, machine fly, mariposa, aperturas en maquina
flexiones|Flexiones|b|push up, pushups, lagartijas, flexiones de pecho
fondos|Fondos en paralelas|b|dips, chest dips, fondos, fondos pecho
fondos-lastre|Fondos con lastre|w|weighted dips, fondos lastrados`,
  espalda: `
dominadas|Dominadas|b|pull up, pullups, dominadas pronas
dominadas-supinas|Dominadas supinas|b|chin up, chinups
dominadas-lastre|Dominadas con lastre|w|weighted pull up, dominadas lastradas
dominadas-asistidas|Dominadas asistidas|w|assisted pull up
jalon-pecho|Jalón al pecho|w|lat pulldown, jalones, jalon en polea, polea al pecho
jalon-agarre-cerrado|Jalón con agarre cerrado|w|close grip lat pulldown, jalon neutro
remo-barra|Remo con barra|w|barbell row, bent over row, remo, remo inclinado
remo-mancuerna|Remo con mancuerna|w|dumbbell row, one arm row, remo a una mano, remo unilateral
remo-polea|Remo en polea baja|w|seated cable row, cable row, remo sentado, remo en polea, remo gironda
remo-maquina|Remo en máquina|w|machine row, seated row machine
remo-t|Remo en T|w|t bar row, remo barra t
remo-pecho-apoyado|Remo con pecho apoyado|w|chest supported row, seal row
pullover-polea|Pullover en polea|w|straight arm pulldown, pullover, jalon brazos rectos
peso-muerto|Peso muerto|w|deadlift, conventional deadlift, peso muerto convencional
rack-pull|Rack pull|w|peso muerto parcial
encogimientos|Encogimientos de hombros|w|shrugs, dumbbell shrug, encogimientos, encogimientos trapecio
hiperextensiones|Hiperextensiones|b|back extension, hyperextension, extension lumbar, lumbares`,
  hombros: `
press-militar|Press militar|w|overhead press, military press, shoulder press, ohp, press militar barra, press de hombros
press-hombro-mancuernas|Press de hombros con mancuernas|w|dumbbell shoulder press, seated dumbbell press, press militar mancuernas
press-hombro-maquina|Press de hombros en máquina|w|machine shoulder press, press militar maquina
press-arnold|Press Arnold|w|arnold press
elevaciones-laterales|Elevaciones laterales|w|lateral raise, side raise, vuelos laterales, elevaciones laterales mancuernas
elevaciones-laterales-polea|Elevaciones laterales en polea|w|cable lateral raise
elevaciones-frontales|Elevaciones frontales|w|front raise, vuelos frontales
pajaros|Pájaros|w|rear delt fly, reverse fly, deltoide posterior, elevaciones posteriores, vuelos posteriores
pajaros-maquina|Pájaros en máquina|w|reverse pec deck, rear delt machine, peck deck invertido
face-pull|Face pull|w|facepull, jalon a la cara
remo-menton|Remo al mentón|w|upright row`,
  bíceps: `
curl-biceps-barra|Curl de bíceps con barra|w|barbell curl, bicep curl, curl biceps, curl barra, curl
curl-barra-z|Curl con barra Z|w|ez bar curl, curl barra z biceps
curl-mancuernas|Curl con mancuernas|w|dumbbell curl, curl biceps mancuernas, curl alterno
curl-martillo|Curl martillo|w|hammer curl, martillo, curl martillo mancuernas
curl-predicador|Curl predicador|w|preacher curl, curl banco scott, curl scott
curl-inclinado|Curl inclinado|w|incline dumbbell curl, curl inclinado mancuernas
curl-polea|Curl en polea|w|cable curl, curl biceps polea
curl-concentrado|Curl concentrado|w|concentration curl
curl-bayesian|Curl bayesian|w|bayesian cable curl
curl-muneca|Curl de muñeca|w|wrist curl, antebrazo`,
  tríceps: `
extension-triceps-polea|Extensión de tríceps en polea|w|triceps pushdown, cable pushdown, extension triceps, jalon triceps, triceps polea
extension-triceps-cuerda|Extensión de tríceps con cuerda|w|rope pushdown, triceps rope pushdown, triceps cuerda
extension-sobre-cabeza|Extensión de tríceps sobre la cabeza|w|overhead triceps extension, triceps sobre cabeza, extension tras nuca, copa triceps
press-frances|Press francés|w|skull crusher, lying triceps extension, rompecraneos
press-cerrado|Press de banca agarre cerrado|w|close grip bench press, press cerrado, press banca cerrado
patada-triceps|Patada de tríceps|w|triceps kickback
fondos-banco|Fondos en banco|b|bench dips, fondos triceps`,
  piernas: `
sentadilla|Sentadilla|w|squat, back squat, sentadilla con barra, sentadilla libre, sentadilla trasera
sentadilla-frontal|Sentadilla frontal|w|front squat
sentadilla-hack|Sentadilla hack|w|hack squat, hack
sentadilla-smith|Sentadilla en Smith|w|smith machine squat, sentadilla multipower
sentadilla-goblet|Sentadilla goblet|w|goblet squat, sentadilla copa
sentadilla-bulgara|Sentadilla búlgara|w|bulgarian split squat, bulgaras, zancada bulgara
sentadilla-corporal|Sentadilla sin peso|b|bodyweight squat, air squat
prensa|Prensa de piernas|w|leg press, prensa, prensa 45, prensa inclinada
zancadas|Zancadas|w|lunges, desplantes, estocadas, zancadas mancuernas, walking lunges
step-up|Subidas al cajón|w|step up, subidas al banco
extension-cuadriceps|Extensión de cuádriceps|w|leg extension, extension piernas, extensiones de cuadriceps en maquina
curl-femoral|Curl femoral tumbado|w|lying leg curl, leg curl, curl femoral, curl de pierna
curl-femoral-sentado|Curl femoral sentado|w|seated leg curl
curl-nordico|Curl nórdico|b|nordic curl, nordic hamstring curl
peso-muerto-rumano|Peso muerto rumano|w|romanian deadlift, rdl, peso muerto rumano mancuernas
peso-muerto-sumo|Peso muerto sumo|w|sumo deadlift
buenos-dias|Buenos días|w|good morning
aductores|Aductores en máquina|w|hip adduction, adductor machine, aductor
pantorrillas-pie|Elevación de talones de pie|w|standing calf raise, calf raise, pantorrillas, gemelos, elevacion de talones, elevacion de gemelos
pantorrillas-sentado|Elevación de talones sentado|w|seated calf raise, pantorrillas sentado, gemelos sentado, soleo`,
  glúteos: `
hip-thrust|Hip thrust|w|barbell hip thrust, empuje de cadera, elevacion de cadera
puente-gluteo|Puente de glúteo|b|glute bridge
patada-gluteo|Patada de glúteo en polea|w|cable kickback, glute kickback, patada gluteo
abductores|Abductores en máquina|w|hip abduction, abductor machine, abductor
pull-through|Pull through|w|cable pull through`,
  abdomen: `
plancha|Plancha|t|plank, plancha abdominal, plancha frontal
plancha-lateral|Plancha lateral|t|side plank
crunch|Crunch abdominal|b|crunch, abdominales, encogimientos abdominales, sit up
crunch-polea|Crunch en polea|w|cable crunch, abdominales en polea
elevacion-piernas|Elevación de piernas|b|leg raise, hanging leg raise, elevacion de piernas colgado
rueda-abdominal|Rueda abdominal|b|ab wheel, ab rollout, rueda
giro-ruso|Giro ruso|b|russian twist, giros rusos
bicicleta-abdominal|Bicicleta abdominal|b|bicycle crunch
dead-bug|Dead bug|b|bicho muerto
hollow-hold|Hollow hold|t|hollow body hold
escaladores|Escaladores|t|mountain climbers`,
  cardio: `
cinta|Cinta|t|treadmill, caminadora, trotadora, cinta de correr
correr|Correr|t|running, run, trote
caminar|Caminar|t|walk, walking, caminata
bicicleta|Bicicleta|t|cycling, stationary bike, bici, bicicleta estatica, spinning
eliptica|Elíptica|t|elliptical
remo-ergometro|Remo ergómetro|t|rowing machine, remadora
escaladora|Escaladora|t|stairmaster, stair climber, escaleras
saltar-cuerda|Saltar la cuerda|t|jump rope, cuerda, salto de cuerda, comba`,
  otro: `
burpees|Burpees|b|burpee
kettlebell-swing|Swing con kettlebell|w|kettlebell swing, kb swing, swing con pesa rusa
paseo-granjero|Paseo del granjero|w|farmer walk, farmers carry, caminata del granjero`,
};

const ENGLISH: Record<string, string> = {
  "rack-pull": "Rack pull", "face-pull": "Face pull", "dead-bug": "Dead bug", "hip-thrust": "Hip thrust",
  "curl-barra-z": "EZ bar curl", "remo-t": "T-bar row", "peck-deck": "Pec deck", dominadas: "Pull-ups", flexiones: "Push-ups",
}; // prettier-ignore

const TYPES = { w: "weight", b: "body", t: "time" } as const;

export const EXERCISES: Ex[] = Object.entries(CATALOG).flatMap(([muscle, rows]) =>
  rows
    .trim()
    .split("\n")
    .map((row) => {
      const [id, es, type, rest] = row.split("|");
      const aliases = rest.split(", ");
      if (lang === "es") return { id, name: es, muscle: muscle as Muscle, type: TYPES[type as "w"], aliases };
      // The first alias is the English name, except for the few already written in English.
      const name = ENGLISH[id] ?? aliases[0][0].toUpperCase() + aliases[0].slice(1);
      return { id, name, muscle: muscle as Muscle, type: TYPES[type as "w"], aliases: [es, ...aliases] };
    }),
);

/** Built-in and custom exercises, and a lookup that also answers for a deleted one. */
export function useExercises() {
  const custom = useItems("exercise");
  return useMemo(() => {
    const list = [...EXERCISES, ...custom.map((c) => ({ ...c, aliases: [] }))].sort((a, b) => a.name.localeCompare(b.name, locale));
    const byId = new Map(list.map((e) => [e.id, e]));
    const find = (id: string): Ex => byId.get(id) ?? { id, name: tx("Ejercicio borrado"), muscle: "otro", type: "weight", aliases: [] };
    return { list, find };
  }, [custom]);
}

// ---- matching ----

const STOP = new Set("de del con en la el los las al a para the with of on y and un una".split(" "));
const SAME: Record<string, string> = {
  manc: "mancuerna", mancuernas: "mancuerna", db: "mancuerna", dumbell: "mancuerna", dumbbell: "mancuerna", dumbbells: "mancuerna",
  bb: "barra", barbell: "barra", cable: "polea", machine: "maquina", maq: "maquina", incl: "inclinado", incline: "inclinado",
  inclinada: "inclinado", multipower: "smith", militares: "militar", rdl: "rdl",
}; // prettier-ignore

export const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const stem = (w: string) => SAME[w] ?? (/(on|al|or)es$/.test(w) ? w.slice(0, -2) : /[^s]s$/.test(w) && w.length > 3 ? w.slice(0, -1) : w);
const tokens = (s: string) =>
  plain(s)
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .map(stem);

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

function alike(a: string, b: string) {
  if (a === b) return 1;
  const short = Math.min(a.length, b.length);
  if (short >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  return short >= 4 && distance(a, b) <= (short >= 8 ? 2 : 1) ? 0.85 : 0;
}

/** Share of words two names have in common, forgiving typos: 1 = the same. */
function similarity(a: string[], b: string[]) {
  if (!a.length || !b.length) return 0;
  const left = [...b];
  let hits = 0;
  for (const w of a) {
    const scores: number[] = left.map((x) => alike(w, x));
    const best = Math.max(0, ...scores);
    if (!best) continue;
    hits += best;
    left.splice(scores.indexOf(best), 1);
  }
  return (2 * hits) / (a.length + b.length);
}

const words = new WeakMap<Ex, string[][]>();
function namesOf(e: Ex) {
  let w = words.get(e);
  if (!w) words.set(e, (w = [e.name, ...e.aliases].map(tokens)));
  return w;
}

/** Closest exercise to a written name, or undefined when nothing is close enough. */
export function matchExercise(name: string, list: Ex[], min = 0.75): Ex | undefined {
  const q = tokens(name);
  let best: Ex | undefined;
  let score = min - 1e-9;
  for (const e of list) {
    const s = Math.max(...namesOf(e).map((n) => similarity(q, n)));
    if (s > score) [best, score] = [e, s];
  }
  return best;
}

/** Exercises containing every word typed so far; close names when there are none. */
export function searchExercises(q: string, list: Ex[]): Ex[] {
  const typed = plain(q).split(" ").filter((w) => w && !STOP.has(w));
  if (!typed.length) return list;
  const rank = (e: Ex) => Math.max(...namesOf(e).map((n) => similarity(tokens(q), n)));
  const text = (e: Ex) => " " + plain([e.name, ...e.aliases].join(" "));
  const hits = list.filter((e) => typed.every((w) => text(e).includes(" " + w)));
  return (hits.length ? hits : list.filter((e) => rank(e) >= 0.5)).sort((a, b) => rank(b) - rank(a));
}
