import { Trash2 } from 'lucide-react';
import { ACTIVITIES, INTENSITIES, activityLabel, cardioIntensity } from '../lib/cardio';
import { logLoadAU } from '../lib/progression';

const chip = { background: 'var(--bg-main)', padding: '4px 10px', borderRadius: '10px', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-secondary)' };

const pace = (min, km) => {
    if (!(min > 0) || !(km > 0)) return null;
    const p = min / km;
    const m = Math.floor(p);
    const s = Math.round((p - m) * 60);
    return `${m}:${String(s === 60 ? 0 : s).padStart(2, '0')} min/km`;
};

/** Anzeige einer Cardio-Einheit (z. B. im Kalender). */
export const CardioLogCard = ({ log, onDelete }) => {
    const min = (log.durationSec || 0) / 60;
    const act = ACTIVITIES.find((a) => a.id === log.activity);
    const au = logLoadAU(log);
    return (
        <div className="card" style={{ padding: '16px', marginBottom: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ fontWeight: 700, color: 'var(--primary)' }}>{act ? act.icon : '💨'} {activityLabel(log.activity)}</div>
                <button
                    onClick={() => { if (window.confirm('Diese Cardio-Einheit löschen?')) onDelete(log); }}
                    aria-label="Cardio-Einheit löschen"
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-tertiary)', cursor: 'pointer', display: 'flex', padding: 4 }}
                ><Trash2 size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span style={chip}>{INTENSITIES.find((i) => i.id === cardioIntensity(log))?.label}</span>
                {min > 0 && <span style={chip}>⏱ {Math.round(min)} min</span>}
                {log.distanceKm > 0 && <span style={chip}>{String(log.distanceKm).replace('.', ',')} km</span>}
                {log.activity === 'run' && pace(min, log.distanceKm) && <span style={chip}>{pace(min, log.distanceKm)}</span>}
                {log.avgHr > 0 && <span style={chip}>♥ Ø {log.avgHr}{log.maxHr ? ` · max ${log.maxHr}` : ''}</span>}
                {log.rpe > 0 && <span style={chip}>RPE {log.rpe}</span>}
                {au && <span style={chip}>{Math.round(au)} AU</span>}
                {(log.kcal > 0 || log.kcalWatch > 0) && <span style={chip}>≈ {log.kcal || log.kcalWatch} kcal</span>}
            </div>
        </div>
    );
};
