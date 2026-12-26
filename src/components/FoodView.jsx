import { useState } from 'react';
import { motion } from 'framer-motion';
import { addDays, format, isSameDay } from 'date-fns';
import { de } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { useData } from '../hooks/useData';
import { isRestDayName } from '../data/plans';
import { dateKey } from '../lib/progression';
import { MEALS, sumEntries, scaleNutrition } from '../lib/food';
import { calorieProfile, averageSessionKcal, burnedOn, dailyTarget } from '../lib/nutrition';
import { AddFoodSheet } from './AddFoodSheet';

const nf = (n) => Math.round(n).toLocaleString('de-AT');
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

const Bar = ({ label, value, target, unit, color }) => {
    const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
    const over = target > 0 && value > target * 1.05;
    return (
        <div style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 4 }}>
                <span style={{ fontWeight: 600 }}>{label}</span>
                <span style={{ color: 'var(--text-secondary)' }}>{nf(value)}{target ? ` / ${nf(target)}` : ''} {unit}</span>
            </div>
            <div style={{ height: 6, background: 'var(--bg-card-highlight)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: over ? '#ff9f0a' : color, borderRadius: 3, transition: 'width 0.3s' }} />
            </div>
        </div>
    );
};

// Eintrag bearbeiten: Menge, Mahlzeit, loeschen
const EntrySheet = ({ entry, dayKey, onClose }) => {
    const { updateFoodEntry, deleteFoodEntry } = useData();
    const [grams, setGrams] = useState(String(entry.grams));
    const [meal, setMeal] = useState(entry.meal);
    const amount = num(grams);
    const preview = scaleNutrition(entry.per100, amount);
    const save = () => {
        if (!(amount > 0)) return;
        updateFoodEntry(dayKey, entry.id, { grams: amount, meal, ...preview });
        onClose();
    };
    return (
        <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 230, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
            <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} onClick={(e) => e.stopPropagation()}
                style={{ width: 'min(500px, 100%)', boxSizing: 'border-box', background: 'var(--bg-card)', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 0px))' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{entry.name}</h3>
                    <button onClick={onClose} aria-label="Schließen" style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex' }}><X size={22} /></button>
                </div>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 12 }}>Menge (g oder ml)
                    <input className="input-field" type="text" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} style={{ padding: 10, fontSize: '1.1rem' }} />
                </label>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 12 }}>
                    {preview.kcal} kcal · Eiweiß {preview.protein} g · KH {preview.carbs} g · Fett {preview.fat} g
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                    {MEALS.map((m) => (
                        <button key={m.id} onClick={() => setMeal(m.id)} style={{ padding: '8px 12px', borderRadius: 14, border: 'none', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600, background: meal === m.id ? 'var(--primary)' : 'var(--bg-card-highlight)', color: meal === m.id ? '#fff' : 'var(--text-secondary)' }}>{m.label}</button>
                    ))}
                </div>
                <button className="btn-primary" style={{ width: '100%' }} disabled={!(amount > 0)} onClick={save}>Speichern</button>
                <button className="btn-secondary" style={{ width: '100%', marginTop: 10, color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                    onClick={() => { deleteFoodEntry(dayKey, entry.id); onClose(); }}>
                    <Trash2 size={16} /> Löschen
                </button>
            </motion.div>
        </div>
    );
};

