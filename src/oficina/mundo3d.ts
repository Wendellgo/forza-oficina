// Oficina em 3D (three.js): elevadores, alinhamento e pátio numa só cena que se gira com o mouse.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Formato = 'hatch' | 'sedan' | 'suv' | 'picape' | 'van';
export type CarroInfo = { id: string; carro: string; servico: string; mecanico: string; entrada: number; situacao: 'servico' | 'aprovacao' | 'peca'; tipo?: Formato };
export type EstadoPatio = { elevadores: (CarroInfo | null)[]; patio: CarroInfo[]; alinhamento: CarroInfo | null };

const CORES_CARRO = [0xd6453d, 0x2f6fd0, 0x1f9e77, 0xe8ebef, 0xf2a51a, 0x7c5cd6, 0x2b2f38, 0x8c939e];
const COR_SIT = { servico: 0x3ecf8e, aprovacao: 0xf5a524, peca: 0xf2555a } as const;
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const std = (cor: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55, metalness: 0.15, ...o });
const caixa = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; };
const cilindro = (r: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 20) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; };

type Pt = [number, number];
type Perfil = { L: number; W: number; corpo: Pt[]; janela: Pt[]; para: [Pt, Pt]; tras?: [Pt, Pt]; luz: [number, number]; r: number; cacamba?: boolean };
// Silhuetas laterais (u = comprimento, + é a frente; v = altura do chão). Cada formato tem a sua própria forma.
const PERFIS: Record<Formato, Perfil> = {
  hatch: { L: 3.9, W: 1.7, r: 0.34, luz: [0.56, 0.72],
    corpo: [[-1.95, 0.3], [1.95, 0.3], [1.95, 0.72], [1.25, 0.88], [0.6, 0.93], [0.05, 1.45], [-1.1, 1.47], [-1.95, 0.95]],
    janela: [[0.5, 0.99], [0.02, 1.4], [-1.05, 1.42], [-1.6, 1.0]], para: [[0.6, 0.93], [0.05, 1.45]], tras: [[-1.1, 1.47], [-1.95, 0.95]] },
  sedan: { L: 4.6, W: 1.78, r: 0.34, luz: [0.55, 0.78],
    corpo: [[-2.3, 0.3], [2.3, 0.3], [2.3, 0.72], [1.5, 0.9], [0.7, 0.95], [0.15, 1.43], [-0.95, 1.43], [-1.45, 1.0], [-2.3, 1.02]],
    janela: [[0.62, 0.99], [0.12, 1.39], [-0.92, 1.39], [-1.35, 1.0]], para: [[0.7, 0.95], [0.15, 1.43]], tras: [[-0.95, 1.43], [-1.45, 1.0]] },
  suv: { L: 4.4, W: 1.86, r: 0.38, luz: [0.78, 1.05],
    corpo: [[-2.2, 0.38], [2.2, 0.38], [2.2, 0.98], [1.4, 1.12], [0.7, 1.17], [0.2, 1.75], [-1.95, 1.75], [-2.2, 1.45]],
    janela: [[0.6, 1.22], [0.14, 1.69], [-1.9, 1.69], [-2.1, 1.3]], para: [[0.7, 1.17], [0.2, 1.75]], tras: [[-1.95, 1.75], [-2.2, 1.45]] },
  picape: { L: 5.2, W: 1.92, r: 0.4, luz: [0.82, 0.95], cacamba: true,
    corpo: [[-2.6, 0.42], [2.6, 0.42], [2.6, 1.02], [1.8, 1.14], [1.2, 1.18], [0.72, 1.72], [-0.38, 1.72], [-0.58, 1.17], [-2.6, 1.12]],
    janela: [[1.12, 1.23], [0.7, 1.66], [-0.32, 1.66], [-0.5, 1.23]], para: [[1.2, 1.18], [0.72, 1.72]], tras: [[-0.38, 1.72], [-0.58, 1.17]] },
  van: { L: 4.7, W: 1.9, r: 0.4, luz: [0.85, 1.1],
    corpo: [[-2.35, 0.4], [2.35, 0.4], [2.35, 1.1], [1.95, 1.5], [1.5, 2.25], [-2.3, 2.3], [-2.35, 1.2]],
    janela: [[1.78, 1.58], [1.45, 2.12], [0.6, 2.12], [0.6, 1.58]], para: [[1.95, 1.5], [1.5, 2.25]] },
};
const formaDe = (pts: Pt[]) => { const sh = new THREE.Shape(); pts.forEach(([u, v], i) => (i ? sh.lineTo(u, v) : sh.moveTo(u, v))); sh.closePath(); return sh; };
function corpoExtrudado(pts: Pt[], W: number) {
  const bt = 0.07, prof = W - 2 * bt;
  const geo = new THREE.ExtrudeGeometry(formaDe(pts), { depth: prof, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.07, bevelSegments: 3, curveSegments: 6 });
  geo.translate(0, 0, -prof / 2); geo.rotateY(-Math.PI / 2); // u vira o eixo z (frente = +z)
  return geo;
}
function vidroLado(pts: Pt[], x: number, m: THREE.Material) {
  const geo = new THREE.ShapeGeometry(formaDe(pts)), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, x, p.getY(i), p.getX(i));
  geo.computeVertexNormals(); return new THREE.Mesh(geo, m);
}
function vidroInclinado([a, b]: [Pt, Pt], w: number, centro: Pt, m: THREE.Material) {
  const du = b[0] - a[0], dv = b[1] - a[1], len = Math.hypot(du, dv);
  let nu = dv / len, nv = -du / len;
  if (nu * ((a[0] + b[0]) / 2 - centro[0]) + nv * ((a[1] + b[1]) / 2 - centro[1]) < 0) { nu = -nu; nv = -nv; }
  const o = 0.095, A: Pt = [a[0] + nu * o, a[1] + nv * o], B: Pt = [b[0] + nu * o, b[1] + nv * o];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, A[1], A[0], w / 2, A[1], A[0], w / 2, B[1], B[0], -w / 2, B[1], B[0]], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]); geo.computeVertexNormals(); return new THREE.Mesh(geo, m);
}

