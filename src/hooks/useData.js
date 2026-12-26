
import { useState, useEffect, useMemo, createContext, useContext, createElement } from 'react';
import { isSameDay, parseISO } from 'date-fns';
import { cycleInfo, dateKey } from '../lib/progression';
import { activityLabel } from '../lib/cardio';
import { PLANS, ADHOC_TYPES } from '../data/plans';
import { EXERCISES as DEFAULT_EXERCISES, isAssisted } from '../data/exercises';

const DataContext = createContext(null);

const STORAGE_KEY_BASE = 'fitness_app_v4'; 
const IS_TEST_BUILD = false; 

const GLOBAL_USERS_KEY = 'fitness_app_users';
const ACTIVE_USER_KEY = 'fitness_app_activeUser';

function getActiveUser() {
    try { return localStorage.getItem(ACTIVE_USER_KEY) || null; } catch { return null; }
}
function getGlobalUsers() {
    try { return JSON.parse(localStorage.getItem(GLOBAL_USERS_KEY) || '{}'); } catch { return {}; }
}
function setGlobalUsers(users) {
    localStorage.setItem(GLOBAL_USERS_KEY, JSON.stringify(users));
}
function setActiveUserStore(name) {
    if (name) localStorage.setItem(ACTIVE_USER_KEY, name);
    else localStorage.removeItem(ACTIVE_USER_KEY);
}

const INITIAL_DATA = {
    currentPlanId: null,
    currentDayIndex: 0,
    prs: {}, // { exerciseId: weight }
    customOverrides: {}, // { planId: { dayId: [exerciseIds] } }
    goals: {}, // { currentBodyweight, targetBodyweight }
    customExercises: [], // [{ id, name, muscle, type, substitutes }]
    startDate: new Date().toISOString(), // Track when user started for deload cycles
    logs: [], // Track completed workouts
    workoutDrafts: {}, // { dayId: { exercises, setsData } }
    machineSelections: {}, // { exerciseId: 'Technogym' | 'Gym80' | 'Panata' | etc }
    // New: simple auth and custom plans
    user: null, // { name, password }
    customPlans: [], // user created plans (merged with PLANS in memory)
    scheduleOverrides: {}, // { 'YYYY-MM-DD': { planId, dayId } } – anderes Training an einem bestimmten Datum
    wellness: {}, // { 'YYYY-MM-DD': { sleep, energy, soreness, stress } } (1-5, 5 = gut)
    settings: { weeklyProgression: 12 }, // woechentliche Steigerung in Prozent
    cycleStart: null, // Beginn des 4-Wochen-Zyklus (ISO), sonst startDate
    supersets: {}, // { 'planId|dayId': [uebungIds, die mit der naechsten Uebung als Superset verbunden sind] }
    adhocDays: {}, // spontan gewaehlte Trainingsarten: { 'adhoc_upper': { id, name, exercises } }
    food: {}, // gegessen: { 'YYYY-MM-DD': [ { id, foodId, name, grams, meal, kcal, protein, carbs, fat, per100 } ] }
    customFoods: [], // eigene Lebensmittel
    foodCache: {} // zuletzt gescannte Produkte nach Barcode (funktioniert dann auch offline)
    // Note: We merge DEFAULT_EXERCISES + customExercises in memory
};

