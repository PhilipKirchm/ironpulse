import { Flame } from 'lucide-react';
import { useData } from '../hooks/useData';
import { isRestDayName } from '../data/plans';
import { calorieProfile, averageSessionKcal } from '../lib/nutrition';

const nf = (n) => Math.round(n).toLocaleString('de-AT');

const DayBox = ({ title, kcal, macros, highlight }) => (
    <div style={{ flex: 1, background: 'rgba(0,0,0,0.2)', border: highlight ? '1px solid var(--accent)' : '1px solid transparent', borderRadius: 12, padding: 12 }}>
        <div style={{ fontSize: '0.75rem', color: highlight ? 'var(--accent)' : 'var(--text-secondary)', marginBottom: 4, fontWeight: 600 }}>
            {title}{highlight ? ' · heute' : ''}
        </div>
        <div style={{ fontSize: '1.3rem', fontWeight: 800 }}>{nf(kcal)} <span style={{ fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-tertiary)' }}>kcal</span></div>
        <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', marginTop: 6, lineHeight: 1.5 }}>
            Eiweiß {macros.protein} g<br />Fett {macros.fat} g<br />Kohlenhydrate {macros.carbs} g
        </div>
    </div>
);

/** Kalorienplan aus Koerperdaten, Zielgewicht und tatsaechlichem Training. */
export const CaloriePlan = () => {
    const { data, getWorkoutForDate } = useData();
    const g = data.goals || {};
    const kg = parseFloat(String(g.currentBodyweight || '').replace(',', '.'));

    const avg = averageSessionKcal(data.logs, kg);
    const p = calorieProfile({
        sex: g.sex || 'male', kg: g.currentBodyweight, cm: g.heightCm, age: g.age,
        neatId: g.neat || 'light', targetKg: g.targetBodyweight, rateId: g.rate || 'normal', avgSessionKcal: avg
    });

    const todayIsTraining = !isRestDayName(getWorkoutForDate(new Date())?.name);

    return (
        <div style={{ marginTop: 20, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <Flame size={18} color="#ff9f0a" /> Kalorienplan
            </div>

            {!p ? (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Trage über „Bearbeiten“ Körpergewicht, Zielgewicht, Größe und Alter ein, dann berechne ich deinen Kalorienbedarf.
                </div>
            ) : (
                <>
                    <div style={{ fontSize: '0.85rem', marginBottom: 12 }}>
                        <b>{p.direction < 0 ? 'Abnehmen' : p.direction > 0 ? 'Aufbauen' : 'Gewicht halten'}</b>
                        {p.direction !== 0 && <span style={{ color: 'var(--text-secondary)' }}> · ca. {p.rate.toLocaleString('de-AT')} kg pro Woche, etwa {p.weeks} Wochen bis zum Ziel</span>}
                    </div>

                    <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
                        <DayBox title="Ruhetag" kcal={p.restKcal} macros={p.restMacros} highlight={!todayIsTraining} />
                        <DayBox title="Trainingstag" kcal={p.trainKcal} macros={p.trainMacros} highlight={todayIsTraining} />
                    </div>

                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                        Grundumsatz: {nf(p.bmr)} kcal · Alltagsbedarf ohne Training: {nf(p.maintenanceRest)} kcal<br />
                        Training: ca. {nf(p.trainBonus)} kcal pro Einheit {avg ? '(Schnitt deiner letzten 4 Wochen)' : '(Annahme, bis du Einheiten mit Dauer und RPE hast)'}
                        {!(kg > 0) && <><br />Tipp: Mit deinem Körpergewicht wird die Schätzung genauer.</>}
                    </div>

                    {p.rateCapped && (
                        <div style={{ marginTop: 10, fontSize: '0.78rem', color: '#ff9f0a' }}>
                            Das gewählte Tempo habe ich auf einen gesunden Wert begrenzt (max. {p.direction > 0 ? '0,5' : '1'} % deines Körpergewichts pro Woche).
                        </div>
                    )}
                    {p.floorApplied && (
                        <div style={{ marginTop: 10, fontSize: '0.78rem', color: '#ff9f0a' }}>
                            Die Untergrenze ({nf(p.floor)} kcal) greift. Weniger solltest du ohne ärztliche Begleitung nicht essen. Lieber das Tempo senken und länger dranbleiben.
                        </div>
                    )}

                    <div style={{ marginTop: 12, fontSize: '0.7rem', color: 'var(--text-tertiary)', lineHeight: 1.5 }}>
                        Schätzwerte (Mifflin-St Jeor, MET). Kein Ersatz für ärztlichen oder ernährungsberaterischen Rat. Vergleiche nach 2 bis 3 Wochen mit deinem Gewichtsverlauf und passe an.
                    </div>
                </>
            )}
        </div>
    );
};