export function criarCarro(tipo: Formato, seed: string) {
  const g = new THREE.Group();
  const cor = CORES_CARRO[hash(seed) % CORES_CARRO.length];
  const lata = std(cor, { metalness: 0.3, roughness: 0.38 });
  const vidro = std(0x24394f, { metalness: 0.1, roughness: 0.15, emissive: 0x0d1b2b, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pneu = std(0x14161a, { roughness: 0.9 }), aro = std(0xb9bec8, { metalness: 0.7, roughness: 0.35 });
  const P = PERFIS[tipo], { L, W } = P;
  const corpo = new THREE.Mesh(corpoExtrudado(P.corpo, W), lata); corpo.castShadow = true; corpo.receiveShadow = true; g.add(corpo);
  const centro: Pt = [0, 0.9];
  for (const s of [-1, 1]) g.add(vidroLado(P.janela, s * (W / 2 + 0.014), vidro));
  g.add(vidroInclinado(P.para, W - 0.34, centro, vidro));
  if (P.tras) g.add(vidroInclinado(P.tras, W - 0.4, centro, vidro));
  if (P.cacamba) {
    const topo = 1.12 + 0.07;
    for (const s of [-1, 1]) g.add(caixa(0.08, 0.38, 2.0, lata, s * (W / 2 - 0.06), topo + 0.19, -1.6));
    g.add(caixa(W - 0.1, 0.38, 0.08, lata, 0, topo + 0.19, -2.62));
  }
  const luz = std(0xfff3c4, { emissive: 0xffe9a6, emissiveIntensity: 1.2 }), lanterna = std(0xff3b3b, { emissive: 0xff2020, emissiveIntensity: 0.9 });
  for (const s of [-1, 1]) { g.add(caixa(0.4, 0.14, 0.05, luz, s * (W / 2 - 0.3), P.luz[0], L / 2 + 0.075)); g.add(caixa(0.38, 0.14, 0.05, lanterna, s * (W / 2 - 0.28), P.luz[1], -L / 2 - 0.075)); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const r = P.r, roda = new THREE.Group();
    const p = cilindro(r, 0.26, pneu, 0, 0, 0, 24); p.rotation.z = Math.PI / 2; roda.add(p);
    const a = cilindro(r * 0.58, 0.28, aro, 0, 0, 0, 16); a.rotation.z = Math.PI / 2; roda.add(a);
    roda.position.set(sx * (W / 2 - 0.1), r, sz * (L / 2 - 0.85)); roda.name = 'roda'; g.add(roda);
  }
  return g;
}

function criarMecanico(cor: number) {
  const g = new THREE.Group();
  const mac = std(0x2b3a8c, { roughness: 0.8 }), calca = std(0x34353b, { roughness: 0.85 }), verde = std(0x1fa7b8, { roughness: 0.7 }), cabelo = std(0x15110f, { roughness: 0.9 }), pele = std(0xd9a37c, { roughness: 0.8 }), bone = std(0xe8590c, { roughness: 0.6 }), bota = std(0x1a1a1a), branco = std(0xffffff, { roughness: 0.4 }), escuro = std(0x1a1210, { roughness: 0.6 });
  const cap = (r: number, len: number, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), m); o.position.set(x, y, z); o.castShadow = true; return o; };
  const esf = (r: number, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); o.position.set(x, y, z); return o; };
  void cor; for (const s of [-1, 1]) { g.add(cap(0.1, 0.5, calca, s * 0.12, 0.45, 0)); const b = esf(0.12, bota, s * 0.12, 0.07, 0.05); b.scale.set(1, 0.6, 1.5); g.add(b); }
  const torso = cap(0.24, 0.35, mac, 0, 1.1, 0); torso.scale.set(1, 1, 0.85); g.add(torso);
  for (const s of [-1, 1]) { const f = caixa(0.07, 0.5, 0.3, verde, s * 0.225, 1.06, 0); g.add(f); }
  const gola = caixa(0.2, 0.05, 0.14, verde, 0, 1.45, 0.1); g.add(gola);
  const lt = new THREE.TextureLoader().load('/logo-fachada/forza.png'); lt.colorSpace = THREE.SRGBColorSpace;
  const peito = new THREE.Mesh(new THREE.CircleGeometry(0.075, 20), new THREE.MeshBasicMaterial({ map: lt, toneMapped: false })); peito.position.set(0.11, 1.25, 0.215); peito.rotation.y = 0.2; g.add(peito);
  const cab = new THREE.Group(); cab.position.set(0, 1.64, 0); g.add(cab);
  const crânio = esf(0.22, pele, 0, 0, 0); crânio.castShadow = true; cab.add(crânio);
  for (const s of [-1, 1]) { cab.add(esf(0.05, branco, s * 0.085, 0.04, 0.19)); cab.add(esf(0.026, escuro, s * 0.085, 0.04, 0.235)); cab.add(esf(0.045, pele, s * 0.22, 0, 0)); const sob = caixa(0.09, 0.015, 0.02, escuro, s * 0.085, 0.105, 0.2); sob.rotation.z = s * -0.15; cab.add(sob); }
  cab.add(esf(0.03, pele, 0, -0.02, 0.22));
  const boca = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14, Math.PI), escuro); boca.rotation.z = Math.PI; boca.position.set(0, -0.07, 0.205); cab.add(boca);
  const capacete = new THREE.Mesh(new THREE.SphereGeometry(0.232, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), cabelo); capacete.position.set(0, 0.03, -0.02); cab.add(capacete); void bone;
  const braco = (s: number) => { const b = new THREE.Group(); b.position.set(s * 0.33, 1.35, 0); b.add(cap(0.075, 0.3, mac, 0, -0.2, 0)); b.add(cap(0.08, 0.04, verde, 0, -0.33, 0)); b.add(cap(0.065, 0.14, pele, 0, -0.45, 0)); b.add(esf(0.085, pele, 0, -0.58, 0)); return b; };
  const bd = braco(1), be = braco(-1);
  bd.add(caixa(0.05, 0.4, 0.07, std(0xb9bec8, { metalness: 0.9, roughness: 0.3 }), 0, -0.82, 0.02)); // chave
  g.add(bd, be);
  g.userData = { bd, be, cab };
  return g;
}

type Vaga = { chave: string; x: number; z: number; maxH: number; raiz: THREE.Group; carriagem?: THREE.Group; farol: THREE.Mesh; mec: THREE.Group; car: THREE.Group | null; idCar: string; fase: 'vazio' | 'chegando' | 'subindo' | 'parado' | 'descendo' | 'saindo'; h: number; carZ: number; sit: string; tela?: THREE.Mesh };

