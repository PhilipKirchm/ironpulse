import { useState } from 'react';
import { HeartPulse, ChevronDown, ChevronUp } from 'lucide-react';
import { useData } from '../hooks/useData';
import { subDays } from 'date-fns';
import { dateKey, wellnessScore } from '../lib/progression';
import { CARDIO_GOALS, hrMaxFor, hrZones, estimateVo2max, recommendCardio } from '../lib/cardio';

const COLOR = { rest: 'var(--accent)', easy: 'var(--primary)', tempo: '#ff9f0a', interval: 'var(--danger)' };
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

/** Cardio-Empfehlung fuer heute: locker, intensive Dauermethode oder Intervalle, je nach Ziel und Erholung. */
export const CardioCard = ({ watch, onLog }) => {
    const { data, getWorkoutForDate, getActualWorkoutForDate, getCycleInfo } = useData();
    const [open, setOpen] = useState(false);

    const goalId = data.goals?.cardioGoal || 'health';
    const goal = CARDIO_GOALS.find((g) => g.id === goalId) || CARDIO_GOALS[0];
    const age = num(data.goals?.age);
    const observedMax = Math.max(0, ...(data.logs || []).filter((l) => l.kind === 'cardio').map((l) => l.maxHr || 0));
    const hrMax = hrMaxFor({ age, observedMax: observedMax || null });
    const summary = watch && watch.summary;
    const hrRest = (summary && summary.rhr) || num(data.goals?.restingHr) || null;
    const wellness = (data.wellness || {})[dateKey(new Date())];
    const readinessPct = wellness ? wellnessScore(wellness) : null;

    const rec = recommendCardio({
        goal: goalId, now: new Date(), logs: data.logs || [], readinessPct, cycle: getCycleInfo(),
        todayName: getWorkoutForDate(new Date())?.name || '',
        yesterdayName: getActualWorkoutForDate(subDays(new Date(), 1))?.name || '',
        hrMax, hrRest, rhrDelta: summary ? summary.rhrDelta : null
    });
    const zones = hrZones({ hrMax, hrRest });
    const vo2 = (summary && summary.vo2max) || estimateVo2max({ hrMax, hrRest });
    const vo2FromWatch = Boolean(summary && summary.vo2max);

    return (
        <div className="card" style={{ padding: 16, marginBottom: 16, borderLeft: `4px solid ${COLOR[rec.kind]}`, borderRadius: '0 14px 14px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}><HeartPulse size={18} color={COLOR[rec.kind]} /> Cardio heute</div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>Ziel: {goal.label}</span>
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{rec.title}</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                {rec.summary}{rec.target ? ` Ziel-Puls: ${rec.target}.` : ''} RPE {rec.rpe}.
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button className="btn-primary" style={{ flex: 1 }} onClick={onLog}>Cardio eintragen</button>
                <button className="btn-secondary" onClick={() => setOpen(!open)} aria-label="Details" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    Details {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
            </div>

            {open && (
                <div style={{ marginTop: 14, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-main)', marginBottom: 4 }}>Ablauf</div>
                    <ol style={{ margin: '0 0 10px 0', paddingLeft: 18 }}>{rec.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                    {rec.alternative && <div style={{ marginBottom: 10 }}><b style={{ fontWeight: 600 }}>Alternative:</b> {rec.alternative}</div>}
                    {rec.why.length > 0 && (
                        <>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', marginBottom: 4 }}>Warum das heute passt</div>
                            <ul style={{ margin: '0 0 10px 0', paddingLeft: 18 }}>{rec.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
                        </>
                    )}
                    <div style={{ marginBottom: 6 }}>
                        <b style={{ fontWeight: 600 }}>Diese Woche:</b> {rec.weekly.minutes} min Cardio, davon {rec.weekly.hardMinutes} min intensiv ({rec.weekly.hardSessions} intensive Einheit{rec.weekly.hardSessions === 1 ? '' : 'en'}).
                    </div>
                    {goalId === 'vo2max' && (
                        <div style={{ marginBottom: 10 }}>
                            Für eine bessere VO₂max: 1 bis 2 intensive Einheiten pro Woche (zum Beispiel 4 × 4 Minuten), dazu 1 bis 2 lockere Einheiten, mindestens 8 bis 12 Wochen. Der Erfolg zeigt sich in der VO₂max deiner Uhr und im sinkenden Ruhepuls.
                        </div>
                    )}
                    {vo2 && (
                        <div style={{ marginBottom: 10 }}>
                            <b style={{ fontWeight: 600 }}>VO₂max:</b> {String(vo2).replace('.', ',')} ml/min/kg {vo2FromWatch ? '(Uhr)' : '(grobe Schätzung aus Ruhe- und Max-Puls)'}
                        </div>
                    )}
                    {zones ? (
                        <>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', marginBottom: 4 }}>Deine Pulszonen {hrRest ? '(mit Ruhepuls)' : '(% vom Max-Puls)'}</div>
                            {zones.map((z) => <div key={z.zone}>Zone {z.zone} · {z.name}: {z.from}–{z.to} bpm</div>)}
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', marginTop: 6 }}>Max-Puls {hrMax} (Formel nach Alter, höchster gemessener Wert zählt, wenn er darüber liegt).</div>
                        </>
                    ) : (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)' }}>Trage dein Alter unter Fortschritt → Ziele ein, dann berechne ich dir Pulszonen und konkrete Pulswerte.</div>
                    )}
                </div>
            )}
        </div>
    );
};
