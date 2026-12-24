import { Watch, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';
import { openHealthSettings } from '../lib/watch';

const Tile = ({ label, value, sub, warn }) => (
    <div style={{ background: 'var(--bg-card-highlight)', borderRadius: 10, padding: '10px 8px', textAlign: 'center' }}>
        <div style={{ fontSize: '1.05rem', fontWeight: 800, color: warn ? '#ff9f0a' : 'var(--text-main)' }}>{value}</div>
        <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', marginTop: 2 }}>{label}</div>
        {sub && <div style={{ fontSize: '0.65rem', color: warn ? '#ff9f0a' : 'var(--text-tertiary)', marginTop: 2 }}>{sub}</div>}
    </div>
);

/** Tageswerte deiner Uhr (Health Connect): Schritte, Puls, Ruhepuls, Schlaf, VO2max. */
export const WatchCard = ({ watch }) => {
    const { status, summary, loading, refresh, connect } = watch;
    if (!status || !status.supported) return null; // Browser: Karte ausblenden

    const wrap = { padding: 16, marginBottom: 16 };

    if (!status.available) {
        return (
            <div className="card" style={wrap}>
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}><Watch size={18} color="var(--primary)" /> Uhr verbinden</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '8px 0 12px' }}>{status.reason} Auf Android 13 und älter muss „Health Connect“ aus dem Play Store installiert sein.</div>
                <button className="btn-secondary" style={{ width: '100%' }} onClick={openHealthSettings}>Health Connect öffnen</button>
            </div>
        );
    }

    if (!status.authorized) {
        return (
            <div className="card" style={wrap}>
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}><Watch size={18} color="var(--primary)" /> Uhr verbinden</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '8px 0 12px', lineHeight: 1.5 }}>
                    Deine Samsung Watch schickt die Daten über Samsung Health an Health Connect. Aktiviere dort die Synchronisierung (Samsung Health → Einstellungen → Health Connect) und erlaube IronPulse dann den Zugriff.
                </div>
                <button className="btn-primary" style={{ width: '100%' }} onClick={connect}>Zugriff erlauben</button>
            </div>
        );
    }

    const s = summary || {};
    const sleepH = s.sleepMin ? `${Math.floor(s.sleepMin / 60)}:${String(s.sleepMin % 60).padStart(2, '0')} h` : '–';
    return (
        <div className="card" style={wrap}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}><Watch size={18} color="var(--primary)" /> Deine Uhr heute</div>
                <button onClick={refresh} aria-label="Aktualisieren" disabled={loading} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', opacity: loading ? 0.5 : 1 }}><RefreshCw size={18} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <Tile label="Schritte" value={s.steps != null ? s.steps.toLocaleString('de-AT') : '–'} />
                <Tile label="Puls" value={s.hrNow ? `${s.hrNow.bpm}` : '–'} sub={s.hrNow ? format(new Date(s.hrNow.at), 'HH:mm') : null} />
                <Tile label="Ruhepuls" value={s.rhr != null ? s.rhr : '–'} sub={s.rhrDelta != null ? `${s.rhrDelta > 0 ? '+' : ''}${s.rhrDelta} zum Schnitt` : null} warn={s.rhrDelta >= 5} />
                <Tile label="Schlaf" value={sleepH} warn={s.sleepMin != null && s.sleepMin < 360} sub={s.sleepMin != null && s.sleepMin < 360 ? 'wenig' : null} />
                <Tile label="Aktive kcal" value={s.activeKcal != null ? s.activeKcal : '–'} />
                <Tile label="VO₂max" value={s.vo2max != null ? s.vo2max : '–'} sub={s.hrv != null ? `HRV ${s.hrv} ms` : null} />
            </div>
            {!summary && !loading && <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 10 }}>Noch keine Daten. Öffne einmal Samsung Health, damit die Uhr synchronisiert.</div>}
            {s.rhrDelta >= 5 && <div style={{ fontSize: '0.75rem', color: '#ff9f0a', marginTop: 10 }}>Dein Ruhepuls ist erhöht. Das kann auf Müdigkeit oder Stress hindeuten, nimm es heute etwas ruhiger.</div>}
            {s.sleepMin != null && s.sleepMin < 360 && <div style={{ fontSize: '0.75rem', color: '#ff9f0a', marginTop: 6 }}>Weniger als 6 Stunden Schlaf: Plane heute lieber weniger Intensität ein.</div>}
        </div>
    );
};