export class Mundo {
  private r: THREE.WebGLRenderer; private cena = new THREE.Scene(); private cam: THREE.PerspectiveCamera; private ctl: OrbitControls;
  private raiz = new THREE.Group(); private vagas: Vaga[] = []; private espera: THREE.Group[] = []; private rotulos = new Map<string, HTMLElement>();
  private anel: THREE.Mesh; private hits: THREE.Mesh[] = []; private raf = 0; private relogio = new THREE.Clock(); private vivo = true;
  private alvoCam: { p: THREE.Vector3; t: THREE.Vector3 } | null = null; private n = 0; private largura = 40; private ultimo: EstadoPatio | null = null; private primeira = true;
  private prMax = Math.min(1.5, window.devicePixelRatio || 1); private pr = this.prMax; private acum = 0; private quadros = 0; private hitsEspera: THREE.Mesh[] = []; private pStart = 0; private qx: number[] = [4.6, 1.2]; private zFrente = 15; private pPasso = 5.6; private pN = 6; private casca = new THREE.Group(); private nomeOf = 'Oficina'; private placa = document.createElement('canvas'); private placaTex = new THREE.CanvasTexture(this.placa); private teto = new THREE.Group(); private alturaTeto = 10.2; private area = { x0: 0, x1: 0, z0: 0, z1: 0 }; private tinhaSel = false; private down = { x: 0, y: 0 }; private selecionada = '';
  constructor(private host: HTMLElement, private aoSelecionar: (chave: string) => void) {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.r.setPixelRatio(this.pr); this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap;
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.55;
    host.appendChild(this.r.domElement); this.r.domElement.style.display = 'block'; this.r.domElement.style.touchAction = 'none';
    this.cena.fog = new THREE.Fog(0xcad6e6, 170, 640); this.ceu();
    this.cam = new THREE.PerspectiveCamera(42, 1, 0.5, 1400);
    this.ctl = new OrbitControls(this.cam, this.r.domElement);
    this.ctl.enableDamping = true; this.ctl.dampingFactor = 0.08; this.ctl.maxPolarAngle = Math.PI / 2 - 0.04; this.ctl.minDistance = 5; this.ctl.maxDistance = 80; this.ctl.autoRotateSpeed = 0.8;
    this.cena.add(this.raiz);
    this.cena.add(new THREE.HemisphereLight(0xdfe6ff, 0x4a4f5c, 1.9));
    const sol = new THREE.DirectionalLight(0xfff4e0, 1.6); sol.position.set(10, 22, 14); sol.castShadow = true; sol.shadow.mapSize.set(1024, 1024);
    sol.position.set(8, 24, 10); sol.target.position.set(0, 0, -4); this.cena.add(sol.target); sol.shadow.mapSize.set(2048, 2048); Object.assign(sol.shadow.camera, { left: -16, right: 16, top: 30, bottom: -30, near: 1, far: 80 }); sol.shadow.bias = -0.0005; this.cena.add(sol);
    this.anel = new THREE.Mesh(new THREE.RingGeometry(2.7, 3, 48), new THREE.MeshBasicMaterial({ color: 0xe5313b, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    this.anel.rotation.x = -Math.PI / 2; this.anel.position.y = 0.03; this.anel.visible = false; this.cena.add(this.anel);
    const e = this.r.domElement;
    e.addEventListener('pointerdown', this.aoPressionar); e.addEventListener('pointerup', this.aoSoltar);
    this.ro = new ResizeObserver(() => this.ajustar()); this.ro.observe(host); this.ajustar();
    this.laco();
  }
  private ro: ResizeObserver;

  private ajustar() { const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  private aoPressionar = (ev: PointerEvent) => { this.down = { x: ev.clientX, y: ev.clientY }; this.alvoCam = null; };
  private aoSoltar = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - this.down.x, ev.clientY - this.down.y) > 5) return; // foi arrasto, não clique
    const b = this.r.domElement.getBoundingClientRect();
    const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(((ev.clientX - b.left) / b.width) * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1), this.cam);
    const hit = rc.intersectObjects(this.hits, false)[0];
    this.aoSelecionar(hit ? String(hit.object.userData.chave) : '');
  };