function useDataProvider() {
    const [activeUser, setActiveUserState] = useState(getActiveUser);

    const [data, setData] = useState(() => {
        const user = getActiveUser();
        if (!user) return INITIAL_DATA;

        const key = `${STORAGE_KEY_BASE}_${user}`;

        try {
            const saved = localStorage.getItem(key);
            if (saved) return { ...INITIAL_DATA, ...JSON.parse(saved) };

            // Migration step for existing users
            const oldSaved = localStorage.getItem(STORAGE_KEY_BASE);
            if (oldSaved) {
                const parsed = JSON.parse(oldSaved);
                if (parsed.user && parsed.user.name === user) {
                    localStorage.setItem(key, oldSaved);
                    return parsed;
                }
            }

            if (IS_TEST_BUILD) return seedData(INITIAL_DATA);
            return INITIAL_DATA;
        } catch {
            return INITIAL_DATA;
        }
    });

    useEffect(() => {
        if (!activeUser) {
            setData(INITIAL_DATA);
            return;
        }

        const key = `${STORAGE_KEY_BASE}_${activeUser}`;
        try {
            const saved = localStorage.getItem(key);
            if (saved) {
                setData({ ...INITIAL_DATA, ...JSON.parse(saved) });
            } else {
                const oldSaved = localStorage.getItem(STORAGE_KEY_BASE);
                if (oldSaved) {
                    const parsed = JSON.parse(oldSaved);
                    if (parsed.user && parsed.user.name === activeUser) {
                        localStorage.setItem(key, oldSaved);
                        setData(parsed);
                        return;
                    }
                }
                setData({ ...INITIAL_DATA, user: { name: activeUser } });
            }
        } catch {
            setData(INITIAL_DATA);
        }
    }, [activeUser]);

    useEffect(() => {
        if (!activeUser) return;
        const key = `${STORAGE_KEY_BASE}_${activeUser}`;
        try {
            localStorage.setItem(key, JSON.stringify(data));
        } catch (err) {
            console.error('Speichern fehlgeschlagen (Speicher voll?)', err);
        }
    }, [data, activeUser]);

    // Logs nur bei Aenderung neu sortieren (vorher: bei jedem Aufruf, fuer jede Uebung, bei jedem Render)
    const logsNewestFirst = useMemo(
        () => [...(data.logs || [])].sort((a, b) => new Date(b.date) - new Date(a.date)),
        [data.logs]
    );

    // Merge default and custom exercises for usage
    const getAllExercises = () => {
        return [...DEFAULT_EXERCISES, ...(data.customExercises || [])];
    }

    // Return built-in + custom plans
    const getAllPlans = () => {
        return [...PLANS, ...(data.customPlans || [])];
    }

    // Select a plan
    const selectPlan = (planId) => {
        setData(prev => ({ ...prev, currentPlanId: planId, currentDayIndex: 0 }));
    };

    const resetPlan = () => {
        // simply unset the current plan but keep logs/prs/drafts intact so progress isn't lost
        setData(prev => ({ ...prev, currentPlanId: null }));
    }

    const registerUser = (name, password) => {
        if (!name) return { ok: false, error: 'Name erforderlich' };
        const users = getGlobalUsers();
        if (users[name]) return { ok: false, error: 'Dieser Name ist bereits vergeben' };
        
        users[name] = password;
        setGlobalUsers(users);
        
        setActiveUserStore(name);
        setActiveUserState(name);
        
        setData(prev => ({ ...prev, user: { name } }));
        setTimeout(() => window.location.reload(), 50);
        return { ok: true };
    };

    const loginUser = (name, password) => {
        if (!name) return { ok: false, error: 'Name erforderlich' };
        const users = getGlobalUsers();
        
        // Fallback to exactly one global storage item if it exists
        const oldSaved = localStorage.getItem(STORAGE_KEY_BASE);
        let fallbackOk = false;
        if (oldSaved) {
            const parsed = JSON.parse(oldSaved);
            if (parsed.user && parsed.user.name === name && parsed.user.password === password) {
                fallbackOk = true;
                users[name] = password;
                setGlobalUsers(users);
            }
        }

        if (users[name] === password || fallbackOk) {
            setActiveUserStore(name);
            setActiveUserState(name);
            setTimeout(() => window.location.reload(), 50);
            return { ok: true };
        }
        return { ok: false, error: 'Name oder Passwort falsch' };
    };

    const logoutUser = () => {
        setActiveUserStore(null);
        setActiveUserState(null);
        setData(INITIAL_DATA);
        setTimeout(() => window.location.reload(), 50);
    };

    // Allow creating a new custom plan and select it immediately
    const addCustomPlan = (plan) => {
        const newId = `custom_${Date.now()}`;
        const newPlan = { id: newId, ...plan };
        setData(prev => ({ ...prev, customPlans: [...(prev.customPlans||[]), newPlan], currentPlanId: newId }));
        return newPlan;
    };

    const updateCustomPlan = (planId, updatedPlan) => {
        let activeId = planId;
        const isCustom = (data.customPlans || []).some(p => p.id === planId);

        if (!isCustom) {
            // Convert built-in plan edit into a new custom plan
            activeId = `custom_${Date.now()}`;
        }

        setData(prev => {
            if (isCustom) {
                // Nur Tage, deren Uebungen im Editor geaendert wurden, verlieren ihre gelernte Uebungsliste
                const oldPlan = (prev.customPlans || []).find(p => p.id === planId);
                const planOv = { ...((prev.customOverrides || {})[planId] || {}) };
                (updatedPlan.days || []).forEach(day => {
                    const old = oldPlan?.days?.find(d => d.id === day.id);
                    if (!old || JSON.stringify(old.exercises) !== JSON.stringify(day.exercises)) delete planOv[day.id];
                });
                return {
                    ...prev,
                    customPlans: (prev.customPlans || []).map(p => p.id === planId ? { ...p, ...updatedPlan } : p),
                    customOverrides: { ...(prev.customOverrides || {}), [planId]: planOv },
                    currentPlanId: planId
                };
            } else {
                const newCustomPlan = { ...updatedPlan, id: activeId };
                // Gelernte Uebungslisten des Original-Plans mitnehmen (ausser bei im Editor geaenderten Tagen)
                const basePlan = PLANS.find(p => p.id === planId);
                const carried = { ...((prev.customOverrides || {})[planId] || {}) };
                (updatedPlan.days || []).forEach(day => {
                    const old = basePlan?.days?.find(d => d.id === day.id);
                    if (!old || JSON.stringify(old.exercises) !== JSON.stringify(day.exercises)) delete carried[day.id];
                });
                return {
                    ...prev,
                    customPlans: [...(prev.customPlans || []), newCustomPlan],
                    customOverrides: { ...(prev.customOverrides || {}), [activeId]: carried },
                    currentPlanId: activeId
                };
            }
        });

        return activeId;
    };

    const duplicatePlan = (planId) => {
        const target = getAllPlans().find(p => p.id === planId);
        if (!target) return null;
        const newPlan = {
            id: `custom_${Date.now()}`,
            name: `${target.name} (Copy)`,
            description: target.description || '',
            days: target.days.map(d => ({
                ...JSON.parse(JSON.stringify(d)),
                exercises: getExercisesForDay(planId, d.id).map(e => e.id)
            }))
        };
        setData(prev => ({
            ...prev,
            customPlans: [...(prev.customPlans || []), newPlan]
        }));
        return newPlan;
    };

    const deleteCustomPlan = (planId) => {
        setData(prev => {
            const newCustoms = (prev.customPlans || []).filter(p => p.id !== planId);
            const nextPlanId = prev.currentPlanId === planId ? (newCustoms[0]?.id || PLANS[0].id) : prev.currentPlanId;
            return {
                ...prev,
                customPlans: newCustoms,
                currentPlanId: nextPlanId
            };
        });
    };

    // Letzte Einheit einer Uebung. Mit machine: bevorzugt die letzte Einheit auf demselben Geraet
    // (Gewichte verschiedener Geraete sind nicht direkt vergleichbar). Gibt es keine, kommt die
    // letzte Einheit eines anderen Geraets mit otherMachine = true.
    const getLastLoggedSession = (exerciseId, machine = null) => {
        const find = (onlyMachine) => {
            for (const log of logsNewestFirst) {
                if (!log.exercises) continue;
                const ex = log.exercises.find(e => e.id === exerciseId);
                if (!ex || !ex.sets || ex.sets.length === 0) continue;
                const exMachine = ex.machine || 'Free Weights';
                if (onlyMachine && exMachine !== onlyMachine) continue;
                const validSets = ex.sets.filter(s => s.weight !== '' && s.weight !== undefined && s.weight !== null && s.type !== 'warmup');
                if (validSets.length > 0) {
                    return {
                        date: log.date,
                        sets: validSets,
                        note: ex.note || '',
                        machine: exMachine,
                        rpe: log.rpe ?? null
                    };
                }
            }
            return null;
        };
        if (machine) {
            const same = find(machine);
            if (same) return { ...same, otherMachine: false };
        }
        const any = find(null);
        return any ? { ...any, otherMachine: Boolean(machine) && any.machine !== machine } : null;
    };

    // Bestleistungen je Uebung und Geraet: { exId: { overall: { weight, machine }, byMachine: { Gym80: 100, ... } } }
    const bestsByExercise = useMemo(() => {
        const out = {};
        (data.logs || []).forEach(log => (log.exercises || []).forEach(ex => {
            const m = ex.machine || 'Free Weights';
            const assisted = isAssisted(ex);
            (ex.sets || []).forEach(s => {
                const w = parseFloat(s.weight);
                if (isNaN(w) || s.type === 'warmup') return;
                if (assisted) {
                    // Gegengewicht: weniger Hilfe ist besser
                    if (w < 0) return;
                    const e = out[ex.id] || (out[ex.id] = { assisted: true, overall: { weight: w, machine: m }, byMachine: {} });
                    if (e.byMachine[m] === undefined || w < e.byMachine[m]) e.byMachine[m] = w;
                    if (w < e.overall.weight) e.overall = { weight: w, machine: m };
                    return;
                }
                if (w <= 0) return;
                const e = out[ex.id] || (out[ex.id] = { overall: { weight: 0, machine: m }, byMachine: {} });
                if (w > (e.byMachine[m] || 0)) e.byMachine[m] = w;
                if (w > e.overall.weight) e.overall = { weight: w, machine: m };
            });
        }));
        return out;
    }, [data.logs]);

    const getExerciseStats = (exerciseId) => {
        const pr = data.prs[exerciseId] || 0;
        const lastSession = getLastLoggedSession(exerciseId);
        return { pr, lastSession };
    };

    const getPlan = () => {
        const all = getAllPlans();
        if (!all || all.length === 0) return null;
        return all.find(p => p.id === data.currentPlanId) || all[0];
    };

    // Calendar-based scheduling for consistency
    const getCurrentDay = () => {
        return getWorkoutForDate(new Date());
    }

    const getWorkoutForDate = (date) => {
        const plan = getPlan();
        if (!plan || !plan.days || plan.days.length === 0) return null;

        const d = date instanceof Date ? date : new Date(date);
        const ov = (data.scheduleOverrides || {})[dateKey(d)];
        if (ov && ov.planId === plan.id) {
            const forced = plan.days.find(x => x.id === ov.dayId) || (data.adhocDays || {})[ov.dayId];
            if (forced) return forced;
        }
        if (plan.id === 'ppl_ul_hybrid' || plan.days.length === 7) {
            const dayIndex = d.getDay(); // 0=Sun
            // Convert to 0=Mon, 6=Sun to match array
            const index = (dayIndex + 6) % 7;
            return plan.days[index];
        }

        // Fallback for non-calendar plans (just return first day as projection is hard without history)
        return plan.days[0];
    }

    // 4-Wochen-Zyklus: 3 Aufbauwochen, Woche 4 = Deload (Start = cycleStart bzw. startDate)
    const getCycleInfo = (date = new Date()) => cycleInfo(date, data.cycleStart || data.startDate);
    const getWeekNumber = (date = new Date()) => getCycleInfo(date).week;
    const isDeloadWeek = (date = new Date()) => getCycleInfo(date).isDeload;

    // Was wurde an diesem Datum tatsaechlich trainiert (Log) bzw. ist geplant (Override > Plan)?
    const getActualWorkoutForDate = (date) => {
        const d = date instanceof Date ? date : new Date(date);
        const dayLogs = (data.logs || []).filter(l => { try { return isSameDay(parseISO(l.date), d); } catch { return false; } });
        const log = dayLogs.find(l => l.kind !== 'cardio');
        if (!log && dayLogs.length > 0) {
            // Nur Cardio an diesem Tag (z. B. Laufen am Ruhetag)
            return { id: dayLogs[0].dayId, name: activityLabel(dayLogs[0].activity) };
        }
        if (log) {
            const p = getAllPlans().find(x => x.id === log.planId) || getPlan();
            const day = p?.days?.find(x => x.id === log.dayId) || (data.adhocDays || {})[log.dayId] || ADHOC_TYPES.find(t => t.id === log.dayId);
            return day || { id: log.dayId, name: String(log.dayId || '').replace(/_/g, ' ') };
        }
        return getWorkoutForDate(d);
    };

    // Anderes Training fuer ein bestimmtes Datum festlegen (dayId = null setzt auf den Plan zurueck)
    const setDayForDate = (date, dayId) => {
        const key = dateKey(date instanceof Date ? date : new Date(date));
        const plan = getPlan();
        setData(prev => {
            const next = { ...(prev.scheduleOverrides || {}) };
            if (dayId && plan) next[key] = { planId: plan.id, dayId };
            else delete next[key];
            return { ...prev, scheduleOverrides: next };
        });
    };

    // Spontan ein Training waehlen, das nicht im Plan steht (z. B. Oberkörper statt Brust & Rücken)
    const setAdhocDayForDate = (date, typeId) => {
        const type = ADHOC_TYPES.find(t => t.id === typeId);
        const plan = getPlan();
        if (!type || !plan) return;
        const key = dateKey(date instanceof Date ? date : new Date(date));
        setData(prev => ({
            ...prev,
            adhocDays: { ...(prev.adhocDays || {}), [type.id]: (prev.adhocDays || {})[type.id] || { id: type.id, name: type.name, exercises: type.exercises } },
            scheduleOverrides: { ...(prev.scheduleOverrides || {}), [key]: { planId: plan.id, dayId: type.id } }
        }));
    };

    const saveWellness = (entry, date = new Date()) => {
        setData(prev => ({ ...prev, wellness: { ...(prev.wellness || {}), [dateKey(date)]: entry } }));
    };

    const updateSettings = (patch) => {
        setData(prev => ({ ...prev, settings: { ...(prev.settings || {}), ...patch } }));
    };

    const getSupersetLinks = (planId, dayId) => (data.supersets || {})[`${planId}|${dayId}`] || [];
    const setSupersetLinks = (planId, dayId, ids) => {
        setData(prev => ({ ...prev, supersets: { ...(prev.supersets || {}), [`${planId}|${dayId}`]: ids } }));
    };

    const restartCycle = () => {
        setData(prev => ({ ...prev, cycleStart: new Date().toISOString() }));
    };

    // Skip day just moves the pointer for sequential, or does nothing for calendar
    const skipDay = () => {
        const plan = getPlan();
        if (!plan) return;

        // For calendar plans, skipping isn't really a thing, but we could perhaps rely on data.currentDayIndex if we wanted overrides,
        // but for now let's keep it simple: Calendar determines the day.
        if (plan.id === 'ppl_ul_hybrid' || plan.days.length === 7) {
            // Calendar plans don't really support "skipping" in the traditional sense
            // as the day is fixed by the date.
            return;
        }

        setData(prev => ({
            ...prev,
            currentDayIndex: (prev.currentDayIndex + 1) % plan.days.length
        }));
    }

    const updatePR = (exerciseId, weight) => {
        setData(prev => {
            const current = prev.prs[exerciseId] || 0;
            if (weight > current) {
                return { ...prev, prs: { ...prev.prs, [exerciseId]: weight } };
            }
            return prev;
        });
    };

    // Rekorde je Uebung. Normal: schwerstes Gewicht. Gegengewicht (Assisted): WENIGSTE Hilfe.
    const recalculatePRs = (logs) => {
        const prs = {};
        (logs || []).forEach(log => {
            (log.exercises || []).forEach(ex => {
                const assisted = isAssisted(ex);
                (ex.sets || []).forEach(s => {
                    const w = parseFloat(s.weight);
                    if (isNaN(w) || s.type === 'warmup') return;
                    if (assisted) {
                        if (w >= 0 && (prs[ex.id] === undefined || w < prs[ex.id])) prs[ex.id] = w;
                    } else if (w > (prs[ex.id] || 0)) {
                        prs[ex.id] = w;
                    }
                });
            });
        });
        return prs;
    };

    const saveWorkout = (workoutLog) => {
        const plan = getPlan();
        setData(prev => {
            const nextLogs = [workoutLog, ...(prev.logs || [])];
            const newPrs = recalculatePRs(nextLogs);

            return {
                ...prev,
                logs: nextLogs,
                prs: newPrs,
                currentDayIndex: (prev.currentDayIndex + 1) % (plan?.days.length || 1)
            };
        });
    };

    // Cardio-Einheit (Laufen, Radfahren ...) speichern, ohne den Trainingsplan weiterzuschalten
    const saveCardio = (cardioLog) => {
        setData(prev => ({ ...prev, logs: [cardioLog, ...(prev.logs || [])] }));
    };

    // ----- Essen -----
    const addFoodEntry = (day, entry) => setData(prev => ({ ...prev, food: { ...(prev.food || {}), [day]: [...((prev.food || {})[day] || []), entry] } }));
    const updateFoodEntry = (day, id, patch) => setData(prev => ({ ...prev, food: { ...(prev.food || {}), [day]: ((prev.food || {})[day] || []).map(e => e.id === id ? { ...e, ...patch } : e) } }));
    const deleteFoodEntry = (day, id) => setData(prev => ({ ...prev, food: { ...(prev.food || {}), [day]: ((prev.food || {})[day] || []).filter(e => e.id !== id) } }));
    const addCustomFood = (food) => setData(prev => ({ ...prev, customFoods: [food, ...(prev.customFoods || []).filter(f => f.id !== food.id)] }));
    const cacheFood = (food) => { if (food && food.barcode) setData(prev => ({ ...prev, foodCache: { ...(prev.foodCache || {}), [food.barcode]: food } })); };

    const updateLog = (originalDate, updatedLog) => {
        setData(prev => {
            const logsCpy = [...(prev.logs || [])];
            const idx = logsCpy.findIndex(l => l.date === originalDate);
            if (idx !== -1) {
                logsCpy[idx] = updatedLog;
            }
            const newPrs = recalculatePRs(logsCpy);

            return {
                ...prev,
                logs: logsCpy,
                prs: newPrs
            };
        });
    };

    const deleteLog = (originalDate) => {
        setData(prev => {
            const nextLogs = (prev.logs || []).filter(l => l.date !== originalDate);
            const newPrs = recalculatePRs(nextLogs);
            return {
                ...prev,
                logs: nextLogs,
                prs: newPrs
            };
        });
    };

    const customizeDay = (planId, dayId, newExerciseList) => {
        setData(prev => ({
            ...prev,
            customOverrides: {
                ...prev.customOverrides,
                [planId]: {
                    ...(prev.customOverrides[planId] || {}),
                    [dayId]: newExerciseList
                }
            }
        }));
    };

    const getExercisesForDay = (planId, dayId) => {
        const allExercises = getAllExercises();
        const allPlans = getAllPlans();
        const plan = allPlans.find(p => p.id === planId) || getPlan();
        if (!plan || !plan.days || plan.days.length === 0) return [];

        if (data.customOverrides && data.customOverrides[plan.id] && data.customOverrides[plan.id][dayId]) {
            return data.customOverrides[plan.id][dayId].map(id => {
                const found = allExercises.find(e => e.id === id);
                return found || { id, name: id.replace(/_/g, ' '), muscle: 'Other', type: 'Custom' };
            }).filter(Boolean);
        }

        if (String(dayId).startsWith('adhoc_')) {
            const ad = (data.adhocDays || {})[dayId];
            return ((ad && ad.exercises) || []).map(id => allExercises.find(e => e.id === id) || { id, name: id.replace(/_/g, ' '), muscle: 'Other', type: 'Custom' });
        }

        const day = plan.days.find(d => d.id === dayId) || plan.days[0];
        if (!day || !day.exercises) return [];

        return day.exercises.map(id => {
            const found = allExercises.find(e => e.id === id);
            return found || { id, name: id.replace(/_/g, ' '), muscle: 'Other', type: 'Custom' };
        }).filter(Boolean);
    };

    const addExerciseToDay = () => {
        // Placeholder if we implemented strictly inside hook, but logic is in component for now.
    }

    const addCustomExercise = (name, muscle, assisted = false) => {
        const newId = name.toLowerCase().replace(/\s+/g, '_') + '_' + Date.now();
        const newEx = {
            id: newId,
            name,
            muscle,
            type: 'Custom',
            substitutes: [],
            assisted: Boolean(assisted)
        };

        setData(prev => ({
            ...prev,
            customExercises: [...(prev.customExercises || []), newEx]
        }));
        return newEx;
    }

    const setMachineSelection = (exerciseId, manufacturer) => {
        setData(prev => ({
            ...prev,
            machineSelections: {
                ...prev.machineSelections,
                [exerciseId]: manufacturer
            }
        }));
    };

    const getMachineSelection = (exerciseId) => {
        return data.machineSelections?.[exerciseId] || 'Free Weights';
    };

    const setGoal = (key, value) => {
        setData(prev => ({
            ...prev,
            goals: {
                ...prev.goals,
                [key]: value
            }
        }));
    }

    const getTodayLog = () => {
        const now = new Date();
        return (data.logs || []).find(log => {
            try {
                if (log.kind === 'cardio') return false; // Cardio zaehlt nicht als erledigtes Krafttraining
                return isSameDay(parseISO(log.date), now);
            } catch {
                return false;
            }
        });
    };

    const hasCompletedWorkoutToday = () => {
        return Boolean(getTodayLog());
    };

    const getNextTrainingDay = (fromDate = new Date()) => {
        const plan = getPlan();
        if (!plan || !plan.days || plan.days.length === 0) return null;

        if (plan.days.length === 7) {
            const currDate = fromDate instanceof Date ? fromDate : new Date(fromDate);
            for (let offset = 1; offset <= 7; offset++) {
                const checkDate = new Date(currDate);
                checkDate.setDate(currDate.getDate() + offset);
                const dayIndex = checkDate.getDay(); // 0=Sun
                const index = (dayIndex + 6) % 7;
                const candidate = plan.days[index];
                if (candidate && !candidate.name.toLowerCase().includes('rest') && !candidate.name.toLowerCase().includes('pause') && !candidate.name.toLowerCase().includes('ruhetag')) {
                    return {
                        ...candidate,
                        targetDate: checkDate,
                        daysAway: offset
                    };
                }
            }
            const tomorrow = new Date(currDate);
            tomorrow.setDate(currDate.getDate() + 1);
            const idx = (tomorrow.getDay() + 6) % 7;
            return { ...plan.days[idx], targetDate: tomorrow, daysAway: 1 };
        }

        let nextIndex = ((data.currentDayIndex || 0) + 1) % plan.days.length;
        for (let i = 0; i < plan.days.length; i++) {
            const day = plan.days[nextIndex];
            if (!day.name.toLowerCase().includes('rest') && !day.name.toLowerCase().includes('pause') && !day.name.toLowerCase().includes('ruhetag')) {
                return day;
            }
            nextIndex = (nextIndex + 1) % plan.days.length;
        }
        return plan.days[nextIndex];
    };

    const exportUserData = () => {
        // Passwort nie mit exportieren
        const { user, ...rest } = data;
        const safeUser = user ? { name: user.name } : null;
        return JSON.stringify({ schemaVersion: 1, ...rest, user: safeUser }, null, 2);
    };

    const importUserData = (jsonString) => {
        try {
            const parsed = JSON.parse(jsonString);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: 'Ungültiges Datenformat' };
            if (!Array.isArray(parsed.logs)) return { ok: false, error: 'Keine Trainingsdaten (logs) gefunden' };
            const validLogs = parsed.logs.filter(l => l && typeof l.date === 'string' && typeof l.dayId === 'string' && Array.isArray(l.exercises));
            const { schemaVersion: _v, ...rest } = parsed;
            setData(prev => ({
                ...INITIAL_DATA,
                ...rest,
                logs: validLogs,
                prs: recalculatePRs(validLogs),
                user: prev.user // eingeloggtes Profil bleibt erhalten
            }));
            return { ok: true, imported: validLogs.length, skipped: parsed.logs.length - validLogs.length };
        } catch (err) {
            return { ok: false, error: err.message };
        }
    };

    const saveWorkoutDraft = (dayId, draftData) => {
        setData(prev => ({
            ...prev,
            workoutDrafts: {
                ...(prev.workoutDrafts || {}),
                [dayId]: draftData
            }
        }));
    };

    const clearWorkoutDraft = (dayId) => {
        setData(prev => {
            const newDrafts = { ...(prev.workoutDrafts || {}) };
            delete newDrafts[dayId];
            return { ...prev, workoutDrafts: newDrafts };
        });
    };

    return {
        data,
        selectPlan,
        resetPlan,
        getPlan,
        getCurrentDay,
        skipDay,
        updatePR,
        saveWorkout,
        customizeDay,
        getExercisesForDay,
        setGoal,
        addExerciseToDay,
        addCustomExercise, // Exported
        getAllExercises, // Exported
        getAllPlans,
        addCustomPlan,
        registerUser,
        loginUser,
        logoutUser,
        getWorkoutForDate,
        getWeekNumber,
        isDeloadWeek,
        getCycleInfo,
        getActualWorkoutForDate,
        setDayForDate,
        saveCardio,
        addFoodEntry,
        updateFoodEntry,
        deleteFoodEntry,
        addCustomFood,
        cacheFood,
        setAdhocDayForDate,
        saveWellness,
        updateSettings,
        restartCycle,
        getSupersetLinks,
        setSupersetLinks,
        getTodayLog,
        hasCompletedWorkoutToday,
        getNextTrainingDay,
        saveWorkoutDraft,
        clearWorkoutDraft,
        updateLog,
        deleteLog,
        exportUserData,
        importUserData,
        setMachineSelection,
        getMachineSelection,
        bestsByExercise,
        updateCustomPlan,
        duplicatePlan,
        deleteCustomPlan,
        getLastLoggedSession,
        getExerciseStats
    };
}

