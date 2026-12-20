// Mantém o banco local (SQLite) igual ao do Supabase. Usado pelo PC e pela versão na Vercel.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { db, naUnidade, getSetting } from '../db.mjs';
import { ID_UNIDADE_PRINCIPAL } from '../rede.mjs';

export const PASTA = process.env.OFICINA_DATA || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');
const PASTAS_FOTO = ['os', 'vistorias', 'perfil'];
const hash = (v) => crypto.createHash('sha1').update(JSON.stringify(v)).digest('base64');
const ordenado = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

export function credenciais() {
  if (process.env.SUPABASE_URL) return { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_KEY };
  try { const c = JSON.parse(fs.readFileSync(path.join(PASTA, 'supabase.json'), 'utf8')); return c.key ? c : null; } catch { return null; }
}

export async function api(caminho, opcoes = {}) {
  const c = credenciais();
  const r = await fetch(`${c.url}/rest/v1/${caminho}`, {
    ...opcoes, signal: AbortSignal.timeout(20000),
    headers: { apikey: c.key, Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json', ...opcoes.headers },
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
export const gravarLinhas = (linhas) => api('linhas?on_conflict=tabela,chave', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(linhas) });

// ---- o que é sincronizado ----
const TABELAS = {
  contacts: { pk: 'id', sql: 'SELECT * FROM contacts' },
  sdr_leads: { pk: 'contact_id', sql: 'SELECT * FROM sdr_leads' },
  messages: { pk: 'id', sql: 'SELECT * FROM messages' },
  settings: { pk: 'key', sql: "SELECT * FROM settings WHERE key LIKE 'sdr!_%' ESCAPE '!'" },
};
const arqEstado = () => path.join(PASTA, 'sync.json');
let conhecido = new Map(); // "tabela|chave" -> hash do que os dois lados têm
let cursor = 0;
let cursorFotos = 0;
let guardar = false; // o PC guarda o estado em disco; a Vercel começa do zero a cada instância
export function guardarEstado() {
  guardar = true;
  try { const e = JSON.parse(fs.readFileSync(arqEstado(), 'utf8')); conhecido = new Map(e.conhecido); cursor = e.cursor; cursorFotos = e.cursorFotos || 0; } catch { /* primeira vez */ }
}
const salvarEstado = () => guardar && fs.writeFileSync(arqEstado(), JSON.stringify({ cursor, cursorFotos, conhecido: [...conhecido] }));

function lerLocal() {
  const m = new Map();
  for (const [tabela, t] of Object.entries(TABELAS)) for (const r of db.prepare(t.sql).all()) m.set(`${tabela}|${r[t.pk]}`, ordenado(r));
  return m;
}

function aplicar(tabela, chave, dados, apagado) {
  const t = TABELAS[tabela];
  if (apagado) { db.prepare(`DELETE FROM ${tabela} WHERE ${t.pk} = ?`).run(chave); return; }
  const colunas = db.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name).filter((c) => c in dados);
  const resto = colunas.filter((c) => c !== t.pk);
  db.prepare(`INSERT INTO ${tabela} (${colunas.join(',')}) VALUES (${colunas.map(() => '?').join(',')}) ON CONFLICT(${t.pk}) DO UPDATE SET ${resto.map((c) => `${c}=excluded.${c}`).join(',')}`)
    .run(...colunas.map((c) => dados[c]));
}

const arquivoSeguro = (rel) => (/^(os|vistorias|perfil)\/([\w-]+\/)?[\w-]+\.jpg$/.test(rel) ? path.join(PASTA, rel) : null);
function escreverArquivo(rel, dados, apagado) {
  const arq = arquivoSeguro(rel);
  if (!arq) return;
  if (apagado) return fs.rmSync(arq, { force: true });
  const buf = Buffer.from(dados.b64, 'base64');
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq, buf);
  conhecido.set(`arquivo|${rel}`, `${buf.length}`);
}

/** Traz o que mudou na nuvem. `comFotos`: o PC baixa tudo; a Vercel baixa só a foto pedida. */
async function puxar(comFotos, nuvemVence) {
  let desde = Math.max(0, cursor - 50);
  const linhas = [];
  for (;;) {
    const lote = await api(`linhas?select=tabela,chave,dados,apagado,versao&tabela=not.in.(envio,arquivo)&versao=gt.${desde}&order=versao&limit=200`);
    linhas.push(...lote);
    if (!lote.length) break;
    desde = lote.at(-1).versao;
  }
  // Fotos: só o que é novo, e o conteúdo só do que ainda não está aqui (a cota de tráfego é limitada).
  if (comFotos) {
    for (const f of await api(`linhas?select=chave,apagado,versao&tabela=eq.arquivo&versao=gt.${cursorFotos}&order=versao&limit=500`)) {
      if (f.apagado) escreverArquivo(f.chave, null, true);
      else if (!conhecido.has(`arquivo|${f.chave}`)) await baixarFoto(f.chave);
      cursorFotos = f.versao;
    }
  }
  if (!linhas.length) return;
  // Contatos antes das mensagens; apagados por último, mensagens primeiro.
  const ordem = ['contacts', 'sdr_leads', 'messages', 'settings', 'arquivo'];
  linhas.sort((a, b) => a.apagado - b.apagado || (a.apagado ? -1 : 1) * (ordem.indexOf(a.tabela) - ordem.indexOf(b.tabela)));
  naUnidade(ID_UNIDADE_PRINCIPAL, () => {
    const local = lerLocal();
    for (const l of linhas) {
      cursor = Math.max(cursor, l.versao);
      if (!TABELAS[l.tabela]) continue;
      const id = `${l.tabela}|${l.chave}`;
      const atual = local.get(id);
      // Mudança ou exclusão local ainda não enviada vence; vai subir logo em seguida.
      if (!nuvemVence && conhecido.has(id) && (!atual || hash(atual) !== conhecido.get(id))) continue;
      try { aplicar(l.tabela, l.chave, l.dados, l.apagado); } catch (e) { console.warn('[nuvem] linha ignorada', id, e.message); continue; }
      if (l.apagado) conhecido.delete(id);
      else { const t = TABELAS[l.tabela]; const r = db.prepare(`SELECT * FROM ${l.tabela} WHERE ${t.pk} = ?`).get(l.chave); if (r) conhecido.set(id, hash(ordenado(r))); }
    }
  });
}

function* fotosLocais() {
  for (const p of PASTAS_FOTO) {
    const base = path.join(PASTA, p);
    if (!fs.existsSync(base)) continue;
    for (const n of fs.readdirSync(base, { recursive: true })) {
      const rel = `${p}/${String(n).replaceAll('\\', '/')}`;
      const arq = arquivoSeguro(rel);
      if (arq) yield [rel, arq, fs.statSync(arq).size];
    }
  }
}

/** Manda para a nuvem o que mudou aqui. */
async function empurrar() {
  const subir = [], marcas = [];
  naUnidade(ID_UNIDADE_PRINCIPAL, () => {
    const local = lerLocal();
    for (const [id, r] of local) {
      const h = hash(r);
      if (conhecido.get(id) === h) continue;
      const [tabela, ...k] = id.split('|');
      subir.push({ tabela, chave: k.join('|'), dados: r, apagado: false });
      marcas.push([id, h]);
    }
    for (const id of conhecido.keys()) {
      if (id.startsWith('arquivo|') || local.has(id)) continue;
      const [tabela, ...k] = id.split('|');
      subir.push({ tabela, chave: k.join('|'), dados: null, apagado: true });
      marcas.push([id, null]);
    }
  });
  const confirmar = () => { for (const [id, h] of marcas.splice(0)) h === null ? conhecido.delete(id) : conhecido.set(id, h); };
  for (let i = 0; i < subir.length; i += 200) await gravarLinhas(subir.slice(i, i + 200));
  confirmar();
  for (const [rel, arq, tam] of fotosLocais()) {
    if (conhecido.get(`arquivo|${rel}`) === `${tam}`) continue;
    await gravarLinhas([{ tabela: 'arquivo', chave: rel, dados: { b64: fs.readFileSync(arq).toString('base64') }, apagado: false }]);
    conhecido.set(`arquivo|${rel}`, `${tam}`);
  }
}

export async function baixarFoto(rel) {
  if (!arquivoSeguro(rel)) return;
  const [l] = await api(`linhas?select=dados&tabela=eq.arquivo&apagado=is.false&chave=eq.${encodeURIComponent(rel)}`);
  if (l) escreverArquivo(rel, l.dados, false);
}

// Uma sincronização por vez.
let fila = Promise.resolve();
export function sincronizar({ comFotos = false, nuvemVence = false, gravar = true } = {}) {
  const vez = fila.then(async () => { await puxar(comFotos, nuvemVence); if (gravar) await empurrar(); salvarEstado(); });
  fila = vez.catch(() => {});
  return vez;
}

// ---- fila de gravação: dois celulares (ou o PC) nunca gravam por cima um do outro ----
async function travar() {
  const dono = crypto.randomUUID(), limite = Date.now() + 20000;
  for (;;) {
    await api(`travas?nome=eq.escrita&ate=lt.${new Date().toISOString()}`, { method: 'DELETE' });
    try {
      await api('travas', { method: 'POST', body: JSON.stringify({ nome: 'escrita', dono, ate: new Date(Date.now() + 30000).toISOString() }) });
      return () => api(`travas?dono=eq.${dono}`, { method: 'DELETE' }).catch((e) => console.warn('[nuvem]', e.message));
    } catch (e) {
      if (!/ 409:/.test(e.message) || Date.now() > limite) throw e;
      await new Promise((r) => setTimeout(r, 60 + Math.random() * 120));
    }
  }
}
async function comTrava(fn) {
  const soltar = await travar();
  try { return await fn(); } finally { await soltar(); }
}
// Depois de uma falha ao salvar, o que ficou só aqui não pode passar por cima do que está na nuvem.
const descartar = () => { conhecido.clear(); cursor = 0; };

// Leitura não pega trava: só traz o que mudou, no máximo 1 vez por segundo, e nunca no meio de uma gravação.
let gravando = 0, ultimaLeitura = 0, lendo = null;
function atualizar() {
  if (gravando || Date.now() - ultimaLeitura < 1000) return lendo;
  ultimaLeitura = Date.now();
  lendo = sincronizar({ gravar: false, nuvemVence: true }).catch((e) => { ultimaLeitura = 0; throw e; });
  return lendo;
}

/** Gravação: espera a vez, lê o mais novo, grava e só então responde. `exigir` = versão da internet. */
export function emFila({ exigir }) {
  return async (req, res, next) => {
    if (!/^\/api\/(sdr|a|o|m|captar)(\/|$)/.test(req.path) || /\/foto\/|\/guia\/testar$/.test(req.path)) return next();
    if (req.method !== 'POST') {
      if (!exigir) return next(); // no PC a ponte já mantém tudo em dia
      try { await atualizar(); return next(); } catch (e) { return next(e); }
    }
    let soltar;
    try { soltar = await travar(); gravando++; await sincronizar({ nuvemVence: exigir, gravar: !exigir }); } catch (e) {
      if (soltar) { gravando--; await soltar(); }
      if (!exigir) return next(); // no PC, sem internet continua funcionando
      return next(e);
    }
    const fim = res.end.bind(res);
    const liberar = async () => { gravando--; await soltar(); };
    res.end = (...a) => {
      sincronizar().then(() => liberar().then(() => fim(...a)), async (e) => {
        console.error('[nuvem]', e.message);
        if (exigir) {
          descartar();
          if (!res.headersSent) { res.statusCode = 500; res.removeHeader('Content-Length'); res.removeHeader('ETag'); a = ['{"error":"Não foi possível salvar. Tente de novo."}']; }
        }
        await liberar();
        fim(...a);
      });
      return res;
    };
    next();
  };
}

// Há algo aqui que a nuvem ainda não tem?
const temMudanca = () => naUnidade(ID_UNIDADE_PRINCIPAL, () => [...lerLocal()].some(([id, r]) => conhecido.get(id) !== hash(r)))
  || [...fotosLocais()].some(([rel, , tam]) => conhecido.get(`arquivo|${rel}`) !== `${tam}`);

// ---- lado do PC: mantém em dia, manda o que a nuvem pediu pelo WhatsApp e publica o status ----
export function ligarPonte({ enviar, status, publicar }) {
  if (!credenciais()) return false;
  guardarEstado();
  let ocupado = false;
  const volta = async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      await naUnidade(ID_UNIDADE_PRINCIPAL, async () => {
        const s = status();
        const resumo = { status: s.status, connectedUser: s.connectedUser, lastError: s.lastError, qrDataUrl: s.qrDataUrl };
        if (JSON.stringify(getSetting('sdr_wa_status')) !== JSON.stringify(resumo)) publicar('sdr_wa_status', resumo);
      });
      await sincronizar({ comFotos: true, gravar: false });
      if (temMudanca()) await comTrava(() => sincronizar({ comFotos: true }));
      if (status().status === 'connected') {
        for (const p of await api('linhas?select=chave,dados&tabela=eq.envio&apagado=is.false&order=versao&limit=10')) {
          // Marca antes de enviar: melhor perder um envio do que mandar duas vezes.
          await gravarLinhas([{ tabela: 'envio', chave: p.chave, dados: null, apagado: true }]);
          await naUnidade(ID_UNIDADE_PRINCIPAL, () => enviar(p.dados.telefone, p.dados.texto));
        }
      }
    } catch (e) { console.warn('[nuvem]', e.message); } finally { ocupado = false; }
  };
  setInterval(volta, 5000).unref();
  volta();
  return true;
}
