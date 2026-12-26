
import { useData } from '../hooks/useData';
import { motion } from 'framer-motion';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Trophy, Target, TrendingUp } from 'lucide-react';
import { useState, useEffect } from 'react';
import { TrainingLoad } from './TrainingLoad';
import { machineLabel, isAssisted } from '../data/exercises';
import { CaloriePlan } from './CaloriePlan';
import { CARDIO_GOALS } from '../lib/cardio';
import { NEAT_OPTIONS, RATE_OPTIONS } from '../lib/nutrition';

export const StatsView = () => {
    const { data, setGoal, getAllExercises, bestsByExercise } = useData();
    const [selectedExercise, setSelectedExercise] = useState('bench_press');
    const [selectedMachine, setSelectedMachine] = useState(null);
    const [isEditingGoals, setIsEditingGoals] = useState(false);
    const [tempGoals, setTempGoals] = useState({ current: '', target: '', height: '', age: '', sex: 'male', neat: 'light', rate: 'normal', cardioGoal: 'health', restingHr: '' });

    // Init temp goals on load (or when data changes)
    useEffect(() => {
        setTempGoals({
            current: data.goals.currentBodyweight || '',
            target: data.goals.targetBodyweight || '',
            height: data.goals.heightCm || '',
            age: data.goals.age || '',
            sex: data.goals.sex || 'male',
            neat: data.goals.neat || 'light',
            rate: data.goals.rate || 'normal',
            cardioGoal: data.goals.cardioGoal || 'health',
            restingHr: data.goals.restingHr || ''
        });
    }, [data.goals]);

    const handleSaveGoals = () => {
        setGoal('currentBodyweight', tempGoals.current);
        setGoal('targetBodyweight', tempGoals.target);
        setGoal('heightCm', tempGoals.height);
        setGoal('age', tempGoals.age);
        setGoal('sex', tempGoals.sex);
        setGoal('neat', tempGoals.neat);
        setGoal('rate', tempGoals.rate);
        setGoal('cardioGoal', tempGoals.cardioGoal);
        setGoal('restingHr', tempGoals.restingHr);
        setIsEditingGoals(false);
    };

    // Geraete, auf denen diese Uebung trainiert wurde (zuletzt benutztes zuerst)
    const machinesForExercise = (() => {
        const seen = [];
        [...(data.logs || [])].sort((a, b) => new Date(b.date) - new Date(a.date)).forEach(l => (l.exercises || []).forEach(e => {
            if (e.id === selectedExercise && e.sets && e.sets.length) {
                const m = e.machine || 'Free Weights';
                if (!seen.includes(m)) seen.push(m);
            }
        }));
        return seen;
    })();
    const activeMachine = selectedMachine && (selectedMachine === 'all' || machinesForExercise.includes(selectedMachine))
        ? selectedMachine
        : (machinesForExercise[0] || 'all');
    const exerciseBests = bestsByExercise ? bestsByExercise[selectedExercise] : null;

    // Gegengewicht-Geraet? Dann zaehlt die Last (Koerpergewicht minus Hilfe), nicht das Gewicht am Stapel
    const bwNow = parseFloat(String(data.goals?.currentBodyweight || '').replace(',', '.')) || 0;
    const selectedAssisted = isAssisted(getAllExercises().find(e => e.id === selectedExercise) || { id: selectedExercise });

    // Prepare chart data for selected exercise
    const chartData = (data.logs || [])
        .map(log => {
            if (!log.exercises) return null;
            const exLog = log.exercises.find(e => e.id === selectedExercise);
            if (!exLog || !exLog.sets) return null;
            const logMachine = exLog.machine || 'Free Weights';
            if (activeMachine !== 'all' && logMachine !== activeMachine) return null;
            
            let best1RM = 0;
            let bestWeight = 0;
            let bestReps = 0;

            const assistedLog = selectedAssisted || exLog.assisted;
            const bw = exLog.bw || bwNow;
            exLog.sets.forEach(s => {
                const w = parseFloat(s.weight) || 0;
                const r = parseFloat(s.reps) || 0;
                if (assistedLog) {
                    if (!(bw > 0) || r <= 0 || s.type === 'warmup') return;
                    const load = Math.max(0, bw - w);
                    if (load <= 0) return;
                    const est = load * (1 + r / 30);
                    if (est > best1RM) { best1RM = est; bestWeight = w; bestReps = r; }
                    return;
                }
                if (w > 0 && r > 0) {
                    // Epley Formula for 1RM estimate
                    const oneRM = w * (1 + r / 30);
                    if (oneRM > best1RM) {
                        best1RM = oneRM;
                        bestWeight = w;
                        bestReps = r;
                    }
                } else if (w > 0 && r === 0) {
                    if (w > best1RM) {
                        best1RM = w;
                        bestWeight = w;
                        bestReps = 1;
                    }
                }
            });

            if (best1RM === 0) return null;
            const isAssistedPoint = Boolean(assistedLog);

            return {
                date: new Date(log.date).toLocaleDateString('de-AT'),
                weight: Math.round(best1RM),
                actualWeight: bestWeight,
                actualReps: bestReps,
                machine: logMachine,
                assisted: isAssistedPoint,
                timestamp: new Date(log.date).getTime()
            };
        })
        .filter(Boolean)
        .sort((a, b) => a.timestamp - b.timestamp);

    // Get list of exercises user has actually done for the dropdown
    const availableExercisesIds = Object.keys(data.prs || {});

    // Map IDs to exercises to get names
    const allExercisesList = getAllExercises();

    // Effect to set first available exercise as default if bench isn't available
    useEffect(() => {
        if (availableExercisesIds.length > 0 && !availableExercisesIds.includes(selectedExercise)) {
            setSelectedExercise(availableExercisesIds[0]);
        }
    }, [availableExercisesIds, selectedExercise]);

    return (
        <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ padding: '24px', paddingBottom: '100px' }}
        >
            <h1 className="title-lg" style={{ paddingTop: '40px' }}>Fortschritt</h1>

            <TrainingLoad />

            {/* Goals Section */}
            <div className="card" style={{ padding: '24px', marginBottom: '24px', background: 'linear-gradient(135deg, var(--bg-card) 0%, #2c2c2e 100%)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Target color="var(--accent)" /> Ziele
                    </h3>
                    <button
                        onClick={() => isEditingGoals ? handleSaveGoals() : setIsEditingGoals(true)}
                        style={{ background: isEditingGoals ? 'var(--primary)' : 'rgba(255,255,255,0.1)', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, fontSize: '0.8rem' }}
                    >
                        {isEditingGoals ? 'Speichern' : 'Bearbeiten'}
                    </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.2)', padding: '16px', borderRadius: '12px' }}>
                    <div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Körpergewicht</div>
                        {isEditingGoals ? (
                            <input
                                className="input-field"
                                type="number"
                                placeholder="kg"
                                value={tempGoals.current}
                                onChange={e => setTempGoals(prev => ({ ...prev, current: e.target.value }))}
                                style={{ width: '80px', padding: '6px' }}
                                autoFocus
                            />
                        ) : (
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>
                                {data.goals.currentBodyweight || '--'} <span style={{ fontSize: '0.9rem', color: 'var(--text-tertiary)' }}>kg</span>
                            </div>
                        )}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Zielgewicht</div>
                        {isEditingGoals ? (
                            <input
                                className="input-field"
                                type="number"
                                placeholder="kg"
                                value={tempGoals.target}
                                onChange={e => setTempGoals(prev => ({ ...prev, target: e.target.value }))}
                                style={{ width: '80px', padding: '6px', textAlign: 'right' }}
                            />
                        ) : (
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--accent)' }}>
                                {data.goals.targetBodyweight || '--'} <span style={{ fontSize: '0.9rem', color: 'var(--text-tertiary)' }}>kg</span>
                            </div>
                        )}
                    </div>
                </div>

                {isEditingGoals && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px' }}>
                        <label style={goalLabel}>Größe (cm)
                            <input className="input-field" type="number" inputMode="decimal" value={tempGoals.height} onChange={e => setTempGoals(prev => ({ ...prev, height: e.target.value }))} style={{ padding: '8px' }} />
                        </label>
                        <label style={goalLabel}>Alter (Jahre)
                            <input className="input-field" type="number" inputMode="numeric" value={tempGoals.age} onChange={e => setTempGoals(prev => ({ ...prev, age: e.target.value }))} style={{ padding: '8px' }} />
                        </label>
                        <label style={{ ...goalLabel, gridColumn: 'span 2' }}>Geschlecht
                            <select className="input-field" value={tempGoals.sex} onChange={e => setTempGoals(prev => ({ ...prev, sex: e.target.value }))} style={{ padding: '8px' }}>
                                <option value="male">Männlich</option>
                                <option value="female">Weiblich</option>
                            </select>
                        </label>
                        <label style={{ ...goalLabel, gridColumn: 'span 2' }}>Alltag (ohne Training)
                            <select className="input-field" value={tempGoals.neat} onChange={e => setTempGoals(prev => ({ ...prev, neat: e.target.value }))} style={{ padding: '8px' }}>
                                {NEAT_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                            </select>
                        </label>
                        <label style={{ ...goalLabel, gridColumn: 'span 2' }}>Tempo bis zum Ziel
                            <select className="input-field" value={tempGoals.rate} onChange={e => setTempGoals(prev => ({ ...prev, rate: e.target.value }))} style={{ padding: '8px' }}>
                                {RATE_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label} (ca. {o.kgPerWeek.toLocaleString('de-AT')} kg pro Woche)</option>)}
                            </select>
                        </label>
                        <label style={{ ...goalLabel, gridColumn: 'span 2' }}>Cardio-Ziel
                            <select className="input-field" value={tempGoals.cardioGoal} onChange={e => setTempGoals(prev => ({ ...prev, cardioGoal: e.target.value }))} style={{ padding: '8px' }}>
                                {CARDIO_GOALS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                            </select>
                        </label>
                        <label style={{ ...goalLabel, gridColumn: 'span 2' }}>Ruhepuls (optional, falls keine Uhr)
                            <input className="input-field" type="number" inputMode="numeric" value={tempGoals.restingHr} onChange={e => setTempGoals(prev => ({ ...prev, restingHr: e.target.value }))} style={{ padding: '8px' }} />
                        </label>
                    </div>
                )}

                <CaloriePlan />
            </div>

            {/* Chart Section */}
            <div className="card" style={{ padding: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <TrendingUp color="var(--primary)" /> Kraft
                    </h3>
                    <select
                        value={selectedExercise}
                        onChange={e => { setSelectedExercise(e.target.value); setSelectedMachine(null); }}
                        className="input-field"
                        style={{ width: 'auto', maxWidth: '150px', padding: '8px', fontSize: '0.9rem', textOverflow: 'ellipsis' }}
                    >
                        {availableExercisesIds.map(id => {
                            const found = allExercisesList.find(e => e.id === id);
                            return (
                                <option key={id} value={id}>{found ? found.name : id.replace(/_/g, ' ')}</option>
                            );
                        })}
                        {availableExercisesIds.length === 0 && <option>Keine Daten</option>}
                    </select>
                </div>

                {machinesForExercise.length > 0 && (
                    <div style={{ marginBottom: '16px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            {machinesForExercise.map(m => (
                                <button key={m} onClick={() => setSelectedMachine(m)} style={machineChip(activeMachine === m)}>
                                    {machineLabel(m)}{exerciseBests?.byMachine?.[m] !== undefined && (exerciseBests.byMachine[m] > 0 || selectedAssisted) ? ` · ${exerciseBests.byMachine[m]} kg${selectedAssisted ? ' Hilfe' : ''}` : ''}
                                </button>
                            ))}
                            {machinesForExercise.length > 1 && (
                                <button onClick={() => setSelectedMachine('all')} style={machineChip(activeMachine === 'all')}>Alle Geräte</button>
                            )}
                        </div>
                        {machinesForExercise.length > 1 && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: '8px' }}>
                                Gewichte verschiedener Geräte sind nicht direkt vergleichbar (andere Hebel und Kurven). Das Diagramm zeigt deshalb standardmäßig ein Gerät.
                            </div>
                        )}
                    </div>
                )}

                {selectedAssisted && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', background: 'rgba(10, 132, 255, 0.08)', padding: '8px 10px', borderRadius: '8px', marginBottom: '12px' }}>
                        Gegengewicht-Gerät: Das Diagramm zeigt deine echte Last (Körpergewicht minus Hilfe). Je weniger Hilfe, desto höher die Linie.{!(bwNow > 0) ? ' Trage dein Körpergewicht unter Ziele ein, damit ich sie berechnen kann.' : ''}
                    </div>
                )}

                <div style={{ height: '300px', width: '100%', position: 'relative' }}>
                    {chartData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={chartData}>
                                <XAxis dataKey="date" stroke="var(--text-tertiary)" tick={{ fontSize: 10 }} />
                                <YAxis stroke="var(--text-tertiary)" tick={{ fontSize: 10 }} domain={['auto', 'auto']} />
                                <Tooltip
                                    content={({ active, payload, label }) => {
                                        if (active && payload && payload.length) {
                                            const data = payload[0].payload;
                                            return (
                                                <div style={{ background: 'var(--bg-card)', padding: '12px', borderRadius: '12px', boxShadow: '0 8px 16px rgba(0,0,0,0.4)', border: '1px solid var(--border)' }}>
                                                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '4px' }}>{label}{data.machine && data.machine !== 'Free Weights' ? ` · ${machineLabel(data.machine)}` : ''}</div>
                                                    <div style={{ color: 'var(--primary)', fontWeight: 'bold', fontSize: '1.1rem' }}>{data.weight} kg <span style={{fontSize: '0.7rem', color: 'var(--text-tertiary)'}}>(geschätztes 1RM)</span></div>
                                                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '4px' }}>Bester Satz: {data.actualWeight}kg{data.assisted ? ' Hilfe' : ''} × {data.actualReps}</div>
                                                </div>
                                            );
                                        }
                                        return null;
                                    }}
                                />
                                <Line type="monotone" dataKey="weight" stroke="var(--primary)" strokeWidth={4} activeDot={{ r: 6, fill: 'var(--primary)', stroke: 'white' }} dot={{ r: 4, fill: 'var(--bg-card)', stroke: 'var(--primary)', strokeWidth: 2 }} />
                            </LineChart>
                        </ResponsiveContainer>
                    ) : (
                        <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', gap: '12px' }}>
                            <div style={{ width: 40, height: 40, borderRadius: '50%', border: '2px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.5 }}>
                                <TrendingUp size={20} />
                            </div>
                            <span style={{ fontSize: '0.9rem', textAlign: 'center' }}>
                                Noch keine Trainingsdaten.<br />
                                <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>Trage ein Workout ein, um deinen Fortschritt zu sehen!</span>
                            </span>
                        </div>
                    )}
                </div>
            </div>
        </motion.div>
    );
};

const machineChip = (active) => ({
    padding: '6px 12px', borderRadius: '16px', border: 'none', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600,
    background: active ? 'var(--primary)' : 'var(--bg-card-highlight)', color: active ? '#fff' : 'var(--text-secondary)'
});

const goalLabel = { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)' };
