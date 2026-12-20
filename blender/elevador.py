# Cena 3D do elevador. Uso: blender -b --factory-startup --python elevador.py -- <clipe> <formato> <pasta> [quadro]
import bpy, bmesh, math, sys, os
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
CLIPE, TIPO, SAIDA = args[0], args[1], os.path.abspath(args[2])
sys.path.insert(0, os.getcwd())
from carros import FORMATOS
F = FORMATOS[TIPO]
SO = int(args[3]) if len(args) > 3 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
cena = bpy.context.scene

def lin(h):
    c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)

mats = {}
def mat(h, rug=.55, metal=0.0, emis=0.0, coat=0.0):
    k = (h, rug, metal, emis, coat)
    if k not in mats:
        m = bpy.data.materials.new(h); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = lin(h)
        b.inputs['Roughness'].default_value = rug
        b.inputs['Metallic'].default_value = metal
        b.inputs['Coat Weight'].default_value = coat
        if emis:
            b.inputs['Emission Color'].default_value = lin(h)
            b.inputs['Emission Strength'].default_value = emis
        mats[k] = m
    return mats[k]

def novo(nome, mesh, m, pai=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    o = bpy.data.objects.new(nome, mesh)
    cena.collection.objects.link(o)
    if mesh is not None and m is not None:
        mesh.materials.append(m)
    o.parent = pai; o.location = loc; o.rotation_euler = rot
    return o

def vazio(nome, pai=None, loc=(0, 0, 0)):
    return novo(nome, None, None, pai, loc)

def arredonda(o, r, seg=3):
    if r > 0:
        mod = o.modifiers.new('b', 'BEVEL'); mod.width = r; mod.segments = seg; mod.limit_method = 'ANGLE'
    for p in o.data.polygons: p.use_smooth = True
    mod = o.modifiers.new('n', 'WEIGHTED_NORMAL'); mod.keep_sharp = False
    return o

def caixa(t, m, pai=None, loc=(0, 0, 0), r=.03, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * t[0], v.co.y * t[1], v.co.z * t[2]))
    me = bpy.data.meshes.new('cx'); bm.to_mesh(me); bm.free()
    return arredonda(novo('cx', me, m, pai, loc, rot), min(r, min(t) * .45))

def cil(raio, alt, m, pai=None, loc=(0, 0, 0), rot=(0, 0, 0), r=.01, lados=40, raio2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=lados, radius1=raio, radius2=raio if raio2 is None else raio2, depth=alt)
    me = bpy.data.meshes.new('cl'); bm.to_mesh(me); bm.free()
    return arredonda(novo('cl', me, m, pai, loc, rot), r)

def esfera(raio, m, pai=None, loc=(0, 0, 0), esc=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=raio)
    me = bpy.data.meshes.new('es'); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = novo('es', me, m, pai, loc); o.scale = esc
    return o

def toro(R, r, m, pai=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    n, k = 40, 14
    vs = [((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))
          for a in (2 * math.pi * i / n for i in range(n)) for b in (2 * math.pi * j / k for j in range(k))]
    fs = [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n) for j in range(k)]
    me = bpy.data.meshes.new('to'); me.from_pydata(vs, [], fs); me.update()
    for p in me.polygons: p.use_smooth = True
    return novo('to', me, m, pai, loc, rot)

