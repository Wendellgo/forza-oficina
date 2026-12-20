// Monta a pasta que vai para a Vercel (nuvem-dist). Nunca copia data/ nem .env.
import fs from 'node:fs';
const D = 'nuvem-dist';
for (const p of ['server', 'dist', 'api', 'package.json', 'package-lock.json', 'vercel.json']) fs.rmSync(`${D}/${p}`, { recursive: true, force: true });
fs.cpSync('server', `${D}/server`, { recursive: true, filter: (o) => !/\.(env|sqlite.*)$|__pycache__/.test(o) });
fs.copyFileSync('server/nuvem/baileys.mjs', `${D}/server/baileys.mjs`);
fs.cpSync('dist', `${D}/dist`, { recursive: true });
fs.mkdirSync(`${D}/api`, { recursive: true });
fs.writeFileSync(`${D}/api/index.mjs`, "export { default } from '../server/nuvem/app.mjs';\n");
const pkg = JSON.parse(fs.readFileSync('package.json'));
const usa = ['express', 'cors', 'pino', 'qrcode', 'msedge-tts'];
fs.writeFileSync(`${D}/package.json`, JSON.stringify({ name: 'forza-oficina', private: true, type: 'module', engines: { node: '24.x' }, dependencies: Object.fromEntries(usa.map((n) => [n, pkg.dependencies[n]])) }, null, 1));
fs.writeFileSync(`${D}/vercel.json`, JSON.stringify({ framework: null, outputDirectory: 'saida', buildCommand: "mkdir -p saida && printf 'User-agent: *\\nDisallow: /\\n' > saida/robots.txt", regions: ['gru1'], functions: { 'api/index.mjs': { includeFiles: '{server,dist}/**', maxDuration: 60 } }, rewrites: [{ source: '/(.*)', destination: '/api' }] }, null, 1));
console.log('nuvem-dist pronta');