export function DataProvider({ children }) {
    const value = useDataProvider();
    return createElement(DataContext.Provider, { value }, children);
}

export function useData() {
    const context = useContext(DataContext);
    if (!context) {
        throw new Error('useData must be used within a DataProvider');
    }
    return context;
}

// Seeding Logic
function seedData(initialData) {
    const newData = { ...initialData };
    newData.currentPlanId = 'ppl_ul_hybrid'; // Default plan
    newData.logs = [];

    // Seed Range: Dec 1, 2025 to Jan 29, 2026
    const startDate = new Date('2025-12-01T12:00:00');
    const endDate = new Date('2026-02-05T12:00:00');
    const plan = PLANS.find(p => p.id === 'ppl_ul_hybrid');

    if (!plan) {
        // Fallback log to indicate error
        newData.logs.push({
            date: new Date().toISOString(),
            planId: 'ERROR',
            dayId: 'PLAN_NOT_FOUND_IN_SEED',
            exercises: []
        });
        return newData;
    }

    let currentDate = new Date(startDate);

    while (currentDate <= endDate) {
        // Simple pattern: 3 days on, 1 off, or just follow the week pattern
        const dayOfWeek = currentDate.getDay(); // 0=Sun, 6=Sat

        let planDay = null; // RESTORED VARIABLE

        // Skip Sundays and maybe Thursdays (rest)
        if (dayOfWeek !== 0 && dayOfWeek !== 4) { // Training days
            // Map roughly to plan days
            if (dayOfWeek === 1) planDay = plan.days[0]; // Mon
            if (dayOfWeek === 2) planDay = plan.days[1]; // Tue
            if (dayOfWeek === 3) planDay = plan.days[2]; // Wed
            if (dayOfWeek === 5) planDay = plan.days[4]; // Fri (Upper Power - Index 4)
            if (dayOfWeek === 6) planDay = plan.days[5]; // Sat (Lower Power - Index 5)

            if (planDay) {
                const log = {
                    date: currentDate.toISOString(),
                    planId: plan.id,
                    dayId: planDay.id,
                    exercises: planDay.exercises.map(exId => ({
                        id: exId,
                        sets: [
                            { weight: '50', reps: '10', done: true },
                            { weight: '50', reps: '10', done: true }
                        ],
                        note: 'Seeded data'
                    }))
                };
                newData.logs.push(log);
            }
        }

        // Next day
        currentDate.setDate(currentDate.getDate() + 1);
    }

    // Reverse logs so newest is first (standard convention usually)
    newData.logs.reverse();

    // ERROR CHECK: If no logs generated, add a placeholder
    if (newData.logs.length === 0) {
        newData.logs.push({
            date: new Date().toISOString(),
            planId: 'ERROR',
            dayId: 'NO_LOGS_GENERATED',
            exercises: []
        });
    }

    // Also set start date to Dec 1 for stats
    newData.startDate = startDate.toISOString();

    return newData;
}
