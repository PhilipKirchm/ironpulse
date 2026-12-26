// Essen tracken: Lebensmittel, Naehrwerte und Online-Suche ueber Open Food Facts (offene Datenbank).
// Die Daten dort stammen von Nutzern und koennen Fehler enthalten: Naehrwerte lieber kurz gegenpruefen.
import { CapacitorHttp } from '@capacitor/core';

export const MEALS = [
    { id: 'breakfast', label: 'Frühstück' },
    { id: 'lunch', label: 'Mittagessen' },
    { id: 'dinner', label: 'Abendessen' },
    { id: 'snack', label: 'Snacks' }
];

export const guessMeal = (d = new Date()) => {
    const h = new Date(d).getHours();
    if (h < 10) return 'breakfast';
    if (h < 15) return 'lunch';
    if (h < 18) return 'snack';
    return 'dinner';
};

const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
};
const r1 = (v) => Math.round(v * 10) / 10;

// Naehrwerte pro 100 g -> Naehrwerte fuer eine Menge in Gramm
export const scaleNutrition = (per100, grams) => {
    const f = (num(grams) || 0) / 100;
    return {
        kcal: Math.round((per100.kcal || 0) * f),
        protein: r1((per100.protein || 0) * f),
        carbs: r1((per100.carbs || 0) * f),
        fat: r1((per100.fat || 0) * f)
    };
};

export const sumEntries = (entries) =>
    (entries || []).reduce((t, e) => ({
        kcal: t.kcal + (e.kcal || 0),
        protein: r1(t.protein + (e.protein || 0)),
        carbs: r1(t.carbs + (e.carbs || 0)),
        fat: r1(t.fat + (e.fat || 0))
    }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });

// Zuletzt gegessene, verschiedene Lebensmittel (neueste zuerst)
export function recentFoods(food, limit = 12) {
    const seen = new Set();
    const out = [];
    Object.keys(food || {}).sort().reverse().forEach((day) => {
        [...food[day]].sort((a, b) => (b.ts || 0) - (a.ts || 0)).forEach((e) => {
            if (out.length >= limit || seen.has(e.foodId) || !e.per100) return;
            seen.add(e.foodId);
            out.push({ id: e.foodId, name: e.name, brand: e.brand || '', per100: e.per100, servingG: e.servingG || null, lastGrams: e.grams });
        });
    });
    return out;
}

// Open-Food-Facts-Produkt -> unser Format (oder null, wenn keine Kalorien vorhanden sind)
export function parseOffProduct(p, code) {
    if (!p || !p.nutriments) return null;
    const n = p.nutriments;
    let kcal = num(n['energy-kcal_100g']);
    if (kcal == null && num(n['energy_100g']) != null) kcal = num(n['energy_100g']) / 4.184; // kJ -> kcal
    if (kcal == null) return null;
    const barcode = p.code || code || null;
    const serving = num(p.serving_quantity);
    return {
        id: `off_${barcode || (p.product_name || 'x')}`,
        source: 'off',
        barcode,
        name: p.product_name_de || p.product_name || 'Unbenanntes Produkt',
        brand: (p.brands || '').split(',')[0].trim(),
        per100: {
            kcal: Math.round(kcal),
            protein: r1(num(n.proteins_100g) || 0),
            carbs: r1(num(n.carbohydrates_100g) || 0),
            fat: r1(num(n.fat_100g) || 0)
        },
        servingG: serving && serving > 0 && serving < 2000 ? serving : null
    };
}

const BASE = 'https://world.openfoodfacts.org';
const APP = 'app_name=IronPulse&app_version=1.0';
const HEADERS = { 'User-Agent': 'IronPulse/1.0 (persoenliche Fitness-App)' };

const getJson = async (url) => {
    const res = await CapacitorHttp.get({ url, headers: HEADERS, readTimeout: 15000, connectTimeout: 15000 });
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
};

export async function lookupBarcode(code) {
    const clean = String(code).trim();
    const fields = 'code,product_name,product_name_de,brands,nutriments,serving_quantity';
    const json = await getJson(`${BASE}/api/v2/product/${encodeURIComponent(clean)}.json?fields=${fields}&${APP}`);
    if (!json || json.status !== 1 || !json.product) return null;
    return parseOffProduct(json.product, clean);
}

export async function searchFoods(query) {
    const q = String(query).trim();
    if (q.length < 2) return [];
    const fields = 'code,product_name,product_name_de,brands,nutriments,serving_quantity';
    const url = `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&lc=de&fields=${fields}&${APP}`;
    const json = await getJson(url);
    return ((json && json.products) || []).map((p) => parseOffProduct(p)).filter(Boolean);
}
