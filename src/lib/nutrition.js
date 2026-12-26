// Kalorien- und Naehrstoff-Schaetzung (reine Funktionen, ohne React).
//  - Grundumsatz: Mifflin-St Jeor (1990)
//  - Alltagsbedarf: Grundumsatz x Alltagsaktivitaet (OHNE Training)
//  - Training: MET-Schaetzung (Compendium of Physical Activities) aus RPE, Dauer und Koerpergewicht
//  - Ziel: 1 kg Koerpergewicht ~ 7700 kcal (grobe Naeherung)
// Alles sind Schaetzwerte, keine medizinische Beratung.

import { dateKey } from './progression';

export const NEAT_OPTIONS = [
    { id: 'sitting', label: 'Überwiegend sitzend (Büro, wenig Gehen)', factor: 1.2 },
    { id: 'light', label: 'Etwas Bewegung im Alltag', factor: 1.3 },
    { id: 'active', label: 'Viel Gehen oder Stehen im Alltag', factor: 1.4 },
    { id: 'very', label: 'Körperlich harte Arbeit', factor: 1.55 }
];

export const RATE_OPTIONS = [
    { id: 'slow', label: 'Langsam', kgPerWeek: 0.25 },
    { id: 'normal', label: 'Normal', kgPerWeek: 0.5 },
    { id: 'fast', label: 'Zügig', kgPerWeek: 0.75 }
];

const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
};

export const bmr = ({ sex, kg, cm, age }) => 10 * kg + 6.25 * cm - 5 * age + (sex === 'female' ? -161 : 5);

// Krafttraining laut Compendium: locker/moderat 3,5 MET, intensiv 6,0 MET. Dazwischen nach RPE interpoliert.
export const sessionMET = (rpe) => {
    if (!rpe) return 4.5;
    if (rpe <= 4) return 3.5;
    if (rpe >= 9) return 6.0;
    return 3.5 + (rpe - 4) * 0.5;
};

// Zusatzverbrauch der Einheit (ohne den Ruheumsatz, der schon im Alltagsbedarf steckt)
export const sessionKcal = ({ rpe, durationMin, kg }) => {
    if (!(durationMin > 0) || !(kg > 0)) return 0;
    return Math.round((sessionMET(rpe) - 1) * kg * (durationMin / 60));
};

// Zusatzverbrauch einer Cardio-Einheit (MET-Naeherung, ohne Ruheumsatz)
export const cardioKcal = ({ activity, durationMin, distanceKm, rpe, kg }) => {
    if (!(durationMin > 0) || !(kg > 0)) return 0;
    const speed = distanceKm > 0 ? distanceKm / (durationMin / 60) : null;
    const r = rpe || 5;
    let met;
    if (activity === 'run') met = speed ? Math.min(16, Math.max(6, speed * 1.0)) : 7 + r * 0.4;
    else if (activity === 'walk') met = speed ? Math.min(7, Math.max(2.5, speed * 0.7)) : 3.5;
    else if (activity === 'bike') met = 5 + r * 0.5;
    else if (activity === 'swim') met = 5 + r * 0.5;
    else met = 4 + r * 0.5;
    return Math.round((met - 1) * kg * (durationMin / 60));
};

export function averageSessionKcal(logs, kg, now = new Date(), days = 28) {
    const since = new Date(now).getTime() - days * 86400000;
    const values = (logs || [])
        .filter((l) => new Date(l.date).getTime() >= since && l.durationSec > 0)
        .map((l) => (l.kind === 'cardio'
            ? (l.kcal > 0 ? l.kcal : cardioKcal({ activity: l.activity, durationMin: l.durationSec / 60, distanceKm: l.distanceKm, rpe: l.rpe, kg }))
            : sessionKcal({ rpe: l.rpe, durationMin: l.durationSec / 60, kg })))
        .filter((v) => v > 0);
    if (values.length === 0) return null;
    return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

export const macrosFor = (kcal, kg, losing) => {
    const protein = Math.round(kg * (losing ? 2.0 : 1.8));
    const fat = Math.round(kg * 0.9);
    const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
    return { protein, fat, carbs };
};

export function calorieProfile({ sex, kg, cm, age, neatId, targetKg, rateId, avgSessionKcal }) {
    kg = num(kg); cm = num(cm); age = num(age); targetKg = num(targetKg);
    if (!(kg > 0) || !(cm > 0) || !(age > 0) || !(targetKg > 0)) return null;

    const b = bmr({ sex, kg, cm, age });
    const neat = (NEAT_OPTIONS.find((o) => o.id === neatId) || NEAT_OPTIONS[1]).factor;
    const maintRest = b * neat;
    const trainBonus = avgSessionKcal ?? 250;

    const diff = targetKg - kg;
    const direction = Math.abs(diff) < 0.5 ? 0 : (diff < 0 ? -1 : 1);
    const wanted = (RATE_OPTIONS.find((o) => o.id === rateId) || RATE_OPTIONS[1]).kgPerWeek;
    // Obergrenzen: Abnehmen max. 1 % des Koerpergewichts pro Woche, Aufbau max. 0,5 %
    const cap = direction > 0 ? kg * 0.005 : kg * 0.01;
    const rate = Math.round(Math.min(wanted, cap) * 100) / 100;
    const delta = direction * rate * 7700 / 7;

    const floor = Math.max(Math.round(b), sex === 'female' ? 1200 : 1500);
    const rawRest = maintRest + delta;
    const rawTrain = maintRest + trainBonus + delta;
    const restKcal = Math.max(floor, Math.round(rawRest));
    const trainKcal = Math.max(floor, Math.round(rawTrain));

    return {
        kg,
        delta: Math.round(delta),
        bmr: Math.round(b),
        maintenanceRest: Math.round(maintRest),
        trainBonus: Math.round(trainBonus),
        direction,
        rate,
        rateCapped: rate < wanted,
        weeks: direction === 0 ? null : Math.ceil(Math.abs(diff) / rate),
        restKcal,
        trainKcal,
        floor,
        floorApplied: rawRest < floor || rawTrain < floor,
        restMacros: macrosFor(restKcal, kg, direction < 0),
        trainMacros: macrosFor(trainKcal, kg, direction < 0)
    };
}

// Verbrauch aller Einheiten eines Tages (Kraft: Uhr-kcal oder Schaetzung, Cardio: Uhr-kcal oder Schaetzung)
export function burnedOn(logs, kg, date = new Date()) {
    const key = dateKey(date);
    return (logs || []).filter((l) => dateKey(l.date) === key).reduce((sum, l) => {
        const min = (l.durationSec || 0) / 60;
        if (l.kind === 'cardio') {
            return sum + (l.kcal > 0 ? l.kcal : cardioKcal({ activity: l.activity, durationMin: min, distanceKm: l.distanceKm, rpe: l.rpe, kg }));
        }
        return sum + (l.kcalWatch > 0 ? l.kcalWatch : sessionKcal({ rpe: l.rpe, durationMin: min, kg }));
    }, 0);
}

// Kalorien- und Makroziel fuer einen Tag: tatsaechlicher Verbrauch, sonst geplantes Training
export function dailyTarget(profile, { burnedKcal = 0, planned = false } = {}) {
    if (!profile) return null;
    const burn = burnedKcal > 0 ? burnedKcal : (planned ? profile.trainBonus : 0);
    const kcal = Math.max(profile.floor, Math.round(profile.maintenanceRest + burn + profile.delta));
    return { kcal, burn: Math.round(burn), macros: macrosFor(kcal, profile.kg, profile.direction < 0) };
}