def perfil(pontos, larg, m, pai=None, r=.08, loc=(0, 0, 0)):
    """Extruda um contorno lateral (x, z) na largura do carro."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, -larg / 2, z)) for x, z in pontos]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in [g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)]: v.co.y = larg / 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('pf'); bm.to_mesh(me); bm.free()
    return arredonda(novo('pf', me, m, pai, loc), r, 4)

# ---------- oficina ----------
caixa((30, 30, .2), mat('b9bec6', .42), loc=(0, 0, -.1), r=0)
caixa((30, .2, 7), mat('dfe3e8', .85), loc=(0, 3.3, 3.5), r=0)
caixa((30, .06, 1.1), mat('39414f', .7), loc=(0, 3.18, .55), r=0)
caixa((30, .07, .09), mat('f2b01e', .5), loc=(0, 3.17, 1.14), r=0)
for y in (-1.75, 1.75): caixa((5.2, .09, .006), mat('f2b01e', .5), loc=(0, y, .004), r=0)
for x in (-2.6, 2.6): caixa((.09, 3.5, .006), mat('f2b01e', .5), loc=(x, 0, .004), r=0)
# painel de ferramentas
caixa((2.0, .08, 1.15), mat('2f3745', .6), loc=(-1.9, 3.14, 2.15))
for i in range(6):
    x = -2.7 + i * .32; h = .55 - i * .045
    caixa((.07, .05, h), mat('c9ced6', .25, 1), loc=(x, 3.07, 2.2), r=.02)
    toro(.075, .026, mat('c9ced6', .25, 1), loc=(x, 3.07, 2.2 + h / 2 + .05), rot=(math.pi / 2, 0, 0))
# armário de ferramentas
arm = vazio('armario', loc=(2.55, 2.55, 0))
caixa((1.15, .6, .95), mat('c8302b', .3, coat=.6), arm, (0, 0, .6))
caixa((1.22, .66, .07), mat('22272f', .5), arm, (0, 0, 1.11))
for z in (.34, .6, .86):
    caixa((.95, .02, .2), mat('a92723', .35), arm, (0, -.305, z))
    caixa((.5, .04, .035), mat('d8dce2', .2, 1), arm, (0, -.33, z + .04))
for x in (-.45, .45): cil(.09, .1, mat('15171b', .8), arm, (x, -.2, .09), (0, math.pi / 2, 0))
# pneus e tambor
for i in range(3):
    toro(.34, .13, mat('17191d', .85), loc=(-3.05, 2.45, .14 + i * .26))
    cil(.2, .12, mat('8d95a1', .35, 1), loc=(-3.05, 2.45, .14 + i * .26))
cil(.34, .9, mat('1f6fb2', .35, .3), loc=(-2.25, 2.75, .45), r=.03)
for z in (.2, .45, .72): toro(.34, .018, mat('1a5e98', .35, .3), loc=(-2.25, 2.75, z))

# ---------- elevador ----------
PX = -.55
amarelo, aco = mat('f5b21f', .32, .2, coat=.4), mat('4a525e', .35, .8)
for y in (-1.28, 1.28):
    caixa((.3, .24, 3.3), amarelo, loc=(PX, y, 1.65), r=.04)
    caixa((.7, .55, .07), aco, loc=(PX, y, .035))
    caixa((.07, .02, 2.85), mat('2b2f36', .5), loc=(PX, y - math.copysign(.13, y), 1.62), r=.008)
carro_grupo = vazio('subida')
for y in (-1.28, 1.28):
    s = math.copysign(1, y)
    caixa((.44, .38, .42), amarelo, carro_grupo, (PX, y - s * .04, .26), r=.05)
    for x in (-.95, 1.05):
        d = Vector((x - PX, s * .55 - (y - s * .2)))
        caixa((d.length, .13, .09), aco, carro_grupo, ((x + PX) / 2, (y - s * .2 + s * .55) / 2, .14), r=.025, rot=(0, 0, math.atan2(d.y, d.x)))
        cil(.11, .07, mat('15171b', .7), carro_grupo, (x, s * .55, .22))
luz_alerta = cil(.085, .13, mat('ff9d00', .3, emis=0.0), loc=(PX, -1.28, 3.37), r=.03)

# ---------- carro ----------
carro = vazio('carro', carro_grupo, (0, 0, .02))
pintura = mat(F['cor'], .22, .25, coat=1.0)
preto, vidro, cromo = mat('14171c', .7), mat('1d2c3d', .12, .4, coat=1.0), mat('dfe4ea', .18, 1)
frente, tras = F['frente'], F['tras']
perfil(F['casco'], 1.72, pintura, carro, .13)
perfil(F['cabine'], 1.56, pintura, carro, .12)
for j in F['janelas']: perfil(j, 1.6, vidro, carro, .03)
for chave_, larg in (('brisa', 1.34), ('vigia', 1.3)):
    (x, z), ang, alt = F[chave_]
    caixa((.04, larg, alt), vidro, carro, (x, 0, z), r=.01, rot=(0, ang, 0))
if TIPO == 'picape':  # caçamba aberta
    caixa((1.78, 1.6, .14), preto, carro, (-1.48, 0, .62), r=.03)
    for s in (-1, 1): caixa((1.78, .12, .66), pintura, carro, (-1.48, s * .8, .89), r=.05)
    caixa((.13, 1.72, .66), pintura, carro, (-2.32, 0, .89), r=.05)
    for s in (-1, 1): caixa((1.7, .14, .06), preto, carro, (-1.48, s * .8, 1.25), r=.02)
if TIPO == 'suv':  # bagageiro de teto
    for s in (-1, 1): caixa((1.7, .07, .07), preto, carro, (-.7, s * .62, 1.98), r=.025)
    caixa((3.6, 1.76, .16), preto, carro, (0, 0, .48), r=.04)
caixa((abs(tras) + frente - .6, 1.5, .1), preto, carro, ((frente + tras) / 2, 0, .4))
cil(.05, 2.9, mat('6b7280', .4, 1), carro, (-.2, .28, .34), (0, math.pi / 2, 0))
cil(.11, .5, mat('6b7280', .4, 1), carro, (-1.45, .28, .34), (0, math.pi / 2, 0), r=.04)
cil(.2, .2, preto, carro, (.95, 0, .33))
raio = 1.1 if TIPO in ('suv', 'picape') else 1.0
for x in (-1.32, 1.35):
    for s in (-1, 1):
        perfil([(x + .47 * raio * math.cos(a), .4 + .47 * raio * math.sin(a)) for a in (math.pi * i / 16 for i in range(17))], .06, preto, carro, .01, (0, s * .85, 0))
        toro(.27 * raio, .11 * raio, mat('121316', .9), carro, (x, s * .86, .38), (math.pi / 2, 0, 0))
        cil(.19 * raio, .13, mat('2a2f37', .4, 1), carro, (x, s * .86, .38), (math.pi / 2, 0, 0))
        toro(.175 * raio, .022, cromo, carro, (x, s * .935, .38), (math.pi / 2, 0, 0))
        for k in range(5):
            a = 2 * math.pi * k / 5
            caixa((.17, .03, .045), cromo, carro, (x + .085 * math.cos(a), s * .935, .38 + .085 * math.sin(a)), r=.012, rot=(0, -a, 0))
        cil(.05, .05, cromo, carro, (x, s * .945, .38), (math.pi / 2, 0, 0))
za = .86 if TIPO in ('suv', 'picape', 'van') else .76
for s in (-1, 1):
    caixa((.1, .42, .14), mat('fff6d8', .1, emis=.6), carro, (frente - .01, s * .55, za), r=.045)
    caixa((.1, .22, .22), mat('e0241c', .15, emis=.5), carro, (tras + .01, s * .68, za + .05), r=.045)
    caixa((.16, .2, .11), pintura, carro, (.9 if TIPO != 'van' else 1.62, s * .93, 1.14 if TIPO != 'van' else 1.45), r=.05)
    for x in (-.45, .35): caixa((.19, .03, .045), cromo, carro, (x, s * .862, .9), r=.015)
caixa((.09, .8, .2), preto, carro, (frente, 0, .57), r=.04)
caixa((.05, .42, .12), mat('eef1f5', .4), carro, (frente + .03, 0, .45), r=.012)

# ---------- mecânico ----------
azul, pele, escuro = mat('2257c9', .75), mat('e8ab82', .6), mat('22262e', .8)
def membro(comp, r1, r2, m, pai):
    cil(r1, comp, m, pai, (0, 0, -comp / 2), r=0, raio2=None) if r1 == r2 else cil(r2, comp, m, pai, (0, 0, -comp / 2), r=0, raio2=r1)
    esfera(r1, m, pai); esfera(r2, m, pai, (0, 0, -comp))

mec = vazio('mecanico')
quadril = vazio('quadril', mec, (0, 0, .9))
pernas, joelhos, bracos, cotovelos = [], [], [], []
for s in (-1, 1):
    p = vazio('perna', quadril, (s * .13, 0, 0)); membro(.43, .12, .1, azul, p); pernas.append(p)
    j = vazio('joelho', p, (0, 0, -.43)); membro(.4, .1, .085, azul, j); joelhos.append(j)
    caixa((.19, .31, .13), mat('5b3a22', .7), j, (0, -.07, -.43), r=.055)
tronco = vazio('tronco', quadril)
caixa((.46, .29, .56), azul, tronco, (0, 0, .29), r=.13)
caixa((.47, .3, .09), escuro, tronco, (0, 0, .04), r=.035)
caixa((.27, .03, .2), mat('1b47a6', .8), tronco, (0, -.15, .33), r=.012)
for s in (-1, 1): caixa((.06, .02, .24), mat('f2b01e', .6), tronco, (s * .13, -.152, .47), r=.008)
cabeca = vazio('cabeca', tronco, (0, 0, .62))
cil(.07, .1, pele, cabeca, (0, 0, -.02))
esfera(.19, pele, cabeca, (0, 0, .19), (1, .96, 1.05))
for s in (-1, 1):
    esfera(.026, mat('1b1b1f', .2), cabeca, (s * .065, -.178, .22))
    esfera(.045, pele, cabeca, (s * .188, 0, .18), (.5, .8, 1))
    caixa((.065, .02, .016), mat('4a2f1f', .9), cabeca, (s * .065, -.182, .265), r=.006)
esfera(.035, mat('dc9870', .6), cabeca, (0, -.19, .16))
caixa((.09, .015, .018), mat('8a3f35', .6), cabeca, (0, -.175, .085), r=.006)
esfera(.2, mat('e8412f', .65), cabeca, (0, .01, .285), (1.02, 1.02, .62))
caixa((.23, .17, .03), mat('e8412f', .65), cabeca, (0, -.2, .285), r=.014)
for s in (-1, 1):
    b = vazio('braco', tronco, (s * .29, 0, .49)); membro(.29, .095, .075, azul, b); bracos.append(b)
    c = vazio('cotovelo', b, (0, 0, -.29)); membro(.26, .072, .056, pele, c); cotovelos.append(c)
    esfera(.075, escuro, c, (0, 0, -.31), (1, .85, 1.15))
chave = vazio('chave', cotovelos[1], (0, 0, -.36))
caixa((.045, .03, .3), cromo, chave, (0, 0, -.09), r=.012)
toro(.055, .022, cromo, chave, (0, 0, -.27), (math.pi / 2, 0, 0))

# ---------- luz e câmera ----------
mundo = bpy.data.worlds.new('m'); cena.world = mundo; mundo.use_nodes = True
fundo = mundo.node_tree.nodes['Background']
fundo.inputs['Color'].default_value = lin('cfd8e6'); fundo.inputs['Strength'].default_value = .55
def area(loc, energia, tam, cor, alvo=(0, 0, 1.2)):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = energia; l.size = tam; l.color = cor
    o = novo('a', None, None) if False else bpy.data.objects.new('a', l); cena.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (Vector(alvo) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o
area((-4, -4.5, 5), 420, 2.5, (1, .95, .87))
area((5, -2.5, 3), 160, 3, (.82, .89, 1))
area((1, 2.4, 4.6), 220, 2, (1, .97, .92))
area((0, -.3, .25), 14, 1.6, (1, .95, .85), (0, 0, 2))
cam = bpy.data.cameras.new('c'); cam.lens = 58
co = bpy.data.objects.new('c', cam); cena.collection.objects.link(co); cena.camera = co
alvo, az, el, dist = Vector((0, 0, 1.82)), math.radians(33), math.radians(7), 11.0
co.location = alvo + Vector((dist * math.sin(az) * math.cos(el), -dist * math.cos(az) * math.cos(el), dist * math.sin(el)))
co.rotation_euler = (alvo - co.location).to_track_quat('-Z', 'Y').to_euler()

# ---------- animação ----------
ALTO = 2.0
def suave(a, b, t):
    u = max(0, min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u)
def mistura(a, b, u): return a + (b - a) * u

def pose(bra=(0, 0), cot=(0, 0), abre=(.08, .08), olha=0, giro=0, inclina=0):
    for i, s in enumerate((-1, 1)):
        bracos[i].rotation_euler = (bra[i], -s * abre[i], 0)
        cotovelos[i].rotation_euler = (cot[i], 0, 0)
    cabeca.rotation_euler = (olha, 0, giro)
    tronco.rotation_euler = (inclina, 0, 0)

def passos(f, forca):
    for i, s in enumerate((-1, 1)):
        a = math.sin(f * .55 + (0 if s < 0 else math.pi)) * forca
        pernas[i].rotation_euler = (a * .5, 0, 0)
        joelhos[i].rotation_euler = (max(0, -a) * .8, 0, 0)

def quadro(f):
    mostrar = CLIPE != 'livre'
    for o in [carro, mec]:
        for x in [o] + list(o.children_recursive): x.hide_render = not mostrar
    brilho = 0.0
    passos(0, 0); mec.rotation_euler = (0, 0, 0); quadril.location.z = .9
    if CLIPE == 'livre':
        carro_grupo.location.z = 0
    elif CLIPE == 'sobe':  # 56 quadros
        carro_grupo.location.z = ALTO * suave(2, 38, f)
        entra = suave(16, 46, f)
        mec.location = (mistura(3.6, .62, entra), -.72, 0)
        anda = 1 - suave(40, 47, f)
        mec.rotation_euler = (0, 0, mistura(0, -math.pi / 2, anda))
        passos(f, anda)
        if f < 16:
            for x in [mec] + list(mec.children_recursive): x.hide_render = True
        u = suave(44, 55, f)
        pose(bra=(mistura(0, -.55, u), mistura(0, -2.65, u)), cot=(mistura(-.15, -.9, u), mistura(-.15, -.35, u)), olha=mistura(0, -.38, u))
    elif CLIPE == 'servico':  # 72 quadros, em ciclo
        t = 2 * math.pi * f / 72
        carro_grupo.location.z = ALTO
        mec.location = (.62 + .13 * math.sin(t), -.72, 0)
        quadril.location.z = .9 + .012 * math.sin(t * 6)
        aperta = math.sin(t * 6)
        pose(bra=(-.55 + .08 * math.sin(t * 2), -2.65 + .13 * aperta), cot=(-.9 + .1 * math.cos(t * 2), -.35 - .22 * aperta),
             olha=-.38 + .05 * math.sin(t * 3), giro=.14 * math.sin(t), inclina=-.04)
        chave.rotation_euler = (0, 0, .5 * aperta)
    elif CLIPE == 'espera':  # 48 quadros, em ciclo
        t = 2 * math.pi * f / 48
        carro_grupo.location.z = ALTO
        mec.location = (1.5, -1.05, 0); mec.rotation_euler = (0, 0, .22)
        quadril.location.z = .9 + .008 * math.sin(t)
        pose(bra=(-.35, -.35), cot=(-1.75, -1.75), abre=(-.02, -.02), olha=.05 * math.sin(t * 2), giro=.35 * math.sin(t))
        pernas[1].rotation_euler = (-.12 * max(0, math.sin(t * 3)), 0, 0)
        chave.rotation_euler = (0, 0, 0)
        brilho = 6.0 if math.sin(t * 2) > 0 else .4
    luz_alerta.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = lin('ff9d00')
    luz_alerta.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = brilho

r = cena.render
r.engine = 'BLENDER_EEVEE'
r.resolution_x, r.resolution_y = 720, 620
r.image_settings.file_format = 'PNG'
cena.eevee.taa_render_samples = 32
for k, v in (('use_shadows', True), ('use_raytracing', True)):
    if hasattr(cena.eevee, k): setattr(cena.eevee, k, v)
cena.view_settings.view_transform = 'AgX'
try: cena.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass

TOTAL = {'livre': 1, 'sobe': 56, 'servico': 72, 'espera': 48}[CLIPE]
os.makedirs(SAIDA, exist_ok=True)
for f in ([SO] if SO is not None else range(TOTAL)):
    quadro(f)
    r.filepath = os.path.join(SAIDA, '%03d.png' % f)
    bpy.ops.render.render(write_still=True)