  // ---------- montagem do cenário ----------
  private limpar() { this.hits.forEach((h) => this.cena.remove(h)); this.raiz.clear(); this.vagas = []; this.hits = []; this.hitsEspera = []; this.espera = []; this.rotulos.forEach((el) => el.remove()); this.rotulos.clear(); }
  montar(n: number) {
    this.limpar(); this.n = n;
    // galpão estreito e fundo, como o real: portão na frente (z+), elevadores alinhados na parede esquerda, fila de espera do lado direito
    const nl = n + 1, esp = 7.4;
    const cx = 0, W = 18, Z1 = 15, PD = Math.max(38, nl * esp + 14), Z0 = Z1 - PD, PZ = (Z0 + Z1) / 2, H = 10.2;
    this.largura = PD; this.zFrente = Z1;
    const xL = -4.6;
    this.teto = new THREE.Group(); this.raiz.add(this.teto); this.alturaTeto = H; this.area = { x0: cx - W / 2, x1: cx + W / 2, z0: Z0, z1: Z1 };
    // terreno em volta: grama + calçada de concreto, para o galpão se destacar do fundo
    const grama = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), std(0x3f5a3c, { roughness: 1, metalness: 0 })); grama.rotation.x = -Math.PI / 2; grama.position.set(cx, -0.06, PZ); grama.receiveShadow = true; this.raiz.add(grama);
    const calcada = new THREE.Mesh(new THREE.PlaneGeometry(W + 10, PD + 10), std(0x9aa0aa, { roughness: 0.9, metalness: 0 })); calcada.rotation.x = -Math.PI / 2; calcada.position.set(cx, -0.03, PZ); calcada.receiveShadow = true; this.raiz.add(calcada);
    // pátio = asfalto escuro; oficina = piso de epóxi mais claro
    const ZO = Z1;
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(W, PD), std(0x2b2f36, { roughness: 0.95, metalness: 0 })); piso.rotation.x = -Math.PI / 2; piso.position.set(cx, 0, PZ); piso.receiveShadow = true; this.raiz.add(piso);
    const epoxi = new THREE.Mesh(new THREE.PlaneGeometry(W, ZO - Z0), std(0x8f9298, { roughness: 0.75, metalness: 0.05 })); epoxi.rotation.x = -Math.PI / 2; epoxi.position.set(cx, 0.006, (Z0 + ZO) / 2); epoxi.receiveShadow = true; this.raiz.add(epoxi);
    const grade = new THREE.GridHelper(W, Math.round(W / 2), 0x4c566a, 0x4c566a); grade.scale.z = (ZO - Z0) / W; grade.position.set(cx, 0.012, (Z0 + ZO) / 2); (grade.material as THREE.Material).opacity = 0.14; (grade.material as THREE.Material).transparent = true; this.raiz.add(grade);
    this.raiz.add(caixa(W, 0.02, 0.16, std(0xf2b01e), cx, 0.015, ZO));
    // galpão: paredes e telhado só aparecem por dentro (visto de fora some, então o 360 nunca fica bloqueado)
    const pm = (cor: number) => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.95, metalness: 0.05, side: THREE.FrontSide });
    const painel = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry: number, rx = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.receiveShadow = true; this.raiz.add(o); return o; };
    const par = pm(0xe4e6ea), parClara = pm(0xdcdfe4);
    painel(W, H, par, cx, H / 2, Z0, 0);
    painel(PD, H, parClara, cx - W / 2, H / 2, PZ, Math.PI / 2);
    painel(PD, H, parClara, cx + W / 2, H / 2, PZ, -Math.PI / 2);
    // fachada da frente com portão grande aberto
    const pw = Math.min(14, W * 0.5), lado = (W - pw) / 2;
    painel(lado, H, par, cx - pw / 2 - lado / 2, H / 2, Z1, Math.PI); painel(lado, H, par, cx + pw / 2 + lado / 2, H / 2, Z1, Math.PI);
    painel(pw, H - 5.6, par, cx, 5.6 + (H - 5.6) / 2, Z1, Math.PI);
    this.teto.add(painel(W, PD, pm(0x1c2029), cx, H + 0.05, PZ, 0, Math.PI / 2));
    // faixa de rodapé e vigas do telhado
    // rodapé preto com faixas azul e vermelha (como a oficina real)
    const preto = std(0x14161a, { roughness: 0.8 }), azul = std(0x2f6fd0, { roughness: 0.6 }), verm = std(0xd02a2a, { roughness: 0.6 });
    this.raiz.add(caixa(W, 3.2, 0.12, preto, cx, 1.6, Z0 + 0.08), caixa(W, 0.16, 0.14, azul, cx, 3.28, Z0 + 0.09), caixa(W, 0.16, 0.14, verm, cx, 3.46, Z0 + 0.09));
    for (const sx of [-1, 1]) { const xs = cx + sx * (W / 2 - 0.08); this.raiz.add(caixa(0.12, 3.2, PD, preto, xs, 1.6, PZ), caixa(0.14, 0.16, PD, azul, xs, 3.28, PZ), caixa(0.14, 0.16, PD, verm, xs, 3.46, PZ)); }
    const aco = std(0x1d2026, { metalness: 0.5, roughness: 0.55 });
    for (let i = 0; i <= Math.round(W / 6); i++) { const vx = cx - W / 2 + i * (W / Math.round(W / 6)); this.teto.add(caixa(0.3, 0.45, PD, aco, vx, H - 0.25, PZ)); this.raiz.add(caixa(0.4, H, 0.4, aco, vx, H / 2, Z0 + 0.2)); }
    for (let j = 0; j < 4; j++) this.teto.add(caixa(W, 0.25, 0.25, aco, cx, H - 0.6, Z0 + 1 + j * (PD / 3.4)));
    // colunas de canto e muretas: o galpão continua visível visto de fora
    const concreto = std(0xb4bac4, { roughness: 0.8 });
    for (const px of [cx - W / 2 + 0.2, cx + W / 2 - 0.2]) for (const pz of [Z0 + 0.2, Z1 - 0.2]) this.raiz.add(caixa(0.7, H, 0.7, concreto, px, H / 2, pz));
    this.raiz.add(caixa(W, 0.6, 0.3, concreto, cx, 0.3, Z0 - 0.1)); this.raiz.add(caixa(0.3, 0.6, PD, concreto, cx - W / 2 - 0.1, 0.3, PZ)); this.raiz.add(caixa(0.3, 0.6, PD, concreto, cx + W / 2 + 0.1, 0.3, PZ));
    const lamp = std(0xf4f8ff, { emissive: 0xf4f8ff, emissiveIntensity: 1.8 });
    for (let zl = Z0 + 3, k = 0; zl < Z1 - 1; zl += 6, k++) {
      for (const lx of [cx - 4.2, cx + 4.2]) this.teto.add(caixa(0.5, 0.12, 2.8, lamp, lx, H - 0.9, zl));
      if (k % 2 === 0) { const pl = new THREE.PointLight(0xfff0d0, 30, 30, 1.4); pl.position.set(cx, H - 1.6, zl); this.raiz.add(pl); }
    }
    this.cenarioExterno({ cx, W, PZ, PD, Z0, Z1, H, pw, lado });
    // armário de ferramentas, pneus, barril, bancada: encostados no fundo
    const vermelho = std(0xc2352b);
    const armario = caixa(2.2, 2.2, 0.9, vermelho, -5.8, 1.1, Z0 + 0.8); for (let i = 0; i < 4; i++) armario.add(caixa(1.9, 0.04, 0.02, std(0x7d1d17), 0, -0.8 + i * 0.5, 0.46)); this.raiz.add(armario);
    for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.18, 12, 24), std(0x16181c, { roughness: 0.9 })); t.rotation.x = Math.PI / 2; t.position.set(-1.6, 0.2 + i * 0.36, Z0 + 1); t.castShadow = true; this.raiz.add(t); }
    this.raiz.add(cilindro(0.5, 1.1, std(0x2f6fd0, { metalness: 0.4 }), 1.2, 0.55, Z0 + 0.9));
    const banca = caixa(3.2, 0.12, 1, std(0x6b5238), 5.4, 1, Z0 + 0.8); banca.add(caixa(0.12, 1, 0.9, std(0x3a2f22), -1.4, -0.55, 0), caixa(0.12, 1, 0.9, std(0x3a2f22), 1.4, -0.55, 0)); this.raiz.add(banca);

    // elevadores
    for (let i = 0; i < n; i++) this.vagas.push(this.criarElevador(`e${i}`, xL, Z0 + 7 + i * esp));
    this.vagas.push(this.criarAlinhamento('al', xL, Z0 + 7 + n * esp));
    // área do pátio (estacionamento)
    const marca = std(0xe8e8e8, { roughness: 0.6 });
    const passoV = 5.6, nVagas = Math.max(3, Math.floor((PD - 9) / passoV));
    this.pStart = Z1 - 4; this.pPasso = passoV; this.pN = nVagas;
    for (const qx of this.qx) for (let i = 0; i <= nVagas; i++) this.raiz.add(caixa(2.8, 0.02, 0.1, marca, qx, 0.015, Z1 - 4 + passoV / 2 - i * passoV));
    const rot = (chave: string, texto: string) => { const el = document.createElement('button'); el.className = 'm3-rot'; el.dataset.chave = chave; el.textContent = texto; el.onclick = () => this.aoSelecionar(chave); this.host.appendChild(el); this.rotulos.set(chave, el); };
    this.vagas.forEach((v) => rot(v.chave, v.chave === 'al' ? 'Alinhamento' : `Elevador ${Number(v.chave.slice(1)) + 1}`));
    const el = document.createElement('div'); el.className = 'm3-rot m3-patio'; el.textContent = 'Pátio'; this.host.appendChild(el); this.rotulos.set('patio', el);
    this.foco('geral', true);
    if (this.ultimo) { this.primeira = true; this.atualizar(this.ultimo); }
  }

  // ---------- céu, horizonte e cenário de fora ----------
  private ceu() {
    const geo = new THREE.SphereGeometry(1100, 32, 18), pos = geo.attributes.position, cores: number[] = [];
    const topo = new THREE.Color(0x4a7bc2), hor = new THREE.Color(0xcad6e6), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const t = Math.max(0, pos.getY(i) / 1100); c.copy(hor).lerp(topo, Math.pow(t, 0.55)); cores.push(c.r, c.g, c.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
    const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); sky.renderOrder = -1; this.cena.add(sky);
    const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 3.3) * 43758.5453; return x - Math.floor(x); };
    // colinas distantes em anel: somem na névoa, dando sensação de horizonte sem fim
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + rnd(i) * 0.1, raio = 420 + rnd(i + 50) * 160, tam = 70 + rnd(i + 90) * 110;
      const m = new THREE.Mesh(new THREE.SphereGeometry(tam, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: i % 3 ? 0x56765f : 0x5f7a93, roughness: 1, flatShading: true }));
      m.scale.y = 0.45 + rnd(i + 7) * 0.4; m.position.set(Math.cos(ang) * raio, -2, Math.sin(ang) * raio); this.cena.add(m);
    }
    const nuvem = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, fog: false });
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group(), ang = rnd(i + 200) * Math.PI * 2, raio = 260 + rnd(i + 230) * 380;
      for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(16 + rnd(i * 5 + k) * 12, 8, 6), nuvem); b.scale.y = 0.45; b.position.set(k * 22 - 33, rnd(k + i) * 6, rnd(k * 3 + i) * 10); g.add(b); }
      g.position.set(Math.cos(ang) * raio, 120 + rnd(i + 300) * 70, Math.sin(ang) * raio); this.cena.add(g);
    }
  }
  private desenharPlaca() {
    const c = this.placa; c.width = 1600; c.height = 400; const x = c.getContext('2d'); if (!x) return;
    x.clearRect(0, 0, 1600, 400);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    const nome = this.nomeOf.toUpperCase(); let tam = 230; do { x.font = `900 ${tam}px Inter, Arial, sans-serif`; tam -= 8; } while (x.measureText(nome).width > 1480 && tam > 50);
    const larg = x.measureText(nome).width, x0 = 800 - larg / 2; x.textAlign = 'left';
    x.fillStyle = '#ffffff'; x.fillText(nome[0], x0, 235);
    x.fillStyle = '#e5313b'; x.fillText(nome.slice(1), x0 + x.measureText(nome[0]).width, 235);
    x.textAlign = 'center'; x.fillStyle = '#ffffff'; x.font = '600 74px Inter, Arial, sans-serif';
    if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = '10px';
    x.fillText('CENTRO AUTOMOTIVO', 800, 340);
    this.placaTex.colorSpace = THREE.SRGBColorSpace; this.placaTex.anisotropy = 8; this.placaTex.needsUpdate = true;
  }
  definirNome(nome: string) { if (nome && nome !== this.nomeOf) { this.nomeOf = nome; this.desenharPlaca(); } }

  private fundir(g: THREE.Group) {
    g.updateMatrixWorld(true);
    const porMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    g.traverse((o) => {
      const me = o as THREE.Mesh; if (!me.isMesh) return;
      let geo = me.geometry.clone(); geo.applyMatrix4(me.matrixWorld); if (geo.index) geo = geo.toNonIndexed();
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      const mat = me.material as THREE.Material; (porMat.get(mat) ?? porMat.set(mat, []).get(mat)!).push(geo);
    });
    g.clear();
    porMat.forEach((geos, mat) => { const fund = mergeGeometries(geos); if (!fund) return; const me = new THREE.Mesh(fund, mat); me.receiveShadow = true; g.add(me); });
  }
  private cenarioExterno(o: { cx: number; W: number; PZ: number; PD: number; Z0: number; Z1: number; H: number; pw: number; lado: number }) {
    const { cx, W, PZ, PD, Z0, Z1, H, pw, lado } = o;
    const alvo = new THREE.Group(); this.raiz.add(alvo);
    const rnd = (i: number) => { const x = Math.sin(i * 91.7 + 1.9) * 43758.5453; return x - Math.floor(x); };
    // rua na frente, com calçada, faixa e postes
    const zr = Z1 + 14;
    const rua = new THREE.Mesh(new THREE.PlaneGeometry(2600, 10), std(0x2a2d33, { roughness: 1, metalness: 0 })); rua.rotation.x = -Math.PI / 2; rua.position.set(cx, -0.02, zr); rua.receiveShadow = true; alvo.add(rua);
    const calc = new THREE.Mesh(new THREE.PlaneGeometry(2600, 3), std(0xaab0ba, { roughness: 0.9, metalness: 0 })); calc.rotation.x = -Math.PI / 2; calc.position.set(cx, -0.015, zr - 6.5); alvo.add(calc);
    const faixa = std(0xf2f2f2, { roughness: 0.8 }), poste = std(0x3b414c), lampada = std(0xfff0c8, { emissive: 0xfff0c8, emissiveIntensity: 1.6 }), tronco = std(0x6b4a2f, { roughness: 1 }), janela = std(0x2c3a4d, { roughness: 0.3, metalness: 0.2 }), cobertura = std(0x59616f);
    const folhas = [0x3f7d46, 0x4c8f4f, 0x2f6b3d, 0x5a9a52].map((c) => std(c, { roughness: 1, flatShading: true }));
    const matPredio = [0xb9a58f, 0xa3b0c2, 0xc9b6a0, 0x9fb3a5, 0xbfa8a0].map((c) => std(c, { roughness: 0.9 }));
    for (let i = -14; i <= 14; i++) alvo.add(caixa(2.2, 0.02, 0.22, faixa, cx + i * 6, 0.0, zr));
    for (const px of [-48, -16, 16, 48]) {
      const x = cx + px, z = zr - 5.4;
      alvo.add(cilindro(0.12, 7, poste, x, 3.5, z)); alvo.add(caixa(1.6, 0.12, 0.12, poste, x, 7, z + 0.7)); alvo.add(caixa(0.7, 0.12, 0.3, lampada, x, 6.9, z + 1.4));
    }
    // vizinhança: prédios baixos dos lados e ao fundo
    const cores = [0xb9a58f, 0xa3b0c2, 0xc9b6a0, 0x9fb3a5, 0xbfa8a0];
    const predio = (x: number, z: number, w: number, h: number, d: number, i: number) => {
      const b = caixa(w, h, d, matPredio[i % matPredio.length], x, h / 2, z); alvo.add(b);
      const jan = janela;
      for (let k = 0; k < Math.floor(h / 3.2); k++) for (let j = 0; j < Math.floor(w / 3.4); j++) alvo.add(caixa(1.6, 1.4, 0.08, jan, x - w / 2 + 2.2 + j * 3.4, 2.4 + k * 3.2, z + d / 2 + 0.03));
      alvo.add(caixa(w + 0.4, 0.4, d + 0.4, cobertura, x, h + 0.2, z));
    };
    predio(cx - W / 2 - 26, PZ + 4, 16, 9, 22, 0); predio(cx - W / 2 - 52, PZ + 2, 18, 14, 20, 1);
    predio(cx + W / 2 + 28, PZ + 2, 18, 11, 24, 2); predio(cx + W / 2 + 56, PZ + 6, 16, 7, 18, 3);
    predio(cx - 18, Z0 - 40, 26, 12, 16, 4); predio(cx + 26, Z0 - 44, 22, 8, 16, 1);
    predio(cx - 40, Z1 + 48, 24, 10, 14, 3); predio(cx + 20, Z1 + 52, 30, 13, 14, 0);
    // árvores
    const verdes = [0x3f7d46, 0x4c8f4f, 0x2f6b3d, 0x5a9a52];
    const arvore = (x: number, z: number, e: number, i: number) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(e);
      g.add(cilindro(0.28, 2.6, tronco, 0, 1.3, 0));
      for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7 - k * 0.3, 0), folhas[(i + k) % 4]); f.position.set((k - 1) * 0.5, 3.4 + k * 1.1, (k % 2) * 0.4); g.add(f); }
      alvo.add(g);
    };
    for (let i = 0; i < 26; i++) {
      const lado2 = i % 2 ? 1 : -1, x = cx + lado2 * (W / 2 + 7 + rnd(i) * 14), z = Z0 - 6 + rnd(i + 40) * (PD + 14);
      arvore(x, z, 0.9 + rnd(i + 80) * 0.7, i);
    }
    for (let i = 0; i < 12; i++) arvore(cx - W / 2 - 4 + rnd(i + 120) * (W + 8), Z0 - 12 - rnd(i + 150) * 18, 1 + rnd(i + 170) * 0.7, i + 3);
    for (let i = 0; i < 10; i++) arvore(cx - 70 + i * 15 + rnd(i) * 5, zr + 8.5 + rnd(i + 20) * 3, 0.9 + rnd(i + 30) * 0.5, i + 1);
    this.fundir(alvo); // tudo que é fixo vira poucos blocos: bem menos trabalho para a placa de vídeo
    // casca do prédio: só aparece quando você se afasta (por dentro, o galpão fica aberto para girar)
    this.casca = new THREE.Group(); this.raiz.add(this.casca);
    const parede = std(0xe2e0d8, { roughness: 0.9 }), telha = std(0x2b3038, { roughness: 0.8 });
    const c = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const b = caixa(w, h, d, m, x, y, z); this.casca.add(b); return b; };
    c(W + 0.8, H, 0.4, parede, cx, H / 2, Z0 - 0.3); c(0.4, H, PD + 0.8, parede, cx - W / 2 - 0.3, H / 2, PZ); c(0.4, H, PD + 0.8, parede, cx + W / 2 + 0.3, H / 2, PZ);
    c(lado + 0.4, H, 0.4, parede, cx - pw / 2 - lado / 2, H / 2, Z1 + 0.3); c(lado + 0.4, H, 0.4, parede, cx + pw / 2 + lado / 2, H / 2, Z1 + 0.3);
    c(pw, H - 5.6, 0.4, parede, cx, 5.6 + (H - 5.6) / 2, Z1 + 0.3);
    c(W + 1.6, 0.6, PD + 1.6, telha, cx, H + 0.3, PZ);
    // texturas: bloco bege e chapa trapezoidal escura (como na fachada real)
    const tex = (w: number, h: number, pinta: (g: CanvasRenderingContext2D) => void) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d')!; pinta(g); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const texBloco = tex(128, 64, (g) => { g.fillStyle = '#e3e1d9'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#c9c6bb'; g.fillRect(0, 0, 128, 2); g.fillRect(0, 32, 128, 1); g.fillRect(0, 0, 2, 64); });
    const texChapa = tex(16, 16, (g) => { g.fillStyle = '#121418'; g.fillRect(0, 0, 16, 16); });
    const painel = (t: THREE.CanvasTexture, w: number, h: number, rw: number, rh: number, x: number, y: number, z: number, ry = 0) => { const tt = t.clone(); tt.needsUpdate = true; tt.repeat.set(w / rw, h / rh); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tt, roughness: 0.95 })); m.position.set(x, y, z); m.rotation.y = ry; this.casca.add(m); return m; };
    const hb = 3.4, yBase = H - hb; // faixa escura no alto
    const zf = Z1 + 0.52;
    painel(texBloco, lado, yBase, 3, 1.5, cx - pw / 2 - lado / 2, yBase / 2, zf); painel(texBloco, lado, yBase, 3, 1.5, cx + pw / 2 + lado / 2, yBase / 2, zf);
    painel(texBloco, pw, yBase - 5.6, 2.4, 1.2, cx, 5.6 + (yBase - 5.6) / 2, zf);
    painel(texChapa, W + 0.8, hb, 0.9, 0.22, cx, H - hb / 2, zf);
    const moldura = std(0x8d8f94, { roughness: 0.7 });
    c(0.3, 5.6, 0.18, moldura, cx - pw / 2, 2.8, Z1 + 0.6); c(0.3, 5.6, 0.18, moldura, cx + pw / 2, 2.8, Z1 + 0.6); c(pw + 0.3, 0.3, 0.18, moldura, cx, 5.7, Z1 + 0.6);
    c(0.12, yBase, 0.16, moldura, cx - pw / 2 - lado * 0.55, yBase / 2, Z1 + 0.6); c(0.12, yBase, 0.16, moldura, cx + pw / 2 + lado * 0.55, yBase / 2, Z1 + 0.6);
    // laterais
    for (const sx of [-1, 1]) { const xs = cx + sx * (W / 2 + 0.52); painel(texBloco, PD + 0.8, yBase, 2.4, 1.2, xs, yBase / 2, PZ, sx * Math.PI / 2); painel(texChapa, PD + 0.8, hb, 0.9, 0.22, xs, H - hb / 2, PZ, sx * Math.PI / 2); }
    this.desenharPlaca();
    // letreiro sobre a faixa escura, acima do portao
    const Hb = hb * 0.85, Wb = Hb * 6, yb = H - hb / 2;
    const logoTex = new THREE.TextureLoader().load('/logo-fachada/letreiro_forza.png'); logoTex.colorSpace = THREE.SRGBColorSpace; logoTex.anisotropy = 8;
    const painelGrande = new THREE.Mesh(new THREE.PlaneGeometry(Wb, Hb), new THREE.MeshBasicMaterial({ map: logoTex, toneMapped: false }));
    painelGrande.position.set(cx, yb, zf + 0.1); this.casca.add(painelGrande);
    const logoTotem = new THREE.TextureLoader().load('/logo-fachada/forza.png'); logoTotem.colorSpace = THREE.SRGBColorSpace;
    // totem na calcada, como na foto
    const totem = c(1.1, 4.2, 0.3, std(0x0d0e11, { roughness: 0.5 }), cx - W / 2 + 1.5, 2.1, Z1 + 5.2);
    const tp = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95 * 203 / 185), new THREE.MeshBasicMaterial({ map: logoTotem, transparent: true, toneMapped: false })); tp.position.set(0, 0.9, 0.16); totem.add(tp);
    // vagas pintadas de amarelo
    const amarelo = std(0xe8c020, { roughness: 0.7 });
    for (const dx of [-5, 5]) c(2.4, 0.03, 0.18, amarelo, cx + dx, 0.03, Z1 + 3.6);
    this.casca.visible = false;
  }

  private base(chave: string, x: number, z: number, maxH: number) {
    const raiz = new THREE.Group(); raiz.position.set(x, 0, z); raiz.rotation.y = (70 * Math.PI) / 180; this.raiz.add(raiz); // carro atravessado, 70°, frente voltada para o portão, entrando pelo corredor (como na oficina real)
    const chao = std(0xc42b2b, { roughness: 0.6 });
    for (const [px, pz, w, d] of [[0, 0, 5.2, 0.14], [0, 0, 0.14, 5.4]] as const) { void px; void pz; raiz.add(caixa(w, 0.02, d, chao, 0, 0.012, 0)); }
    const hit = new THREE.Mesh(new THREE.BoxGeometry(5.6, 6.2, 5.6), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(x, 3.1, z); hit.userData.chave = chave; this.cena.add(hit); this.hits.push(hit);
    const mec = criarMecanico([0x2f6fd0, 0x1f9e77, 0x7c5cd6, 0xc98500][hash(chave) % 4]); mec.visible = false; raiz.add(mec);
    return { raiz, mec, hit, maxH };
  }
  // farol de situação: haste fina saindo do teto do elevador, esfera grande e halo; fica acima de tudo, sem colar na estrutura
  private criarFarol(raiz: THREE.Group, x: number, y: number) {
    raiz.add(cilindro(0.04, y - 4.1, std(0x20242c), x, 4.1 + (y - 4.1) / 2, 0));
    const bola = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), new THREE.MeshBasicMaterial({ color: 0x4a5160 })); bola.position.set(x, y, 0); raiz.add(bola);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 14), new THREE.MeshBasicMaterial({ color: 0x4a5160, transparent: true, opacity: 0, depthWrite: false })); bola.add(halo); bola.userData.halo = halo;
    return bola;
  }
  private criarElevador(chave: string, x: number, z: number): Vaga {
    const { raiz, mec } = this.base(chave, x, z, 2.1);
    const am = std(0x5d7ea6, { roughness: 0.4, metalness: 0.45 }), aco = std(0x3b414c, { metalness: 0.7, roughness: 0.4 });
    const carriagem = new THREE.Group(); raiz.add(carriagem);
    for (const s of [-1, 1]) {
      raiz.add(caixa(0.5, 3.9, 0.5, am, s * 2.15, 1.95, 0)); raiz.add(caixa(0.95, 0.08, 0.95, aco, s * 2.15, 0.04, 0));
      carriagem.add(caixa(0.62, 0.5, 0.62, am, s * 2.15, 0.25, 0));
      for (const bz of [-1.15, 1.15]) { carriagem.add(caixa(1.25, 0.1, 0.16, aco, s * 1.5, 0.28, bz)); carriagem.add(cilindro(0.1, 0.12, std(0x111111), s * 0.95, 0.35, bz)); }
    }
    raiz.add(caixa(4.8, 0.07, 0.07, aco, 0, 0.1, 0.0));
    const farol = this.criarFarol(raiz, 0, 5.5);
    mec.position.set(0.15, 0, 0.35); mec.rotation.y = 0.25;
    return { chave, x, z, maxH: 2.1, raiz, carriagem, farol, mec, car: null, idCar: '', fase: 'vazio', h: 0, carZ: 0, sit: '' };
  }
  private criarAlinhamento(chave: string, x: number, z: number): Vaga {
    const { raiz, mec } = this.base(chave, x, z, 0.3);
    const aco = std(0x4a515d, { metalness: 0.7, roughness: 0.4 });
    raiz.add(caixa(2.9, 0.26, 5.6, std(0x2a2f38, { metalness: 0.5 }), 0, 0.13, 0));
    for (const s of [-1, 1]) { raiz.add(caixa(0.7, 0.3, 5.6, aco, s * 1.0, 0.15, 0)); for (const bz of [-1.5, 1.5]) raiz.add(cilindro(0.34, 0.06, std(0xb9bec8, { metalness: 0.9 }), s * 1.0, 0.3, bz)); }
    for (const rz of [-3.3, 3.3]) { const rampa = caixa(2.9, 0.1, 1.2, aco, 0, 0.12, rz); rampa.rotation.x = rz > 0 ? 0.2 : -0.2; raiz.add(rampa); }
    // computador do alinhador
    const carr = new THREE.Group(); carr.position.set(3.6, 0, 1.2); carr.rotation.y = -0.5; raiz.add(carr);
    carr.add(caixa(1.2, 1.1, 0.8, std(0xd5d9e0), 0, 0.55, 0));
    const tela = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.08), std(0x0a1d33, { emissive: 0x2d7bff, emissiveIntensity: 0.9 })); tela.position.set(0, 1.55, 0.05); tela.rotation.x = -0.12; tela.castShadow = true; carr.add(tela);
    carr.add(caixa(0.12, 0.5, 0.12, aco, 0, 1.2, 0));
    const farol = this.criarFarol(raiz, 0, 5.5);
    mec.position.set(2.7, 0.0, 2.4); mec.rotation.y = -0.9;
    return { chave, x, z, maxH: 0.3, raiz, farol, mec, car: null, idCar: '', fase: 'vazio', h: 0, carZ: 0, sit: '', tela };
  }

  // ---------- estado ----------
  private tipoDe(c: CarroInfo): Formato { return c.tipo || 'hatch'; }
  atualizar(e: EstadoPatio) {
    this.ultimo = e;
    if (e.elevadores.length !== this.n) { this.montar(e.elevadores.length); return; }
    const itens: (CarroInfo | null)[] = [...e.elevadores, e.alinhamento];
    this.vagas.forEach((v, i) => {
      const c = itens[i];
      v.sit = c?.situacao || '';
      if (c && v.idCar !== c.id) {
        if (v.car) v.raiz.remove(v.car);
        v.car = criarCarro(this.tipoDe(c), c.id); v.idCar = c.id; v.raiz.add(v.car);
        const recente = Date.now() - c.entrada < 8000 && !this.primeira;
        v.fase = recente ? 'chegando' : 'parado'; v.carZ = recente ? 9 : 0; v.h = recente ? 0 : v.maxH;
      } else if (!c && v.car && v.fase !== 'descendo' && v.fase !== 'saindo') v.fase = this.primeira ? 'vazio' : 'descendo';
      if (!c && this.primeira && v.car) { v.raiz.remove(v.car); v.car = null; v.idCar = ''; v.fase = 'vazio'; }
    });
    this.primeira = false;
    // carros esperando no pátio
    this.espera.forEach((g) => this.raiz.remove(g)); this.espera = [];
    this.hitsEspera.forEach((h) => this.cena.remove(h)); this.hits = this.hits.filter((h) => !this.hitsEspera.includes(h)); this.hitsEspera = [];
    const cx = this.vagas.length ? (this.vagas[0].x + this.vagas[this.vagas.length - 1].x) / 2 : 0;
    e.patio.forEach((c, i) => { const g = criarCarro(this.tipoDe(c), c.id); g.position.set(this.qx[Math.floor(i / this.pN) % 2], 0, this.pStart - (i % this.pN) * this.pPasso); g.rotation.y = 0; this.raiz.add(g); this.espera.push(g);
      const hb = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 5.2), new THREE.MeshBasicMaterial({ visible: false })); hb.position.set(g.position.x, 1.1, g.position.z); hb.userData.chave = 'p:' + c.id; this.cena.add(hb); this.hits.push(hb); this.hitsEspera.push(hb); g.userData.id = c.id; });
    const pr = this.rotulos.get('patio'); if (pr) { pr.textContent = e.patio.length ? `Pátio · ${e.patio.length} aguardando` : 'Pátio · vazio'; pr.dataset.x = String(this.qx[0]); pr.dataset.z = String(this.pStart - 1); }
    this.rotulos.forEach((el, k) => { const v = this.vagas.find((x) => x.chave === k); if (!v) return; const c = itens[this.vagas.indexOf(v)]; el.dataset.sit = c?.situacao || 'livre'; el.textContent = `${k === 'al' ? 'Alinhamento' : `Elevador ${Number(k.slice(1)) + 1}`} · ${c ? c.carro : 'livre'}`; });
  }

  selecionar(chave: string, voltar = true) {
    if (!chave && this.tinhaSel && voltar) this.foco('geral');
    this.tinhaSel = Boolean(chave);
    this.selecionada = chave; const v = this.vagas.find((x) => x.chave === chave);
    const pc = chave.startsWith('p:') ? this.espera.find((g) => g.userData.id === chave.slice(2)) : undefined;
    this.anel.visible = Boolean(v || pc); if (v) { this.anel.position.x = v.x; this.anel.position.z = v.z; } else if (pc) { this.anel.position.x = pc.position.x; this.anel.position.z = pc.position.z; }
    this.rotulos.forEach((el, k) => el.classList.toggle('on', k === chave));
    if (v) this.foco(chave); else if (pc) this.foco('patio');
  }
  foco(que: string, instantaneo = false) {
    const v = this.vagas.find((x) => x.chave === que);
    const zs = this.vagas.map((x) => x.z), zm = zs.length ? (Math.min(...zs) + Math.max(...zs)) / 2 : 0, zq = this.pStart - (this.pN - 1) * this.pPasso / 2;
    let p: THREE.Vector3, t: THREE.Vector3;
    if (v) { t = new THREE.Vector3(v.x, 1.6, v.z); p = new THREE.Vector3(v.x + 9, 5.2, v.z + 7); }
    else if (que === 'patio') { t = new THREE.Vector3(this.qx[0], 0.8, zq); p = new THREE.Vector3(-4, 6.5, zq + 15); }
    else if (que === 'elevadores') { t = new THREE.Vector3(-4.6, 1.5, zm); p = new THREE.Vector3(5, 6.5, zm + 14); }
    else { t = new THREE.Vector3(-1.5, 1.4, zm - 3); p = new THREE.Vector3(5.5, 7.5, this.zFrente - 1.5); } // de dentro, perto do portão, olhando o galpão inteiro (como na foto)
    if (instantaneo) { this.cam.position.copy(p); this.ctl.target.copy(t); this.alvoCam = null; } else this.alvoCam = { p, t };
  }
  girar(sim: boolean) { this.ctl.autoRotate = sim; }

  // ---------- animação ----------
  private laco = () => {
    if (!this.vivo) return;
    this.raf = requestAnimationFrame(this.laco);
    const dt = Math.min(0.05, this.relogio.getDelta()), t = this.relogio.elapsedTime;
    // resolução adaptativa: se o computador está sofrendo, baixa um pouco a nitidez; se sobra, sobe de novo
    this.acum += dt; this.quadros++;
    if (this.quadros >= 45) {
      const m = this.acum / this.quadros; this.acum = 0; this.quadros = 0;
      if (m > 0.034 && this.pr > 0.7) { this.pr = Math.max(0.7, this.pr * 0.8); this.r.setPixelRatio(this.pr); this.ajustar(); }
      else if (m < 0.019 && this.pr < this.prMax) { this.pr = Math.min(this.prMax, this.pr * 1.15); this.r.setPixelRatio(this.pr); this.ajustar(); }
    }
    if (this.alvoCam) { this.cam.position.lerp(this.alvoCam.p, 0.07); this.ctl.target.lerp(this.alvoCam.t, 0.07); if (this.cam.position.distanceTo(this.alvoCam.p) < 0.05) this.alvoCam = null; }
    for (const v of this.vagas) this.animarVaga(v, dt, t);
    this.anel.scale.setScalar(1 + Math.sin(t * 3) * 0.03);
    {
      const c = this.cam.position, a = this.area, d = c.distanceTo(this.ctl.target);
      if (d > 36) this.casca.visible = true; else if (d < 31) this.casca.visible = false; // fachada só ao se afastar
      this.teto.visible = !this.casca.visible && c.y < this.alturaTeto - 0.4 && c.x > a.x0 && c.x < a.x1 && c.z > a.z0 && c.z < a.z1;
    }
    this.ctl.update(); this.r.render(this.cena, this.cam);
    // rótulos presos aos elementos
    const w = this.host.clientWidth, h = this.host.clientHeight, pt = new THREE.Vector3();
    this.rotulos.forEach((el, k) => {
      const v = this.vagas.find((x) => x.chave === k);
      if (v) pt.set(v.x, 6.3, v.z); else pt.set(Number(el.dataset.x || 0), 2.2, Number(el.dataset.z || 8));
      pt.project(this.cam);
      const vis = pt.z < 1 && !this.casca.visible; el.style.display = vis ? '' : 'none';
      el.style.transform = `translate(-50%,-100%) translate(${((pt.x + 1) / 2) * w}px, ${((1 - pt.y) / 2) * h}px)`;
    });
  };

  private animarVaga(v: Vaga, dt: number, t: number) {
    if (v.fase === 'chegando') { v.carZ = Math.max(0, v.carZ - dt * 6); if (v.carZ === 0) v.fase = 'subindo'; }
    else if (v.fase === 'subindo') { v.h = Math.min(v.maxH, v.h + dt * 0.8); if (v.h >= v.maxH) v.fase = 'parado'; }
    else if (v.fase === 'descendo') { v.h = Math.max(0, v.h - dt * 0.9); if (v.h <= 0) v.fase = 'saindo'; }
    else if (v.fase === 'saindo') { v.carZ += dt * 6; if (v.carZ > 11 && v.car) { v.raiz.remove(v.car); v.car = null; v.idCar = ''; v.fase = 'vazio'; } }
    if (v.car) {
      v.car.position.set(0, v.h + (v.chave === 'al' ? 0.26 : 0.28), v.carZ);
      v.car.children.forEach((c) => { if (c.name === 'roda' && (v.fase === 'chegando' || v.fase === 'saindo')) c.rotation.x += dt * 9; });
    }
    if (v.carriagem) v.carriagem.position.y = v.h + 0.15;
    const cor = v.car && v.fase !== 'saindo' ? COR_SIT[v.sit as keyof typeof COR_SIT] ?? 0x4a5160 : 0x4a5160;
    const alerta = v.fase === 'parado' && v.sit !== 'servico', pulso = alerta ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
    const m = v.farol.material as THREE.MeshBasicMaterial; m.color.setHex(cor); v.farol.scale.setScalar(1 + pulso * 0.25);
    const halo = v.farol.userData.halo as THREE.Mesh; const hm = halo.material as THREE.MeshBasicMaterial; hm.color.setHex(cor); hm.opacity = v.car ? (alerta ? 0.15 + pulso * 0.4 : 0.18) : 0; halo.scale.setScalar(1 + pulso * 0.7);
    if (v.tela) (v.tela.material as THREE.MeshStandardMaterial).emissiveIntensity = v.car && v.fase === 'parado' ? 0.9 + Math.sin(t * 4) * 0.3 : 0.15;
    // mecânico
    const trabalhando = v.car && v.fase === 'parado';
    v.mec.visible = Boolean(trabalhando);
    if (trabalhando) {
      const { bd, be, cab } = v.mec.userData as { bd: THREE.Group; be: THREE.Group; cab: THREE.Group };
      const sob = v.chave !== 'al'; // embaixo do carro, de braços para cima
      if (v.sit === 'servico') {
        if (sob) { bd.rotation.x = Math.PI - 0.3 + Math.sin(t * 6) * 0.22; bd.rotation.z = Math.sin(t * 3) * 0.12; be.rotation.x = Math.PI - 0.15 + Math.sin(t * 5 + 1) * 0.14; cab.rotation.x = -0.55; cab.rotation.y = 0; }
        else { bd.rotation.x = -1.7 + Math.sin(t * 6) * 0.35; bd.rotation.z = Math.sin(t * 3) * 0.1; be.rotation.x = -1.4 + Math.sin(t * 5 + 1) * 0.2; cab.rotation.x = 0.25; }
        v.mec.position.y = Math.abs(Math.sin(t * 6)) * 0.02;
      } else { bd.rotation.x = Math.sin(t * 1.2) * 0.05; bd.rotation.z = 0; be.rotation.x = -0.2 + Math.sin(t * 1.2) * 0.05; v.mec.position.y = 0; cab.rotation.x = sob ? -0.25 : 0; cab.rotation.y = Math.sin(t * 0.8) * 0.5; }
    }
  }

  destruir() {
    this.vivo = false; cancelAnimationFrame(this.raf); this.ro.disconnect();
    const e = this.r.domElement; e.removeEventListener('pointerdown', this.aoPressionar); e.removeEventListener('pointerup', this.aoSoltar);
    this.rotulos.forEach((el) => el.remove()); this.ctl.dispose();
    this.cena.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mt = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => x.dispose()); });
    this.r.dispose(); e.remove();
  }
}