/** Essen tracken: Kalorien und Makros des Tages gegen dein Ziel (Training wird mitgerechnet). */
export const FoodView = () => {
    const { data, getWorkoutForDate } = useData();
    const [day, setDay] = useState(() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; });
    const [addMeal, setAddMeal] = useState(null); // null | mealId
    const [editEntry, setEditEntry] = useState(null);

    const key = dateKey(day);
    const entries = (data.food || {})[key] || [];
    const totals = sumEntries(entries);
    const isToday = isSameDay(day, new Date());

    const g = data.goals || {};
    const kg = num(g.currentBodyweight);
    const profile = calorieProfile({
        sex: g.sex || 'male', kg: g.currentBodyweight, cm: g.heightCm, age: g.age,
        neatId: g.neat || 'light', targetKg: g.targetBodyweight, rateId: g.rate || 'normal',
        avgSessionKcal: averageSessionKcal(data.logs, kg)
    });
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const planned = day >= todayStart && !isRestDayName(getWorkoutForDate(day)?.name);
    const target = dailyTarget(profile, { burnedKcal: burnedOn(data.logs, kg, day), planned });
    const remaining = target ? target.kcal - totals.kcal : null;

    return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ padding: '24px', paddingBottom: '100px' }}>
            <h1 className="title-lg" style={{ paddingTop: '40px' }}>Essen</h1>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '4px 0 16px' }}>
                <button onClick={() => setDay(addDays(day, -1))} aria-label="Vorheriger Tag" style={navBtn}><ChevronLeft size={22} /></button>
                <div style={{ fontWeight: 600 }}>{isToday ? 'Heute' : format(day, 'EEEE, d. MMMM', { locale: de })}</div>
                <button onClick={() => setDay(addDays(day, 1))} disabled={isToday} aria-label="Nächster Tag" style={{ ...navBtn, opacity: isToday ? 0.3 : 1 }}><ChevronRight size={22} /></button>
            </div>

            <div className="card" style={{ padding: 18, marginBottom: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 12 }}>
                    <div>
                        <div style={{ fontSize: '2rem', fontWeight: 800, lineHeight: 1 }}>{nf(totals.kcal)}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>{target ? `von ${nf(target.kcal)} kcal` : 'kcal gegessen'}</div>
                    </div>
                    {remaining != null && (
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '1.2rem', fontWeight: 700, color: remaining >= 0 ? 'var(--accent)' : '#ff9f0a' }}>{nf(Math.abs(remaining))}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{remaining >= 0 ? 'noch übrig' : 'drüber'}</div>
                        </div>
                    )}
                </div>
                {target && <Bar label="Kalorien" value={totals.kcal} target={target.kcal} unit="kcal" color="var(--primary)" />}
                <Bar label="Eiweiß" value={totals.protein} target={target ? target.macros.protein : 0} unit="g" color="var(--accent)" />
                <Bar label="Kohlenhydrate" value={totals.carbs} target={target ? target.macros.carbs : 0} unit="g" color="#ff9f0a" />
                <Bar label="Fett" value={totals.fat} target={target ? target.macros.fat : 0} unit="g" color="#bf5af2" />
                <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', marginTop: 8, lineHeight: 1.5 }}>
                    {target
                        ? `Tagesziel inklusive Training: ${target.burn > 0 ? `ca. ${nf(target.burn)} kcal ${planned && burnedOn(data.logs, kg, day) <= 0 ? 'geplant' : 'verbraucht'}` : 'heute kein Training'}. Aus deinen Zielen berechnet.`
                        : 'Trage unter Fortschritt → Ziele Körpergewicht, Zielgewicht, Größe und Alter ein, dann zeige ich dir dein Kalorienziel.'}
                </div>
            </div>

            {MEALS.map((m) => {
                const items = entries.filter((e) => e.meal === m.id);
                const sum = sumEntries(items);
                return (
                    <div key={m.id} className="card" style={{ padding: 14, marginBottom: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: items.length ? 8 : 0 }}>
                            <div style={{ fontWeight: 700 }}>{m.label} <span style={{ fontWeight: 400, color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>{items.length ? `· ${nf(sum.kcal)} kcal` : ''}</span></div>
                            <button onClick={() => setAddMeal(m.id)} aria-label={`${m.label} hinzufügen`} style={{ background: 'var(--primary)', border: 'none', color: '#fff', borderRadius: 16, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Plus size={18} /></button>
                        </div>
                        {items.map((e) => (
                            <button key={e.id} onClick={() => setEditEntry(e)} style={{ width: '100%', background: 'transparent', border: 'none', borderTop: '1px solid var(--border)', color: 'var(--text-main)', textAlign: 'left', padding: '10px 0', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                                <span style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: '0.9rem', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.name}</div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>{nf(e.grams)} g · E {e.protein} · KH {e.carbs} · F {e.fat}</div>
                                </span>
                                <span style={{ fontWeight: 600, fontSize: '0.9rem', flexShrink: 0 }}>{nf(e.kcal)}</span>
                            </button>
                        ))}
                    </div>
                );
            })}

            <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', lineHeight: 1.5, marginTop: 8 }}>
                Produktdaten stammen von Open Food Facts (offene Datenbank, von Nutzern gepflegt). Prüfe die Nährwerte bei Bedarf auf der Packung.
            </div>

            {addMeal && <AddFoodSheet dayKey={key} defaultMeal={addMeal} onClose={() => setAddMeal(null)} />}
            {editEntry && <EntrySheet entry={editEntry} dayKey={key} onClose={() => setEditEntry(null)} />}
        </motion.div>
    );
};

const navBtn = { background: 'var(--bg-card-highlight)', border: 'none', color: 'var(--text-main)', borderRadius: 12, width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' };
