// Pasarela local para probar Relevo sin llegar a Supabase. Imita lo justo de PostgREST (leer con
// filtros, llamar funciones, insertar, actualizar y borrar, siempre con el rol y el token de quien
// pide, para que valgan las reglas por fila) y del acceso por correo de Supabase Auth (código de un
// solo uso). Los códigos no se mandan: se escriben en una carpeta para que la prueba los lea.
// Solo para este entorno de pruebas; no se publica ni se usa con datos reales.
//
// Uso: node pruebas/pasarela/pasarela.mjs   (variables: PUERTO, BASE, JWT_SECRETO, CODIGOS)

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const PUERTO = Number(process.env.PUERTO ?? 54321);
const SECRETO = process.env.JWT_SECRETO ?? 'secreto-local-de-pruebas-de-relevo-0123456789';
const BASE = process.env.BASE ?? 'demo';
const CODIGOS = process.env.CODIGOS ?? '/tmp/relevo-codigos';
fs.mkdirSync(CODIGOS, { recursive: true });

const pool = new pg.Pool({ host: '/tmp', user: 'postgres', database: BASE, max: 10 });
// Las fechas y las horas salen como las da Postgres en JSON, igual que PostgREST.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1114, (v) => v);
pg.types.setTypeParser(1184, (v) => v);

// ---------- tokens ----------

const b64u = (x) => Buffer.from(x).toString('base64url');
function firmar(claims) {
  const cab = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const cuerpo = b64u(JSON.stringify(claims));
  const firma = crypto.createHmac('sha256', SECRETO).update(`${cab}.${cuerpo}`).digest('base64url');
  return `${cab}.${cuerpo}.${firma}`;
}
function verificar(token) {
  const [cab, cuerpo, firma] = String(token ?? '').split('.');
  if (!firma) return null;
  const esperada = crypto.createHmac('sha256', SECRETO).update(`${cab}.${cuerpo}`).digest('base64url');
  if (esperada !== firma) return null;
  const claims = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
  if (claims.exp && claims.exp < Date.now() / 1000) return null;
  return claims;
}
/** La clave pública de la app en local: un token de anon firmado con el mismo secreto. */
export const CLAVE_ANON = firmar({ iss: 'supabase', role: 'anon', iat: 1796000000, exp: 2112000000 });

// ---------- respuestas ----------

function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS, HEAD');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'authorization, apikey, content-type, prefer, accept, accept-profile, content-profile, x-client-info, x-supabase-api-version, range, x-relevo-perfil',
  );
  res.setHeader('Access-Control-Expose-Headers', 'content-range, x-total-count');
}
function enviar(res, estado, cuerpo, cabeceras = {}) {
  for (const [k, v] of Object.entries(cabeceras)) res.setHeader(k, v);
  if (cuerpo === undefined) {
    res.statusCode = estado;
    res.end();
    return;
  }
  res.statusCode = estado;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(cuerpo));
}
class ErrorHttp extends Error {
  constructor(estado, cuerpo) {
    super(cuerpo.message);
    this.estado = estado;
    this.cuerpo = cuerpo;
  }
}
function errorDePostgres(e, rol) {
  const code = e.code ?? 'XX000';
  let estado = 400;
  if (code === '42501') estado = rol === 'anon' ? 401 : 403;
  else if (code === '23505' || code === '23503' || code === '23P01') estado = 409;
  else if (code === '42883' || code === '42P01' || code === 'PGRST202') estado = 404;
  else if (code === '57014') estado = 504;
  return new ErrorHttp(estado, { code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null });
}
async function leerCuerpo(req) {
  const trozos = [];
  for await (const t of req) trozos.push(t);
  const texto = Buffer.concat(trozos).toString('utf8');
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErrorHttp(400, { code: 'PGRST102', message: 'El cuerpo no es JSON válido', details: null, hint: null });
  }
}

// ---------- acceso por correo ----------

const codigos = new Map(); // correo -> { codigo, caduca }
const refrescos = new Map(); // token de refresco -> id de usuario

