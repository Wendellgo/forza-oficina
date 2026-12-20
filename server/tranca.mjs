// Tranca da frente: tudo é negado por padrão. Só passa o que está liberado aqui,
// e o que mostra dados da oficina exige login.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { fileURLToPath } from 'node:url';

const DADOS = process.env.ACESSO_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
const ARQ = path.join(DADOS, 'acesso.json');
const INICIAL = path.join(DADOS, 'acesso-inicial.txt');
const DURA = 7 * 86400e3;

const derivar = (senha, sal) => crypto.scryptSync(String(senha), sal, 64).toString('hex');
const igual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Na primeira vez cria o login com uma senha forte e anota num arquivo só deste computador.
function carregar() {
  if (process.env.ACESSO_JSON) return JSON.parse(process.env.ACESSO_JSON);
  try { return JSON.parse(fs.readFileSync(ARQ, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  const senha = Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => letras[crypto.randomInt(letras.length)]).join('')).join('-');
  const sal = crypto.randomBytes(16).toString('hex');
  const conta = { usuario: 'admin', sal, senha: derivar(senha, sal), segredo: crypto.randomBytes(32).toString('hex') };
  fs.mkdirSync(DADOS, { recursive: true });
  fs.writeFileSync(ARQ, JSON.stringify(conta), { mode: 0o600 });
  fs.writeFileSync(INICIAL, `Login do sistema da oficina\nUsuário: admin\nSenha: ${senha}\n\nAnote e apague este arquivo.\nEsqueceu a senha? Apague data/acesso.json e reinicie o sistema: uma nova é criada aqui.\n`, { mode: 0o600 });
  return conta;
}

// Páginas e rotas que o cliente abre sem login (cada uma protegida por código secreto no endereço).
const PUBLICO = [/^\/(a|o|m|f|v)\/[\w-]+$/, /^\/api\/(a|o|m|f|v)\/[\w-]+(\/foto\/\d+)?$/, /^\/api\/captar$/, /^\/logo-fachada\/[\w.-]+$/, /^\/favicon\.(svg|ico)$/, /^\/logo-oficina\.svg$/];
// Só com login: o painel e a API da oficina. O resto do sistema antigo fica fechado para todo mundo.
const PRIVADO = [/^\/$/, /^\/index\.html$/, /^\/assets\/[\w.@-]+$/, /^\/patio\/[\w./-]+$/, /^\/api\/sdr\/[\w/:.-]+$/];

export const TELAS = ['dashboard', 'os', 'patio', 'conversas', 'quadro', 'agenda', 'retornos', 'ajustes'];
export const cifrar = (senha) => { const sal = crypto.randomBytes(16).toString('hex'); return { sal, senha: derivar(String(senha).slice(0, 200), sal) }; };

// Quem não é o dono só chega no que as telas dele precisam.
function podeChamar(eu, metodo, rota) {
  if (eu.id === 'dono') return true;
  const tem = (...t) => t.some((x) => eu.abas.includes(x)), r = rota.replace('/api/sdr/', '');
  if (!rota.startsWith('/api/')) return true;
  if (metodo === 'GET') {
    if (r === 'estado') return true;
    if (r.startsWith('os')) return tem('os');
    if (r === 'patio') return tem('patio', 'dashboard');
    if (r.startsWith('foto/')) return true;
    if (r.startsWith('estoque')) return tem('os', 'ajustes');
    if (r === 'retorno' || r === 'disparos') return tem('retornos');
    if (r.startsWith('leads/')) return tem('conversas', 'quadro', 'agenda');
    return tem('ajustes');
  }
  if (r === 'os') return tem('os');
  if (r === 'patio') return tem('patio');
  if (r === 'disparos') return tem('retornos');
  if (r === 'leads' || r.startsWith('leads/')) return tem('conversas', 'quadro', 'agenda') && !r.endsWith('/apagar');
  if (r === 'equipe') return false;
  return tem('ajustes');
}

const tentativas = new Map();
function estourou(chave, limite, janela) {
  const agora = Date.now();
  const t = (tentativas.get(chave) || []).filter((x) => agora - x < janela);
  tentativas.set(chave, t);
  if (tentativas.size > 5000) tentativas.clear();
  return t.length >= limite;
}
const contar = (chave) => tentativas.get(chave)?.push(Date.now());

// Usuário e senha juntos, num bloco só. O script só mostra a senha e evita clique duplo.
const ROTEIRO = `const f=document.querySelector('form'),s=f.senha,olho=f.querySelector('.olho');
olho.addEventListener('click',()=>{s.type=s.type=='password'?'text':'password';olho.classList.toggle('ligado');s.focus();});
f.addEventListener('submit',()=>f.classList.add('indo'));`;
const HASH_ROTEIRO = crypto.createHash('sha256').update(ROTEIRO).digest('base64');

const pagina = (aviso = '') => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#08090c"><link rel="apple-touch-icon" href="/logo-fachada/app-icon.png"><title>Entrar · FORZA Motors</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;font-family:-apple-system,"Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;color:#f4f5f7;background:radial-gradient(700px 420px at 50% -8%,#d91f2b2e,transparent 70%),#08090c}
main{width:min(380px,100%);display:grid;justify-items:center;text-align:center}
img{width:92px;height:92px;clip-path:circle(41% at 52.5% 52.5%)}
h1{margin:26px 0 6px;font-size:30px;font-weight:600;letter-spacing:-.02em}.sub{margin:0 0 30px;color:#8b909c;font-size:15px}
form{width:100%;display:grid;gap:14px}
.bloco{border-radius:26px;background:#ffffff0a;border:1px solid #ffffff17;overflow:hidden;transition:border-color .2s,box-shadow .2s}.bloco:focus-within{border-color:#ffffff47;box-shadow:0 0 0 4px #ffffff0a}
.campo{display:flex;align-items:center;gap:6px;padding:6px 8px 6px 22px}.campo+.campo{border-top:1px solid #ffffff14}.campo:focus-within{background:#ffffff0a}
input{flex:1;min-width:0;border:0;outline:0;background:none;color:inherit;font:inherit;font-size:16px;height:48px}input::placeholder{color:#6d727e}
input:-webkit-autofill{-webkit-text-fill-color:#f4f5f7;transition:background-color 9999s}
button{flex:none;display:grid;place-items:center;width:46px;height:46px;border:0;border-radius:50%;cursor:pointer;color:inherit;background:none}
.ir{width:100%;height:56px;border-radius:999px;background:#f4f5f7;color:#08090c;font-family:inherit;font-size:16px;font-weight:600;transition:transform .15s,background .2s,color .2s}.ir:hover{background:#d91f2b;color:#fff}.ir:active{transform:scale(.98)}
.olho{color:#6d727e}.olho.ligado{color:#f4f5f7}
svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.indo .ir{opacity:.45;pointer-events:none}
.aviso{margin:14px 0 0;color:#ff7d84;font-size:14px}.erro .bloco{border-color:#ff7d8466;animation:treme .4s}@keyframes treme{25%{transform:translateX(-7px)}75%{transform:translateX(7px)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style>
<main><img src="/logo-fachada/forza.png" alt="FORZA Motors"><h1>Bem-vindo</h1><p class="sub">Entre para continuar</p>
<form method="post" action="/entrar"${aviso ? ' class="erro"' : ''}><div class="bloco"><div class="campo"><input name="usuario" placeholder="Usuário" aria-label="Usuário" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus></div>
<div class="campo"><input name="senha" type="password" placeholder="Senha" aria-label="Senha" autocomplete="current-password" required>
<button type="button" class="olho" aria-label="Mostrar senha"><svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div></div>
<button class="ir">Entrar</button></form>${aviso ? `<p class="aviso" role="alert">${aviso}</p>` : ''}</main>
<script>${ROTEIRO}</script></html>`;

export function tranca(pessoas = async () => []) {
  const conta = carregar();
  const assinar = (v) => crypto.createHmac('sha256', conta.segredo).update(v).digest('hex');
  // Devolve quem é: o dono, ou a pessoa da equipe (conferida a cada pedido: pausou, caiu na hora).
  const logado = async (req) => {
    const m = /(?:^|;\s*)oficina=(\d+)\.([\w-]+)\.([a-f0-9]{64})/.exec(req.headers.cookie || '');
    if (!m || Number(m[1]) <= Date.now() || !igual(m[3], assinar(`${m[1]}.${m[2]}`))) return null;
    if (m[2] === 'dono') return { id: 'dono', nome: 'Dono', abas: TELAS };
    const p = (await pessoas()).find((x) => x.id === m[2] && x.ativo && x.usuario);
    return p ? { id: p.id, nome: p.nome, abas: p.abas || [] } : null;
  };
  const cookie = (req, valor, idade) => `oficina=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${idade}${req.secure ? '; Secure' : ''}`;
  const lerForm = express.urlencoded({ extended: false, limit: '4kb' });
  const mostrar = (res, status, aviso) => res.status(status).set({ 'Content-Security-Policy': `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'sha256-${HASH_ROTEIRO}'; form-action 'self'; frame-ancestors 'none'`, 'Cache-Control': 'no-store' }).type('html').send(pagina(aviso));

  return async (req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    res.removeHeader('X-Powered-By');
    const rota = req.path, ip = req.ip || req.socket.remoteAddress || '';

    if (rota === '/entrar') {
      if (req.method === 'GET') return mostrar(res, 200, '');
      if (req.method !== 'POST') return res.status(405).end();
      // Força bruta: 5 erros por aparelho e 30 no total a cada 15 minutos.
      if (estourou(`ip:${ip}`, 5, 15 * 60e3) || estourou('todos', 30, 15 * 60e3)) return mostrar(res, 429, 'Muitas tentativas. Espere 15 minutos.');
      return lerForm(req, res, async (erro) => {
        const { usuario = '', senha = '' } = req.body || {};
        const u = String(usuario).trim().toLowerCase(), digitada = String(senha).slice(0, 200);
        let quem = null;
        try {
          if (u === conta.usuario) { if (igual(derivar(digitada, conta.sal), conta.senha)) quem = 'dono'; }
          else { const p = (await pessoas()).find((x) => x.ativo && x.usuario === u); if (p && igual(derivar(digitada, p.sal), p.senha)) quem = p.id; }
        } catch (e) { return next(e); }
        if (erro || !quem) { contar(`ip:${ip}`); contar('todos'); return mostrar(res, 401, 'Usuário ou senha incorretos.'); }
        const fim = String(Date.now() + DURA);
        res.set('Set-Cookie', cookie(req, `${fim}.${quem}.${assinar(`${fim}.${quem}`)}`, DURA / 1000));
        res.redirect(303, '/');
      });
    }
    if (rota === '/sair') { res.set('Set-Cookie', cookie(req, '', 0)); return res.redirect(303, '/entrar'); }

    if (PUBLICO.some((r) => r.test(rota))) {
      if (req.method === 'POST') {
        if (estourou(`pub:${ip}`, 40, 10 * 60e3)) return res.status(429).json({ error: 'Muitos envios. Tente daqui a pouco.' });
        contar(`pub:${ip}`);
      }
      return next();
    }
    if (rota.includes('..') || !PRIVADO.some((r) => r.test(rota))) return res.status(404).type('text').send('Não encontrado.');
    let eu;
    try { eu = await logado(req); } catch (e) { return next(e); }
    if (!eu) return rota.startsWith('/api/') ? res.status(401).json({ error: 'Entre com usuário e senha.' }) : res.redirect(303, '/entrar');
    if (!podeChamar(eu, req.method, rota)) return res.status(403).json({ error: 'Seu acesso não inclui isso.' });
    req.eu = eu;
    res.set('Cache-Control', rota.startsWith('/assets/') ? 'private, max-age=86400' : 'no-store');
    return next();
  };
}
