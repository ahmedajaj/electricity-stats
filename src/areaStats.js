// Live on/off counts for our housing complex, the Osokorky area and whole Kyiv from SvitloBot's
// aggregated zones API (a key they issued for this site: https://svitlobot.in.ua/api).
// Allowed at most once a minute; responses are cached for 2 minutes, failures for 1.

const ZONES_URL = 'https://api.svitlobot.in.ua/v1/zones';
const CACHE_MS = 2 * 60 * 1000;
const RETRY_MS = 60 * 1000;

// Our ids and names, in display order; `zone` is SvitloBot's id
const AREAS = [
    { id: 'patriotyka', zone: 'patriotika', name: 'Патріотика' },
    { id: 'osokorky', zone: 'osokorky', name: 'Осокорки' },
    { id: 'kyiv', zone: 'kyiv', name: 'Київ' },
];

function toArea(area, zones) {
    const z = zones.find(x => x.id === area.zone);
    // Too few points in the zone (or zone missing): SvitloBot gives no numbers
    if (!z || z.too_few || typeof z.on !== 'number' || typeof z.off !== 'number') {
        return { id: area.id, name: area.name, on: 0, off: 0, noData: 0, onShare: null, tooFew: true };
    }
    const known = z.on + z.off;
    return {
        id: area.id,
        name: area.name,
        on: z.on,
        off: z.off,
        noData: z.no_data ?? 0,
        onShare: known ? z.on / known : null,
    };
}

let cache = null;
let cacheTime = 0;
let failure = null;
let failureTime = 0;

/**
 * { updatedAt, held, areas }. When `held` is true SvitloBot is hiding statuses (e.g. during an attack):
 * areas carry no numbers and nothing should be recorded or shown.
 */
async function getAreaStats() {
    if (cache && Date.now() - cacheTime < CACHE_MS) return cache;
    if (failure && Date.now() - failureTime < RETRY_MS) throw failure;

    const key = process.env.SVITLOBOT_API_KEY;
    if (!key) throw new Error('SVITLOBOT_API_KEY is not set in data/.env');

    try {
        const res = await fetch(ZONES_URL, {
            headers: { 'X-Api-Key': key, 'User-Agent': 'electricity-stats (rusovoi 7a)' },
            signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) throw new Error(`svitlobot HTTP ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data.zones)) throw new Error('svitlobot response has no zones');

        const updatedAt = Date.parse(data.updated_at) || Date.now();
        cache = data.held
            ? { updatedAt, held: true, areas: AREAS.map(a => ({ id: a.id, name: a.name, on: 0, off: 0, noData: 0, onShare: null })) }
            : { updatedAt, held: false, areas: AREAS.map(a => toArea(a, data.zones)) };
        cacheTime = Date.now();
        failure = null;
        return cache;
    } catch (error) {
        failure = error;
        failureTime = Date.now();
        throw error;
    }
}

module.exports = { getAreaStats };