function vistaUsuario(u) {
  const ahora = new Date().toISOString();
  return {
    id: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email,
    email_confirmed_at: u.email_confirmed_at,
    confirmed_at: u.email_confirmed_at,
    phone: '',
    last_sign_in_at: ahora,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    identities: [],
    created_at: u.email_confirmed_at ?? ahora,
    updated_at: ahora,
    is_anonymous: false,
  };
}
function sesionDe(u) {
  const ahora = Math.floor(Date.now() / 1000);
  const exp = ahora + 3600;
  const claims = {
    iss: `http://localhost:${PUERTO}/auth/v1`,
    sub: u.id,
    aud: 'authenticated',
    exp,
    iat: ahora,
    email: u.email,
    phone: '',
    role: 'authenticated',
    aal: 'aal1',
    amr: [{ method: 'otp', timestamp: ahora }],
    session_id: crypto.randomUUID(),
    is_anonymous: false,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
  };
  const refresco = crypto.randomBytes(16).toString('hex');
  refrescos.set(refresco, u.id);
  return { access_token: firmar(claims), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refresco, user: vistaUsuario(u) };
}
async function usuarioPorId(id) {
  const r = await pool.query('select id, email, email_confirmed_at from auth.users where id = $1', [id]);
  return r.rows[0] ?? null;
}

async function acceso(req, res, ruta, url) {
  if (req.method === 'POST' && ruta === '/otp') {
    const b = (await leerCuerpo(req)) ?? {};
    const correo = String(b.email ?? '').trim().toLowerCase();
    if (!correo.includes('@')) return enviar(res, 400, { code: 'validation_failed', msg: 'Falta el correo', error_code: 'validation_failed' });
    const existe = (await pool.query('select 1 from auth.users where lower(email) = $1', [correo])).rowCount > 0;
    if (b.create_user === false && !existe) {
      return enviar(res, 422, { code: 'otp_disabled', msg: 'Signups not allowed for otp', error_code: 'otp_disabled' });
    }
    if (!existe) {
      // Como Supabase con el hook «Before User Created» activado: antes de crear la cuenta pregunta a la base.
      const { rows } = await pool.query('select public.hook_antes_de_crear_usuario($1::jsonb) as r', [JSON.stringify({ user: { email: correo } })]);
      const error = rows[0].r?.error;
      if (error) return enviar(res, error.http_code ?? 403, { msg: error.message });
    }
    const codigo = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    codigos.set(correo, { codigo, caduca: Date.now() + 10 * 60_000 });
    fs.writeFileSync(path.join(CODIGOS, correo), codigo);
    return enviar(res, 200, {});
  }
  if (req.method === 'POST' && ruta === '/verify') {
    const b = (await leerCuerpo(req)) ?? {};
    const correo = String(b.email ?? '').trim().toLowerCase();
    const guardado = codigos.get(correo);
    if (!guardado || guardado.caduca < Date.now() || guardado.codigo !== String(b.token ?? '')) {
      return enviar(res, 403, { code: 'otp_expired', error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
    }
    codigos.delete(correo);
    let u = (await pool.query('select id, email, email_confirmed_at from auth.users where lower(email) = $1', [correo])).rows[0];
    if (!u) {
      u = (
        await pool.query('insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id, email, email_confirmed_at', [correo])
      ).rows[0];
    } else if (!u.email_confirmed_at) {
      u = (await pool.query('update auth.users set email_confirmed_at = now() where id = $1 returning id, email, email_confirmed_at', [u.id])).rows[0];
    }
    return enviar(res, 200, sesionDe(u));
  }
  if (req.method === 'POST' && ruta === '/token' && url.searchParams.get('grant_type') === 'refresh_token') {
    const b = (await leerCuerpo(req)) ?? {};
    const id = refrescos.get(b.refresh_token);
    if (!id) return enviar(res, 400, { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
    refrescos.delete(b.refresh_token);
    const u = await usuarioPorId(id);
    if (!u) return enviar(res, 400, { code: 'user_not_found', error_code: 'user_not_found', msg: 'User not found' });
    return enviar(res, 200, sesionDe(u));
  }
  if (req.method === 'GET' && ruta === '/user') {
    const claims = verificar(String(req.headers.authorization ?? '').replace(/^Bearer /i, ''));
    if (!claims?.sub) return enviar(res, 401, { code: 'bad_jwt', error_code: 'bad_jwt', msg: 'invalid JWT' });
    const u = await usuarioPorId(claims.sub);
    if (!u) return enviar(res, 403, { code: 'user_not_found', error_code: 'user_not_found', msg: 'User from sub claim in JWT does not exist' });
    return enviar(res, 200, vistaUsuario(u));
  }
  if (req.method === 'POST' && ruta === '/logout') return enviar(res, 204);
  if (req.method === 'GET' && ruta === '/.well-known/jwks.json') return enviar(res, 200, { keys: [] });
  return enviar(res, 404, { code: 'not_found', msg: `No existe ${req.method} /auth/v1${ruta}` });
}

// ---------- PostgREST, lo justo ----------

const NOMBRE = /^[a-z_][a-z0-9_]*$/;
function id(n) {
  if (!NOMBRE.test(n)) throw new ErrorHttp(400, { code: 'PGRST100', message: `Nombre no válido: ${n}`, details: null, hint: null });
  return `"${n}"`;
}
function quienPide(req) {
  const claims = verificar(String(req.headers.authorization ?? '').replace(/^Bearer /i, ''));
  // Como PostgREST, las cabeceras de la petición llegan a la base en request.headers (en minúsculas).
  const cabeceras = {};
  if (req.headers['x-relevo-perfil']) cabeceras['x-relevo-perfil'] = String(req.headers['x-relevo-perfil']);
  if (claims?.role === 'authenticated' && claims.sub) return { rol: 'authenticated', claims, cabeceras };
  return { rol: 'anon', claims: { role: 'anon' }, cabeceras };
}
async function enTransaccion(quien, fn) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('role', $1, true), set_config('request.jwt.claims', $2, true), set_config('request.headers', $3, true)", [
      quien.rol,
      JSON.stringify(quien.claims),
      JSON.stringify(quien.cabeceras ?? {}),
    ]);
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    if (e instanceof ErrorHttp) throw e;
    throw errorDePostgres(e, quien.rol);
  } finally {
    c.release();
  }
}

