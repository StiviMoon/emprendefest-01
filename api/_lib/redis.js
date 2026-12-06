// Acceso a Redis para contadores de visitas (las estrellas van al Google Sheets: api/calificaciones.js).
// En Vercel: Upstash for Redis (Marketplace) crea las variables KV_REST_API_URL y KV_REST_API_TOKEN
// (o UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN). Se habla con su API REST con fetch:
// no hace falta ninguna librería.
// En el computador (npm run dev) sin esas variables se usa una copia en memoria que se borra al
// reiniciar. En producción sin variables la API responde 503 y la app sigue con los votos locales.

const URL_REST = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const MEMORIA = !URL_REST && process.env.FERIA_MEMORIA === '1';

export const disponible = () => Boolean((URL_REST && TOKEN) || MEMORIA);

/** Ejecuta varios comandos en un solo viaje. Devuelve el resultado de cada uno, en orden. */
export async function pipeline(cmds) {
  if (MEMORIA) return cmds.map(c => memoria(c));
  if (!URL_REST || !TOKEN) throw new Error('Redis no está configurado');
  const r = await fetch(`${URL_REST.replace(/\/$/, '')}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds.map(c => c.map(String))),
  });
  if (!r.ok) throw new Error(`Redis respondió ${r.status}`);
  const out = await r.json();
  return out.map(x => { if (x.error) throw new Error(x.error); return x.result; });
}

/* ---- Copia en memoria (solo desarrollo) ----
   Cubre únicamente los comandos que usa esta API. */
const mem = new Map();
const hash = (k) => { if (!mem.has(k)) mem.set(k, new Map()); return mem.get(k); };
const set = (k) => { if (!mem.has(k)) mem.set(k, new Set()); return mem.get(k); };
function memoria([cmd, ...a]) {
  switch (cmd.toUpperCase()) {
    case 'HGET': return hash(a[0]).get(String(a[1])) ?? null;
    case 'HSET': hash(a[0]).set(String(a[1]), String(a[2])); return 1;
    case 'HINCRBY': { const h = hash(a[0]); const v = Number(h.get(String(a[1])) || 0) + Number(a[2]); h.set(String(a[1]), String(v)); return v; }
    case 'HGETALL': return [...hash(a[0])].flat();
    case 'SADD': case 'PFADD': { const s = set(a[0]); const antes = s.size; a.slice(1).forEach(x => s.add(String(x))); return s.size > antes ? 1 : 0; }
    case 'SMEMBERS': return [...set(a[0])];
    case 'PFCOUNT': return set(a[0]).size;
    case 'INCR': { const v = Number(mem.get(a[0]) || 0) + 1; mem.set(a[0], v); return v; }
    case 'EXPIRE': return 1;
    default: throw new Error(`Comando no soportado en memoria: ${cmd}`);
  }
}

/** HGETALL de Upstash llega como [campo, valor, campo, valor…]. */
export const comoObjeto = (arr) => {
  const o = {};
  for (let i = 0; i < (arr || []).length; i += 2) o[arr[i]] = arr[i + 1];
  return o;
};
