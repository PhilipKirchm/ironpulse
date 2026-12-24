// Cardio: Aktivitaeten, Pulszonen und Trainingsempfehlung (reine Funktionen, ohne React).
//
// Grundlagen (Orientierung, keine medizinische Beratung):
//  - Max-Puls: Tanaka (208 - 0,7 x Alter), sonst hoechster gemessener Wert, wenn darueber.
//  - Pulszonen nach % Max-Puls bzw. Karvonen (Ruhepuls + % der Pulsreserve), wenn Ruhepuls bekannt ist.
//  - VO2max verbessern: 4 x 4 min bei ca. 90-95 % Max-Puls mit 3 min aktiver Pause (Helgerud et al. 2007).
//  - Polarisiertes Training: ca. 80 % locker, 20 % intensiv (Seiler). Zwischen harten Einheiten mind. 48 h.
//  - WHO: 150-300 min moderat oder 75-150 min intensiv pro Woche.
//  - Starke Beinbelastung und harte Intervalle nicht direkt kombinieren (Interferenz, Ermuedung).
import { startOfWeekMon, clamp } from './progression';

export const ACTIVITIES = [
    { id: 'run', label: 'Laufen', icon: '🏃' },
    { id: 'bike', label: 'Radfahren', icon: '🚴' },
    { id: 'swim', label: 'Schwimmen', icon: '🏊' },
    { id: 'walk', label: 'Gehen / Wandern', icon: '🚶' },
    { id: 'other', label: 'Sonstiges Cardio', icon: '💨' }
];
export const activityLabel = (id) => (ACTIVITIES.find((a) => a.id === id) || ACTIVITIES[4]).label;

export const CARDIO_GOALS = [
    { id: 'health', label: 'Gesundheit und Fitness allgemein' },
    { id: 'vo2max', label: 'VO₂max verbessern' },
    { id: 'endurance', label: 'Ausdauer und Laufleistung' },
    { id: 'fatloss', label: 'Fett abbauen' },
    { id: 'strength', label: 'Muskelaufbau (Cardio nur ergänzend)' }
];

export const INTENSITIES = [
    { id: 'easy', label: 'Locker', hint: 'Dauermethode, du kannst dich unterhalten' },
    { id: 'tempo', label: 'Intensive Dauermethode', hint: 'zügig, Gespräche nur in kurzen Sätzen' },
    { id: 'interval', label: 'Intervalle', hint: 'harte Abschnitte mit Pausen' }
];

// Health-Connect-Workouttyp -> unsere Aktivitaet (Kraftsport wird absichtlich nicht gelistet)
const WORKOUT_MAP = {
    running: 'run', runningTreadmill: 'run', trackAndField: 'run',
    cycling: 'bike', bikingStationary: 'bike',
    swimming: 'swim', swimmingPool: 'swim', swimmingOpenWater: 'swim',
    walking: 'walk', hiking: 'walk',
    highIntensityIntervalTraining: 'other', elliptical: 'other', rowing: 'other', rowingMachine: 'other',
    stairClimbing: 'other', stairClimbingMachine: 'other', jumpRope: 'other', mixedCardio: 'other', crossTraining: 'other'
};
export const activityFromWorkoutType = (t) => WORKOUT_MAP[t] || null;

// ---------- Puls ----------
export const hrMaxFor = ({ age, observedMax }) => {
    const formula = age > 0 ? Math.round(208 - 0.7 * age) : null;
    if (observedMax && observedMax <= 225 && (!formula || observedMax > formula)) return Math.round(observedMax);
    return formula;
};

export const ZONE_NAMES = ['Regeneration', 'Grundlage (locker)', 'Moderat', 'Schwelle (intensiv)', 'Maximal'];

export function hrZones({ hrMax, hrRest }) {
    if (!hrMax) return null;
    const pts = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
    const f = (p) => Math.round(hrRest ? hrRest + p * (hrMax - hrRest) : p * hrMax);
    return [1, 2, 3, 4, 5].map((z) => ({ zone: z, name: ZONE_NAMES[z - 1], from: f(pts[z - 1]), to: f(pts[z]) }));
}

// Grobe VO2max-Schaetzung (Uth et al. 2004): 15,3 x Max-Puls / Ruhepuls
export const estimateVo2max = ({ hrMax, hrRest }) => (hrMax > 0 && hrRest > 0 ? Math.round(15.3 * (hrMax / hrRest) * 10) / 10 : null);

// ---------- Einheiten einordnen ----------
export const isCardio = (log) => log && log.kind === 'cardio';
export const cardioIntensity = (log) => log.intensity || (log.rpe >= 8 ? 'interval' : log.rpe >= 6 ? 'tempo' : 'easy');
export const isHardCardio = (log) => cardioIntensity(log) !== 'easy';