function listaIn(texto) {
  const dentro = texto.replace(/^\(/, '').replace(/\)$/, '');
  const salida = [];
  let actual = '';
  let comillas = false;
  for (const ch of dentro) {
    if (ch === '"') comillas = !comillas;
    else if (ch === ',' && !comillas) {
      salida.push(actual);
      actual = '';
    } else actual += ch;
  }
  if (actual !== '' || dentro.endsWith(',')) salida.push(actual);
  return salida;
}

const RESERVADOS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
const OPERADORES = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' };

function filtros(url, params) {
  const partes = [];
  for (const [clave, valor] of url.searchParams) {
    if (RESERVADOS.has(clave)) continue;
    let resto = valor;
    let niega = false;
    if (resto.startsWith('not.')) {
      niega = true;
      resto = resto.slice(4);
    }
    const punto = resto.indexOf('.');
    const op = resto.slice(0, punto);
    const v = resto.slice(punto + 1);
    let sql;
    if (op in OPERADORES) {
      params.push(op === 'like' || op === 'ilike' ? v.replaceAll('*', '%') : v);
      sql = `${id(clave)} ${OPERADORES[op]} $${params.length}`;
    } else if (op === 'in') {
      const lista = listaIn(v);
      if (!lista.length) sql = 'false';
      else
        sql = `${id(clave)} in (${lista
          .map((x) => {
            params.push(x);
            return `$${params.length}`;
          })
          .join(', ')})`;
    } else if (op === 'is') {
      if (!['null', 'true', 'false', 'unknown'].includes(v)) throw new ErrorHttp(400, { code: 'PGRST100', message: `is.${v} no vale`, details: null, hint: null });
      sql = `${id(clave)} is ${v}`;
    } else {
      throw new ErrorHttp(400, { code: 'PGRST100', message: `Operador no soportado en la pasarela: ${op}`, details: null, hint: null });
    }
    partes.push(niega ? `not (${sql})` : sql);
  }
  return partes.length ? ` where ${partes.join(' and ')}` : '';
}
function columnas(sel) {
  if (!sel || sel === '*') return '*';
  if (sel.includes('(')) throw new ErrorHttp(400, { code: 'PGRST100', message: 'La pasarela no hace recursos anidados', details: null, hint: null });
  return sel
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => {
      if (c === '*') return '*';
      const [alias, col] = c.includes(':') ? c.split(':') : [null, c];
      const [nombre, cast] = col.split('::');
      const expr = cast ? `${id(nombre)}::${id(cast)}` : id(nombre);
      return alias ? `${expr} as ${id(alias)}` : expr;
    })
    .join(', ');
}
function orden(url) {
  const o = url.searchParams.get('order');
  if (!o) return '';
  return (
    ' order by ' +
    o
      .split(',')
      .map((x) => {
        const [col, ...mods] = x.split('.');
        return [id(col), mods.includes('desc') ? 'desc' : 'asc', mods.includes('nullsfirst') ? 'nulls first' : mods.includes('nullslast') ? 'nulls last' : '']
          .join(' ')
          .trim();
      })
      .join(', ')
  );
}
function limite(url) {
  const l = url.searchParams.get('limit');
  const o = url.searchParams.get('offset');
  return `${l ? ` limit ${Number(l)}` : ''}${o ? ` offset ${Number(o)}` : ''}`;
}
function prefiere(req) {
  return String(req.headers.prefer ?? '')
    .split(',')
    .map((x) => x.trim());
}
function singular(req) {
  return String(req.headers.accept ?? '').includes('application/vnd.pgrst.object+json');
}
function responderFilas(req, res, filas, estado = 200, extra = {}) {
  if (singular(req)) {
    if (filas.length !== 1)
      return enviar(res, 406, {
        code: 'PGRST116',
        message: 'JSON object requested, multiple (or no) rows returned',
        details: `The result contains ${filas.length} rows`,
        hint: null,
      });
    return enviar(res, estado, filas[0], extra);
  }
  return enviar(res, estado, filas, extra);
}
function valorSql(v, esArreglo = false) {
  if (v === null || v === undefined) return null;
  // Como PostgREST: una lista JSON en una columna de tipo arreglo (smallint[], text[]) entra como arreglo.
  if (esArreglo && Array.isArray(v)) return v;
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

const arreglos = new Map();
/** Las columnas de una tabla que son arreglos de Postgres. */
async function columnasArreglo(rel) {
  if (!arreglos.has(rel)) {
    const r = await pool.query(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 and data_type = 'ARRAY'",
      [rel],
    );
    arreglos.set(rel, new Set(r.rows.map((x) => x.column_name)));
  }
  return arreglos.get(rel);
}

async function tabla(req, res, rel, url) {
  const quien = quienPide(req);
  const params = [];
  if (req.method === 'GET' || req.method === 'HEAD') {
    const donde = filtros(url, params);
    const conCuenta = prefiere(req).includes('count=exact');
    const r = await enTransaccion(quien, async (c) => {
      const q = await c.query(
        `select coalesce(json_agg(t), '[]'::json) as j from (select ${columnas(url.searchParams.get('select'))} from public.${id(rel)}${donde}${orden(url)}${limite(url)}) t`,
        params,
      );
      let total = null;
      if (conCuenta) total = Number((await c.query(`select count(*) as n from public.${id(rel)}${donde}`, params)).rows[0].n);
      return { filas: q.rows[0].j, total };
    });
    const cab = r.total !== null ? { 'Content-Range': `${r.filas.length ? `0-${r.filas.length - 1}` : '*'}/${r.total}` } : {};
    if (req.method === 'HEAD') return enviar(res, 200, undefined, cab);
    return responderFilas(req, res, r.filas, 200, cab);
  }
  const devolver = prefiere(req).includes('return=representation');
  if (req.method === 'POST') {
    const cuerpo = await leerCuerpo(req);
    const filas = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
    const enArreglo = await columnasArreglo(rel);
    const cols = [...new Set(filas.flatMap((f) => Object.keys(f)))];
    const valores = filas.map(
      (f) =>
        `(${cols
          .map((k) => {
            if (!(k in f)) return 'default';
            params.push(valorSql(f[k], enArreglo.has(k)));
            return `$${params.length}`;
          })
          .join(', ')})`,
    );
    let conflicto = '';
    const onConflict = url.searchParams.get('on_conflict');
    if (prefiere(req).includes('resolution=merge-duplicates') && onConflict) {
      const claves = onConflict.split(',').map(id);
      conflicto = ` on conflict (${claves.join(', ')}) do update set ${cols.map((k) => `${id(k)} = excluded.${id(k)}`).join(', ')}`;
    } else if (prefiere(req).includes('resolution=ignore-duplicates')) conflicto = ' on conflict do nothing';
    const r = await enTransaccion(quien, async (c) =>
      (
        await c.query(
          `with x as (insert into public.${id(rel)} (${cols.map(id).join(', ')}) values ${valores.join(', ')}${conflicto} returning *) select coalesce(json_agg(x), '[]'::json) as j from x`,
          params,
        )
      ).rows[0].j,
    );
    return devolver ? responderFilas(req, res, r, 201) : enviar(res, 201);
  }
  if (req.method === 'PATCH') {
    const cuerpo = (await leerCuerpo(req)) ?? {};
    const enArreglo = await columnasArreglo(rel);
    const sets = Object.entries(cuerpo).map(([k, v]) => {
      params.push(valorSql(v, enArreglo.has(k)));
      return `${id(k)} = $${params.length}`;
    });
    const donde = filtros(url, params);
    const r = await enTransaccion(quien, async (c) =>
      (await c.query(`with x as (update public.${id(rel)} set ${sets.join(', ')}${donde} returning *) select coalesce(json_agg(x), '[]'::json) as j from x`, params)).rows[0].j,
    );
    return devolver ? responderFilas(req, res, r) : enviar(res, 204);
  }
  if (req.method === 'DELETE') {
    const donde = filtros(url, params);
    const r = await enTransaccion(quien, async (c) =>
      (await c.query(`with x as (delete from public.${id(rel)}${donde} returning *) select coalesce(json_agg(x), '[]'::json) as j from x`, params)).rows[0].j,
    );
    return devolver ? responderFilas(req, res, r) : enviar(res, 204);
  }
  return enviar(res, 405, { code: 'PGRST117', message: `Método ${req.method} no soportado` });
}

const firmas = new Map(); // función -> sobrecargas
async function sobrecargas(fn) {
  if (firmas.has(fn)) return firmas.get(fn);
  const r = await pool.query(
    `select p.oid, p.proretset as conjunto, t.typtype as clase, p.prorettype::regtype::text as devuelve,
            coalesce(p.proargnames, '{}') as nombres, coalesce(p.proargmodes::text[], '{}') as modos,
            (select coalesce(array_agg(format_type(x, null) order by o), '{}') from unnest(p.proargtypes) with ordinality as a(x, o)) as tipos,
            p.pronargs as n, p.pronargdefaults as con_defecto
     from pg_proc p join pg_namespace s on s.oid = p.pronamespace join pg_type t on t.oid = p.prorettype
     where s.nspname = 'public' and p.proname = $1`,
    [fn],
  );
  firmas.set(fn, r.rows);
  return r.rows;
}
async function funcion(req, res, fn) {
  const quien = quienPide(req);
  const args = (await leerCuerpo(req)) ?? {};
  const claves = Object.keys(args);
  const candidatas = (await sobrecargas(fn)).filter((f) => {
    const entrada = f.nombres.filter((_, i) => !f.modos.length || ['i', 'b', 'v'].includes(f.modos[i])).slice(0, f.n);
    const obligatorias = entrada.slice(0, f.n - f.con_defecto);
    return claves.every((k) => entrada.includes(k)) && obligatorias.every((k) => claves.includes(k));
  });
  if (!candidatas.length)
    throw new ErrorHttp(404, {
      code: 'PGRST202',
      message: `Could not find the function public.${fn}(${claves.join(', ')}) in the schema cache`,
      details: null,
      hint: null,
    });
  const f = candidatas[0];
  const params = [];
  const lista = claves.map((k) => {
    const i = f.nombres.indexOf(k);
    params.push(valorSql(args[k]));
    return `${id(k)} => $${params.length}::${f.tipos[i]}`;
  });
  const llamada = `public.${id(fn)}(${lista.join(', ')})`;
  const tabular = f.conjunto || f.clase === 'c';
  const sql =
    f.devuelve === 'void'
      ? `select ${llamada}, null::json as j`
      : tabular
        ? `select coalesce(json_agg(r), '[]'::json) as j from ${llamada} r`
        : `select to_json(${llamada}) as j`;
  const r = await enTransaccion(quien, async (c) => (await c.query(sql, params)).rows[0].j);
  if (!f.conjunto && f.clase === 'c') return enviar(res, 200, r[0] ?? null);
  if (singular(req) && Array.isArray(r)) return responderFilas(req, res, r);
  return enviar(res, 200, r);
}

// ---------- servidor ----------

const servidor = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return enviar(res, 204);
  const url = new URL(req.url, `http://localhost:${PUERTO}`);
  try {
    if (url.pathname.startsWith('/auth/v1')) return await acceso(req, res, url.pathname.slice('/auth/v1'.length), url);
    if (url.pathname.startsWith('/rest/v1/rpc/')) return await funcion(req, res, decodeURIComponent(url.pathname.slice('/rest/v1/rpc/'.length)));
    if (url.pathname.startsWith('/rest/v1/')) return await tabla(req, res, decodeURIComponent(url.pathname.slice('/rest/v1/'.length)), url);
    if (url.pathname === '/salud') return enviar(res, 200, { ok: true, base: BASE });
    return enviar(res, 404, { message: 'No existe' });
  } catch (e) {
    if (e instanceof ErrorHttp) return enviar(res, e.estado, e.cuerpo);
    console.error(e);
    return enviar(res, 500, { code: 'XX000', message: String(e?.message ?? e), details: null, hint: null });
  }
});

if (process.argv[2] === 'clave') {
  console.log(CLAVE_ANON);
  process.exit(0);
}
servidor.listen(PUERTO, () => console.log(`Pasarela de pruebas en http://localhost:${PUERTO} sobre la base ${BASE}`));
