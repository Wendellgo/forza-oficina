// Entrada da versão na Vercel: só o login, o painel da oficina e os links do cliente.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tranca } from '../tranca.mjs';
import { registerSdr } from '../sdr/index.mjs';
import { getSetting, fecharBoot, naUnidade } from '../db.mjs';
import { ID_UNIDADE_PRINCIPAL } from '../rede.mjs';
import { sincronizar, baixarFoto, api, emFila } from './sync.mjs';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../dist');
const app = express();
app.disable('x-powered-by');
app.set('case sensitive routing', true);
app.set('strict routing', true);
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'X-Robots-Tag': 'noindex',
  });
  next();
});

// Tentativas de senha contadas no banco: valem mesmo com várias instâncias no ar.
app.use(async (req, res, next) => {
  if (req.path !== '/entrar' || req.method !== 'POST') return next();
  try {
    const ip = String(req.ip).slice(0, 60);
    const desde = new Date(Date.now() - 15 * 60e3).toISOString();
    const erros = await api(`tentativas?select=ip&em=gt.${desde}&limit=100`);
    if (erros.length >= 40 || erros.filter((e) => e.ip === ip).length >= 5) return res.status(429).type('text').send('Muitas tentativas. Espere 15 minutos.');
    // Anota antes de conferir a senha e apaga se estiver certa.
    const [linha] = await api('tentativas', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ip }) });
    const fim = res.end.bind(res);
    res.end = (...a) => { if (res.statusCode !== 303) return fim(...a); api(`tentativas?id=eq.${linha.id}`, { method: 'DELETE' }).catch(() => {}).finally(() => fim(...a)); return res; };
    next();
  } catch (e) { next(e); }
});

// A equipe vem direto do banco: o login acontece antes da sincronização.
app.use(tranca(async () => {
  const [l] = await api('linhas?select=dados&tabela=eq.settings&chave=eq.sdr_equipe&apagado=is.false');
  return l ? JSON.parse(l.dados.value) : [];
}));

app.use(emFila({ exigir: true }));
app.use(async (req, res, next) => {
  if (!/\/foto\//.test(req.path)) return next();
  try { await sincronizar({ gravar: false }); await naUnidade(ID_UNIDADE_PRINCIPAL, () => fotoPedida(req.path)); next(); } catch (e) { next(e); }
});

async function fotoPedida(url) {
  let m;
  if ((m = /^\/api\/sdr\/foto\/([\w-]+)$/.exec(url))) return baixarFoto(`perfil/${m[1]}.jpg`);
  if ((m = /^\/api\/sdr\/os\/([\w-]+)\/foto\/([\w-]+)$/.exec(url))) return baixarFoto(`os/${m[1]}/${m[2]}.jpg`);
  if ((m = /^\/api\/o\/([\w-]+)\/foto\/(\d+)$/.exec(url))) {
    const os = (getSetting('sdr_os') || []).find((o) => o.link === `/o/${m[1]}`);
    const it = os?.itens[Number(m[2])];
    return it?.foto && baixarFoto(`os/${os.id}/item-${it.id}.jpg`);
  }
  if ((m = /^\/api\/v\/([\w-]+)\/foto\/(\d+)$/.exec(url))) {
    const { db } = await import('../db.mjs');
    const r = db.prepare('SELECT contact_id, dados FROM sdr_leads').all().find((x) => JSON.parse(x.dados).vistoria?.token === m[1]);
    return r && baixarFoto(`vistorias/${r.contact_id}/${m[2]}.jpg`);
  }
}

app.use(express.json({ limit: '4mb' }));
registerSdr(app);
app.get('/', (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
app.use(express.static(DIST, { index: false }));
app.use((req, res) => res.status(404).type('text').send('Não encontrado.'));
app.use((e, req, res, _next) => { console.error(e.message); if (!res.headersSent) res.status(e.status || 500).type('text').send('Erro no servidor.'); });
fecharBoot();
export default app;
