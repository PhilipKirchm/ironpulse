// Anbindung an die Uhr ueber Android Health Connect (Samsung Health synchronisiert dorthin).
// Alle Funktionen sind fehlertolerant: ohne App, ohne Health Connect oder ohne Berechtigung
// liefern sie einfach null zurueck.
import { Capacitor } from '@capacitor/core';
import { Health } from '@capgo/capacitor-health';
import { activityFromWorkoutType } from './cardio';

const READ = ['steps', 'heartRate', 'restingHeartRate', 'sleep', 'calories', 'distance', 'workouts', 'vo2Max', 'heartRateVariability'];
const DAY = 86400000;
const iso = (d) => new Date(d).toISOString();

export const isNative = () => Capacitor.isNativePlatform();

const safe = async (fn) => {
    try { return await fn(); } catch (err) { console.warn('Health-Abfrage fehlgeschlagen:', err); return null; }
};

export async function watchStatus() {
    if (!isNative()) return { supported: false, reason: 'Nur in der App verfügbar' };
    const avail = await safe(() => Health.isAvailable());
    if (!avail || !avail.available) return { supported: true, available: false, reason: (avail && avail.reason) || 'Health Connect ist auf diesem Gerät nicht verfügbar.' };
    const auth = await safe(() => Health.checkAuthorization({ read: READ }));
    const granted = (auth && auth.readAuthorized) || [];
    return { supported: true, available: true, authorized: granted.length > 0, granted };
}

export async function connectWatch() {
    await safe(() => Health.requestAuthorization({ read: READ }));
    return watchStatus();
}

export const openHealthSettings = () => safe(() => Health.openHealthConnectSettings());

const sumAggregated = async (dataType, start, end) => {
    const r = await safe(() => Health.queryAggregated({ dataType, startDate: iso(start), endDate: iso(end), bucket: 'day', aggregation: 'sum' }));
    if (!r || !r.samples) return null;
    return r.samples.reduce((s, x) => s + (x.value || 0), 0);
};

const readSamples = async (dataType, start, end, limit = 100, ascending = false) => {
    const r = await safe(() => Health.readSamples({ dataType, startDate: iso(start), endDate: iso(end), limit, ascending }));
    return (r && r.samples) || [];
};

// Schlafminuten aus Schlafsitzungen (ohne Wachphasen)
export const sleepMinutes = (samples) => {
    let total = 0;
    (samples || []).forEach((s) => {
        if (s.stages && s.stages.length) {
            s.stages.forEach((st) => { if (st.stage !== 'awake' && st.stage !== 'inBed') total += st.durationMinutes || 0; });
        } else if (s.sleepState !== 'awake' && s.sleepState !== 'inBed') {
            total += s.value || 0;
        }
    });
    return Math.round(total);
};

export async function loadWatchSummary() {
    const now = new Date();
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);

    const [steps, kcal, hrNow, rhrSamples, sleepSamples, hrvSamples, vo2Samples] = await Promise.all([
        sumAggregated('steps', dayStart, now),
        sumAggregated('calories', dayStart, now),
        readSamples('heartRate', new Date(now - 3 * 3600000), now, 1),
        readSamples('restingHeartRate', new Date(now - 14 * DAY), now, 30),
        readSamples('sleep', new Date(now - 30 * 3600000), now, 20),
        readSamples('heartRateVariability', new Date(now - 3 * DAY), now, 5),
        readSamples('vo2Max', new Date(now - 120 * DAY), now, 1)
    ]);

    const rhrValues = rhrSamples.map((s) => s.value).filter((v) => v > 30 && v < 120);
    const rhr = rhrValues.length ? rhrValues[0] : null;
    const older = rhrValues.slice(1);
    const rhrBaseline = older.length >= 3 ? Math.round(older.reduce((a, b) => a + b, 0) / older.length) : null;

    const sleepMin = sleepMinutes(sleepSamples);
    return {
        steps: steps != null ? Math.round(steps) : null,
        activeKcal: kcal != null ? Math.round(kcal) : null,
        hrNow: hrNow[0] ? { bpm: Math.round(hrNow[0].value), at: hrNow[0].endDate || hrNow[0].startDate } : null,
        rhr: rhr != null ? Math.round(rhr) : null,
        rhrBaseline,
        rhrDelta: rhr != null && rhrBaseline != null ? Math.round(rhr - rhrBaseline) : null,
        sleepMin: sleepMin > 0 && sleepMin < 960 ? sleepMin : null,
        hrv: hrvSamples[0] ? Math.round(hrvSamples[0].value) : null,
        vo2max: vo2Samples[0] ? Math.round(vo2Samples[0].value * 10) / 10 : null,
        fetchedAt: now.toISOString()
    };
}

// Durchschnitts- und Maximalpuls (und Kalorien) fuer einen Zeitraum, z. B. ein Training
export async function getSessionStats(startISO, endISO) {
    if (!isNative() || !startISO || !endISO) return null;
    const auth = await safe(() => Health.checkAuthorization({ read: ['heartRate'] }));
    if (!auth || !(auth.readAuthorized || []).includes('heartRate')) return null;
    const hr = await readSamples('heartRate', startISO, endISO, 5000, true);
    const vals = hr.map((s) => s.value).filter((v) => v > 30 && v < 230);
    if (vals.length === 0) return null;
    const out = { avgHr: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), maxHr: Math.round(Math.max(...vals)) };
    const cal = await readSamples('calories', startISO, endISO, 500, true);
    const kcal = cal.reduce((s, x) => s + (x.value || 0), 0);
    if (kcal > 0) out.kcalWatch = Math.round(kcal);
    return out;
}

// Zuletzt aufgezeichnete Cardio-Workouts der Uhr (Kraftsport wird nicht gelistet)
export async function recentCardioWorkouts(days = 3) {
    if (!isNative()) return [];
    const now = new Date();
    const r = await safe(() => Health.queryWorkouts({ startDate: iso(now - days * DAY), endDate: iso(now), limit: 50 }));
    return ((r && r.workouts) || [])
        .map((w) => ({
            platformId: w.platformId || `${w.startDate}`,
            activity: activityFromWorkoutType(w.workoutType),
            startDate: w.startDate,
            endDate: w.endDate,
            durationSec: w.duration || Math.round((new Date(w.endDate) - new Date(w.startDate)) / 1000),
            distanceKm: w.totalDistance ? Math.round(w.totalDistance / 100) / 10 : null,
            kcal: w.totalEnergyBurned ? Math.round(w.totalEnergyBurned) : null
        }))
        .filter((w) => w.activity)
        .sort((a, b) => new Date(b.startDate) - new Date(a.startDate));
}
