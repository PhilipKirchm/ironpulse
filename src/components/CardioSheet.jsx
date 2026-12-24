import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { X, Watch } from 'lucide-react';
import { useData } from '../hooks/useData';
import { ACTIVITIES, INTENSITIES, activityLabel } from '../lib/cardio';
import { recentCardioWorkouts, getSessionStats } from '../lib/watch';

const RPE_BY_INTENSITY = { easy: 3, tempo: 6, interval: 8 };
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

const label = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem', color: 'var(--text-secondary)' };
const chipBtn = (active) => ({
    padding: '8px 12px', borderRadius: 14, border: 'none', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600,
    background: active ? 'var(--primary)' : 'var(--bg-card-highlight)', color: active ? '#fff' : 'var(--text-secondary)'
});

/** Cardio-Einheit eintragen (Laufen, Radfahren ...), optional aus den Workouts der Uhr. */
export const CardioSheet = ({ onClose, watch }) => {
    const { saveCardio, getPlan, data } = useData();
    const [activity, setActivity] = useState('run');
    const [intensity, setIntensity] = useState('easy');
    const [minutes, setMinutes] = useState('');
    const [distance, setDistance] = useState('');
    const [avgHr, setAvgHr] = useState('');
    const [maxHr, setMaxHr] = useState('');
    const [rpe, setRpe] = useState(RPE_BY_INTENSITY.easy);
    const [rpeTouched, setRpeTouched] = useState(false);
    const [yesterday, setYesterday] = useState(false);
    const [imported, setImported] = useState(null);
    const [workouts, setWorkouts] = useState(null);
    const [loadingW, setLoadingW] = useState(false);

    const canImport = Boolean(watch && watch.status && watch.status.available && watch.status.authorized);
    const alreadyImported = new Set((data.logs || []).map((l) => l.platformId).filter(Boolean));

    useEffect(() => { if (!rpeTouched) setRpe(RPE_BY_INTENSITY[intensity]); }, [intensity, rpeTouched]);

    const loadWorkouts = async () => {
        setLoadingW(true);
        const list = await recentCardioWorkouts(3);
        setWorkouts(list.filter((w) => !alreadyImported.has(w.platformId)));
        setLoadingW(false);
    };

    const pick = async (w) => {
        setImported(w);
        setActivity(w.activity);
        setMinutes(String(Math.max(1, Math.round(w.durationSec / 60))));
        setDistance(w.distanceKm ? String(w.distanceKm).replace('.', ',') : '');
        const stats = await getSessionStats(w.startDate, w.endDate);
        if (stats) { setAvgHr(String(stats.avgHr)); setMaxHr(String(stats.maxHr)); }
        setWorkouts(null);
    };

    const min = num(minutes);
    const valid = min > 0;

    const save = () => {
        if (!valid) return;
        const plan = getPlan();
        let end = imported ? new Date(imported.endDate) : new Date();
        if (!imported && yesterday) { end = new Date(); end.setDate(end.getDate() - 1); end.setHours(18, 0, 0, 0); }
        const start = imported ? new Date(imported.startDate) : new Date(end.getTime() - min * 60000);
        saveCardio({
            kind: 'cardio', activity, intensity,
            date: end.toISOString(), startedAt: start.toISOString(), endedAt: end.toISOString(),
            planId: plan ? plan.id : null, dayId: `cardio_${activity}`, exercises: [],
            durationSec: Math.round(min * 60),
            distanceKm: num(distance) || null,
            avgHr: num(avgHr) || null, maxHr: num(maxHr) || null,
            kcal: imported && imported.kcal ? imported.kcal : null,
            rpe: rpe || null,
            platformId: imported ? imported.platformId : null
        });
        onClose();
    };

    return (
        <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 220, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
            <motion.div
                initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                onClick={(e) => e.stopPropagation()}
                style={{ width: 'min(500px, 100%)', boxSizing: 'border-box', background: 'var(--bg-card)', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 0px))', maxHeight: '90vh', overflowY: 'auto' }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <h3 style={{ margin: 0 }}>Cardio eintragen</h3>
                    <button onClick={onClose} aria-label="Schließen" style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex' }}><X size={22} /></button>
                </div>

                {canImport && (
                    <div style={{ marginBottom: 16 }}>
                        <button className="btn-secondary" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} onClick={loadWorkouts} disabled={loadingW}>
                            <Watch size={18} /> {loadingW ? 'Lade …' : 'Von der Uhr laden'}
                        </button>
                        {workouts && workouts.length === 0 && <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginTop: 8 }}>Keine neuen Cardio-Workouts der letzten 3 Tage gefunden.</div>}
                        {workouts && workouts.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                                {workouts.map((w) => (
                                    <button key={w.platformId} onClick={() => pick(w)} style={{ ...chipBtn(false), textAlign: 'left', borderRadius: 12, padding: '10px 12px' }}>
                                        {activityLabel(w.activity)} · {format(new Date(w.startDate), 'EEE, d.M. HH:mm', { locale: de })} · {Math.round(w.durationSec / 60)} min{w.distanceKm ? ` · ${String(w.distanceKm).replace('.', ',')} km` : ''}
                                    </button>
                                ))}
                            </div>
                        )}
                        {imported && <div style={{ fontSize: '0.8rem', color: 'var(--accent)', marginTop: 8 }}>Von der Uhr übernommen. Du kannst alles anpassen.</div>}
                    </div>
                )}

                <div style={{ ...label, marginBottom: 14 }}>
                    Aktivität
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {ACTIVITIES.map((a) => <button key={a.id} onClick={() => setActivity(a.id)} style={chipBtn(activity === a.id)}>{a.icon} {a.label}</button>)}
                    </div>
                </div>

                <div style={{ ...label, marginBottom: 14 }}>
                    Art der Einheit
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {INTENSITIES.map((i) => <button key={i.id} onClick={() => setIntensity(i.id)} style={chipBtn(intensity === i.id)}>{i.label}</button>)}
                    </div>
                    <span style={{ color: 'var(--text-tertiary)' }}>{INTENSITIES.find((i) => i.id === intensity)?.hint}</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                    <label style={label}>Dauer (min)
                        <input className="input-field" type="number" inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} style={{ padding: 8 }} />
                    </label>
                    <label style={label}>Distanz (km, optional)
                        <input className="input-field" type="text" inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} style={{ padding: 8 }} />
                    </label>
                    <label style={label}>Ø Puls (optional)
                        <input className="input-field" type="number" inputMode="numeric" value={avgHr} onChange={(e) => setAvgHr(e.target.value)} style={{ padding: 8 }} />
                    </label>
                    <label style={label}>Max-Puls (optional)
                        <input className="input-field" type="number" inputMode="numeric" value={maxHr} onChange={(e) => setMaxHr(e.target.value)} style={{ padding: 8 }} />
                    </label>
                </div>

                <div style={{ ...label, marginBottom: 14 }}>
                    Anstrengung (RPE 1–10)
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 4 }}>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                            <button key={n} onClick={() => { setRpe(n); setRpeTouched(true); }} aria-label={`RPE ${n}`} style={{ padding: '8px 0', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, background: rpe === n ? 'var(--primary)' : 'var(--bg-card-highlight)', color: rpe === n ? '#fff' : 'var(--text-main)' }}>{n}</button>
                        ))}
                    </div>
                </div>

                {!imported && (
                    <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                        <button onClick={() => setYesterday(false)} style={chipBtn(!yesterday)}>Heute</button>
                        <button onClick={() => setYesterday(true)} style={chipBtn(yesterday)}>Gestern</button>
                    </div>
                )}

                <button className="btn-primary" style={{ width: '100%' }} disabled={!valid} onClick={save}>Speichern</button>
            </motion.div>
        </div>
    );
};