export function cardioWeek(logs, now = new Date()) {
    const start = startOfWeekMon(now).getTime();
    const mine = (logs || []).filter((l) => isCardio(l) && new Date(l.date).getTime() >= start);
    const minutes = mine.reduce((s, l) => s + (l.durationSec || 0) / 60, 0);
    const hardMin = mine.filter(isHardCardio).reduce((s, l) => s + (l.durationSec || 0) / 60, 0);
    return {
        sessions: mine.length,
        minutes: Math.round(minutes),
        hardMinutes: Math.round(hardMin),
        hardSessions: mine.filter(isHardCardio).length,
        distanceKm: Math.round(mine.reduce((s, l) => s + (l.distanceKm || 0), 0) * 10) / 10
    };
}

// ---------- Empfehlung ----------
const LEG_RE = /leg|bein|lower|unterk|squat|kniebeuge/i;
const HARD_TARGET = { vo2max: 2, endurance: 1, health: 1, fatloss: 1, strength: 1 };
const EASY_MIN = { vo2max: 40, endurance: 60, health: 40, fatloss: 50, strength: 25 };

export function recommendCardio({ goal = 'health', now = new Date(), logs = [], readinessPct = null, cycle = { week: 1, isDeload: false }, todayName = '', yesterdayName = '', hrMax = null, hrRest = null, rhrDelta = null }) {
    const cardio = logs.filter(isCardio);
    const nowMs = new Date(now).getTime();
    const hard = cardio.filter(isHardCardio).sort((a, b) => new Date(b.date) - new Date(a.date));
    const hoursSinceHard = hard[0] ? (nowMs - new Date(hard[0].date).getTime()) / 3600000 : Infinity;
    const hard7 = hard.filter((l) => nowMs - new Date(l.date).getTime() < 7 * 86400000).length;
    const sessions28 = cardio.filter((l) => nowMs - new Date(l.date).getTime() < 28 * 86400000).length;
    const week = cardioWeek(logs, now);
    const zones = hrZones({ hrMax, hrRest });
    const legsToday = LEG_RE.test(todayName);
    const legsYesterday = LEG_RE.test(yesterdayName);

    const why = [];
    const low = (readinessPct != null && readinessPct < 40) || (rhrDelta != null && rhrDelta >= 8);
    const mid = (readinessPct != null && readinessPct < 70) || (rhrDelta != null && rhrDelta >= 5);

    const bpm = (lo, hi) => (hrMax ? `${Math.round(hrMax * lo)}–${Math.round(hrMax * hi)} bpm` : null);
    const z = (n) => (zones ? `${zones[n - 1].from}–${zones[n - 1].to} bpm` : null);

    const base = { weekly: week, hrMax, zones, goal };

    if (low) {
        if (readinessPct != null && readinessPct < 40) why.push('Dein Wohlbefinden ist niedrig.');
        if (rhrDelta != null && rhrDelta >= 8) why.push(`Dein Ruhepuls liegt ${rhrDelta} Schläge über deinem Schnitt.`);
        return { ...base, kind: 'rest', title: 'Heute lieber erholen', durationMin: 25, summary: 'Pause oder ein lockerer Spaziergang von 20 bis 30 Minuten.', steps: ['Gehen in ruhigem Tempo, Puls klar unter Zone 2.', 'Kein intensives Training heute.'], target: z(1), rpe: '1–2', why };
    }

    const deloadBlocksHard = cycle.isDeload && !(goal === 'vo2max' && hard7 === 0);
    let allowHard = hoursSinceHard >= 48 && !mid && !legsToday && !legsYesterday && !deloadBlocksHard;
    if (sessions28 < 3) {
        allowHard = false;
        why.push('Du hast in den letzten 4 Wochen noch wenig Cardio gemacht. Baue zuerst eine lockere Grundlage auf (2 bis 3 Einheiten pro Woche).');
    }
    const target = HARD_TARGET[goal] ?? 1;

    if (!allowHard) {
        if (hoursSinceHard < 48) why.push('Deine letzte harte Einheit ist weniger als 48 Stunden her.');
        if (mid) why.push('Du bist nicht ganz erholt (Wohlbefinden oder Ruhepuls).');
        if (legsToday) why.push('Heute steht ein Beintraining an, daher keine harten Intervalle.');
        if (legsYesterday) why.push('Gestern war Beintraining, deine Beine brauchen noch Erholung.');
        if (deloadBlocksHard) why.push('Diese Woche ist Deload.');
    }
    if (allowHard && hard7 >= target) {
        allowHard = false;
        why.push(`Du hast diese Woche schon ${hard7} intensive Einheit${hard7 === 1 ? '' : 'en'}. Der Rest sollte locker sein (ca. 80 % locker, 20 % intensiv).`);
    }

    if (allowHard) {
        const beginner = sessions28 < 6;
        const lastTempo = hard[0] && cardioIntensity(hard[0]) === 'tempo';
        let kind = 'interval';
        if (goal === 'endurance') kind = lastTempo ? 'interval' : 'tempo';
        else if (goal === 'health') kind = beginner ? 'tempo' : 'interval';
        else if (goal === 'vo2max') kind = beginner ? 'tempo' : 'interval';
        else if (goal === 'strength') kind = 'tempo';
        else if (goal === 'fatloss') kind = beginner ? 'tempo' : 'interval';
        if (beginner && kind === 'tempo') why.push('Du hast noch wenig Cardio in den letzten 4 Wochen, deshalb starten wir mit der intensiven Dauermethode statt mit harten Intervallen.');

        if (kind === 'interval') {
            const shortVersion = goal === 'fatloss' || goal === 'strength';
            const reps = cycle.isDeload ? 3 : 4;
            if (goal === 'vo2max') why.push('Für die VO₂max sind 4×4-Minuten-Intervalle am besten belegt.');
            return {
                ...base, kind: 'interval',
                title: shortVersion ? 'Kurze Intervalle' : `Intervalle ${reps} × 4 Minuten`,
                durationMin: shortVersion ? 30 : 40,
                summary: shortVersion ? '8 × 1 Minute hart, 1 Minute locker. Kompakt und zeiteffizient.' : `${reps} × 4 Minuten hart, dazwischen 3 Minuten locker gehen oder traben.`,
                steps: shortVersion
                    ? ['8 Minuten locker einlaufen (Zone 2)', `8 × 1 Minute hart (${bpm(0.88, 0.95) || 'RPE 8–9'}), dazwischen 1 Minute locker`, '5 Minuten auslaufen']
                    : ['10 Minuten locker einlaufen (Zone 2)', `${reps} × 4 Minuten hart (${bpm(0.9, 0.95) || 'RPE 8–9'}), dazwischen 3 Minuten aktive Pause (${z(2) || 'RPE 3'})`, '5 Minuten auslaufen'],
                target: bpm(0.9, 0.95), rpe: '8–9', why,
                alternative: 'Einsteiger-Variante: 10 × 30 Sekunden hart / 30 Sekunden locker, 5 Minuten Pause, nochmal 10 ×.'
            };
        }
        why.push(goal === 'endurance' ? 'Die Schwelle zu trainieren verbessert dein Dauer-Tempo.' : 'Intensive Dauermethode: effektiv und gut verträglich.');
        return {
            ...base, kind: 'tempo', title: 'Intensive Dauermethode (Tempo)', durationMin: 40,
            summary: '20 bis 30 Minuten zügig am Stück, nahe deiner Schwelle.',
            steps: ['10 Minuten locker einlaufen (Zone 2)', `20–30 Minuten im Tempo (${bpm(0.8, 0.88) || 'RPE 6–7'}), „angenehm hart“`, '5–10 Minuten auslaufen'],
            target: bpm(0.8, 0.88), rpe: '6–7', why
        };
    }

    // Locker (Dauermethode, Zone 2)
    const dur = Math.round((EASY_MIN[goal] || 40) * (cycle.isDeload ? 0.7 : 1) / 5) * 5;
    const weekGoal = 150;
    if (goal === 'health' && week.minutes < weekGoal) why.push(`Diese Woche hast du ${week.minutes} von ca. ${weekGoal} Minuten Cardio (WHO-Empfehlung: 150–300 mäßig intensiv).`);
    if (goal === 'fatloss') why.push('Lockeres Cardio ist gut durchzuhalten. Entscheidend für den Fettabbau bleibt dein Kaloriendefizit.');
    if (goal === 'strength') why.push('Zum Muskelaufbau reicht lockeres Cardio, es stört die Regeneration kaum.');
    if (goal === 'vo2max' && hoursSinceHard >= 48 && hard7 >= target) why.push('Lockere Einheiten bauen die Grundlage für deine harten Tage.');
    return {
        ...base, kind: 'easy', title: 'Locker (Dauermethode)', durationMin: dur,
        summary: `${dur} Minuten gleichmäßig locker, du kannst dich dabei unterhalten.`,
        steps: [`${dur} Minuten in Zone 2${z(2) ? ` (${z(2)})` : ''}`, 'Tempo so wählen, dass du in ganzen Sätzen sprechen kannst.'],
        target: z(2) || bpm(0.6, 0.72), rpe: '3–4', why
    };
}
