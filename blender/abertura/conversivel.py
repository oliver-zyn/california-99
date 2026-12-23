"""O conversível comprido que passa embaixo da câmera na subida da abertura, com seis pessoas. Só o que se vê de cima.

    blender --background --factory-startup --python blender/abertura/conversivel.py -- <saida.glb> [previa.png]

Quem chama é o `gerar.mjs`, que deixa a malha leve. As pessoas são as da calçada, sentadas.
"""
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

RAIZ = Path(__file__).parents[2]
sys.path.insert(0, str(RAIZ / "blender" / "carro"))
import gerar  # noqa: E402
import malha as m  # noqa: E402
import transito as t  # noqa: E402
from lataria import Forma, barriga, cortada, prisma  # noqa: E402

DE, ATE = -4.1, 4.1
EIXOS = (-2.75, 2.85)
FORMA = Forma(
    largura=[(DE, .90), (-3.4, .985), (0, 1.0), (2.4, .985), (3.5, .95), (ATE, .84)],
    topo=[(DE, .92), (-3.2, .985), (-2.2, 1.0), (1.7, 1.0), (2.2, 1.0), (3.4, .93), (ATE, .84)],
    ombro=[(DE, .88), (-3.2, .93), (0, .91), (2.4, .92), (3.5, .86), (ATE, .78)],
    fundo=[(DE, .40), (-3.4, .15), (3.4, .15), (ATE, .32)], quadrada=.7)
CORES = {
    "creme": (.86, .79, .58), "creme_escuro": (.66, .58, .40), "carpete": (.21, .175, .14), "vinho": (.30, .035, .04), "marinho": (.035, .05, .22),
    "cinza_claro": (.60, .61, .64), "madeira": (.36, .19, .09),
}
BRILHO = {"marinho": .7, "cinza_claro": .1, "creme": .06}
# Cabine em planta: meia largura e onde ela começa e acaba.
MEIA, TRAS, FRENTE = .84, -2.28, 1.72


def almofada(pontos, larga, alta, y, mat="creme", fechado=False):
    """Encosto acolchoado que segue um caminho em planta."""
    return m.tubo([(x, y, z) for x, z in pontos], m.retangulo(larga, alta, min(larga, alta) * .46, 3), mat, fechado, lisa=80)


def gomos(x, y, z, largura, fundo, quantos, mat="creme"):
    """Assento em gomos, com o vinco escuro entre eles."""
    passo = largura / quantos
    return [m.caixa(passo * .95, .13, fundo, x + (k + .5) * passo - largura / 2, y, z, mat, .05, 3) for k in range(quantos)]


def lataria():
    casca = FORMA.casca(46, (2, 2, 2, 2, 3, 2, 2, 1, 1, 1, 1, 1, 1), 3)
    borda = m.suave([(MEIA - .10, TRAS), (MEIA, TRAS + .16), (MEIA, 0), (MEIA, FRENTE - .25), (MEIA - .08, FRENTE)], 4)
    contorno = np.concatenate([borda, borda[::-1] * [-1, 1]])[::-1]
    corte = prisma(contorno, contorno * [.97, .99], .18, 1.5, "vinho")
    aro = [(x, 1.004, z) for x, z in contorno]
    return casca, corte, m.tubo(aro, m.retangulo(.055, .035, .014, 2), "cromo", True)


def por_fora():
    pecas = []
    topo = lambda z: float(FORMA.topo(z))
    # Tampa do porta-malas cinza, capa da capota recolhida e frestas.
    linhas = lambda z0, z1, meia, sobe, n: [[(x, topo(z) + sobe - .008 * (x / meia) ** 2, z) for x in np.linspace(meia, -meia, 7)] for z in np.linspace(z0, z1, n)]
    pecas.append(m.grade(linhas(-3.86, -2.66, .66, .022, 8), "cinza_claro"))
    pecas.append(m.tubo([(.84, topo(-2.45) + .02, -2.42), (.5, topo(-2.45) + .05, -2.47), (0, topo(-2.45) + .06, -2.48), (-.5, topo(-2.45) + .05, -2.47), (-.84, topo(-2.45) + .02, -2.42)],
                        m.retangulo(.24, .12, .055, 3), "creme_escuro", lisa=80))
    # Vinco do capô, enfeite e entradas de ar.
    pecas.append(m.tubo([(0, topo(z) + .004, z) for z in np.linspace(2.35, 4.02, 9)], m.retangulo(.05, .022, .009, 2), "cromo"))
    for lado in (1, -1):
        pecas.append(m.tubo([(lado * (.70 - .05 * (z - 2.4)), topo(z) - .012, z) for z in np.linspace(2.3, 3.95, 8)], m.retangulo(.014, .012, .004, 1), "escuro"))
        pecas.append(m.caixa(.20, .02, .10, lado * .36, topo(2.3) + .004, 2.32, "escuro", .008, 1))
        # Friso, rabo de peixe, lanterna, farol e espelho.
        pecas.append(m.tubo([(lado * (float(FORMA.largura(z)) + .006), .74, z) for z in np.linspace(-3.9, 3.7, 14)], m.retangulo(.03, .05, .01, 1), "cromo"))
        pecas.append(m.grade([[(lado * (.90 + w * k), topo(z) - .03 + h * k, z) for w, h in ((-.075, 0), (-.03, .13), (.03, .13), (.075, -.01))][::lado] for z, k in ((-4.12, 1), (-3.7, .95), (-3.1, .6), (-2.5, .12))], "branco", True, (True, True), 50))
        pecas.append(m.caixa(.10, .15, .07, lado * .90, .90, -4.13, "vermelho", .03, 2))
        pecas.append(m.torno([(0, .05), (.07, .04), (.10, .01), (.11, -.05)], "leitoso", 14).girar("y", -90).mover(lado * .64, .70, 4.06))
        pecas.append(m.tubo([(lado * .93, .96, 1.62), (lado * 1.08, 1.05, 1.60)], m.circulo(.014, 6), "cromo"))
        pecas.append(m.caixa(.17, .10, .07, lado * 1.12, 1.08, 1.60, "cromo", .03, 2))
    for z, s in ((ATE, 1), (DE, -1)):
        l = float(FORMA.largura(z)) + .03
        caminho = [(x, .50, z + s * (.10 - .12 * (x / l) ** 2)) for x in np.linspace(-l, l, 9)]
        pecas.append(m.tubo([(-l - .06, .50, z - s * .4), *caminho, (l + .06, .50, z - s * .4)][::s], m.retangulo(.10, .15, .04, 2), "cromo"))
    # Para-brisa inclinado e curvo, com moldura.
    arco = lambda y, z, meia, curva: [(x, y, z - curva * (x / meia) ** 2) for x in np.linspace(meia, -meia, 11)]
    base, alto = arco(1.0, 2.28, .88, .30), arco(1.40, 1.66, .76, .16)
    pecas.append(m.grade([base, alto], "marinho", lisa=80))
    pecas.append(m.grade([[(x, y - .012, z - .012) for x, y, z in alto], [(x, y - .012, z - .012) for x, y, z in base]], "marinho", lisa=80))
    pecas.append(m.tubo([base[0], *alto, base[-1]], m.retangulo(.035, .035, .012, 2), "cromo", cima=(0, 0, 1)))
    return pecas


def por_dentro():
    pecas = [m.caixa(1.62, .02, 3.95, 0, .19, -.28, "carpete")]
    # Painel, volante e console.
    pecas += [m.caixa(1.60, .22, .30, 0, .86, 1.60, "vinho", .07, 3), m.caixa(1.5, .03, .10, 0, .965, 1.50, "madeira", .01, 1)]
    aro = np.linspace(0, 2 * np.pi, 22, endpoint=False)
    pecas.append(m.tubo(np.stack([np.cos(aro) * .19, np.sin(aro) * .19, 0 * aro], 1), m.circulo(.017, 6), "branco", True, (0, 0, 1), 80).girar("x", 34).mover(.40, 1.03, 1.21))
    # Banco da frente inteiro.
    pecas += gomos(0, .56, .78, 1.52, .52, 6) + [almofada([(.77, .43), (.4, .42), (0, .415), (-.4, .42), (-.77, .43)], .17, .62, .86)]
    # Sofá em L: atrás do banco da frente e pelo lado esquerdo, com um braço redondo.
    pecas += gomos(-.10, .52, .02, 1.30, .46, 4)
    pecas += [m.caixa(.46, .13, .36, .56, .52, -.42 - k * .38, "creme", .05, 3) for k in range(3)]
    fundo = m.suave([(-.74, .24), (.0, .27), (.56, .26), (.76, .10), (.79, -.30), (.79, -1.34)], 4)
    pecas.append(almofada(fundo[::-1], .15, .56, .78))
    # Banco de trás e as beiras.
    pecas += gomos(0, .55, -1.86, 1.52, .50, 6) + [almofada([(.77, -2.15), (.4, -2.17), (0, -2.18), (-.4, -2.17), (-.77, -2.15)], .18, .60, .84)]
    # A caixa embaixo de cada assento.
    pecas += [m.caixa(l, .34, c, x, .34, z, "creme_escuro", .04, 2) for l, c, x, z in ((1.5, .48, 0, .78), (1.28, .40, -.10, .02), (.42, 1.12, .56, -.80), (1.5, .46, 0, -1.88))]
    # Bar de madeira no lado direito, com copos sem marca.
    pecas += [m.caixa(.22, .36, .95, -.70, .52, -.95, "vinho", .03, 2), m.caixa(.25, .025, .99, -.70, .71, -.95, "madeira", .01, 1)]
    for z, c in ((-.70, "vermelho"), (-.88, "branco"), (-1.2, "ambar")):
        pecas.append(m.torno([(0, .11), (.030, .11), (.034, 0)], c, 10).girar("z", 90).mover(-.70, .72, z))
    return pecas


# ---------------------------------------------------------------- gente

def girar_osso(arm, nome, eixo, graus):
    """Gira o osso e os filhos em torno de um eixo do mundo do personagem (X esquerda, Y cima, Z frente)."""
    osso = arm.pose.bones[nome]
    cabeca = arm.matrix_world @ osso.head
    e = {"x": (1, 0, 0), "y": (0, 0, 1), "z": (0, -1, 0)}[eixo]
    giro = Matrix.Translation(cabeca) @ Matrix.Rotation(np.radians(graus), 4, Vector(e)) @ Matrix.Translation(-cabeca)
    osso.matrix = arm.matrix_world.inverted() @ giro @ arm.matrix_world @ osso.matrix
    bpy.context.view_layer.update()


def importar(caminho):
    antes = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(caminho))
    return [o for o in bpy.data.objects if o not in antes]


def pose_de(objetos, clipe):
    """O giro de cada osso no primeiro quadro de um clipe. O arquivo de animações não tem malha, e o Blender traz cada osso como objeto solto."""
    acao = next(a for a in bpy.data.actions if a.name.split(".")[0] == clipe)
    donos = {s.name_display: s for s in acao.slots}
    for o in objetos:
        if o.name in donos:
            dados = o.animation_data or o.animation_data_create()
            for trilha in list(dados.nla_tracks):
                dados.nla_tracks.remove(trilha)
            dados.action, dados.action_slot = acao, donos[o.name]
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    return {o.name: o.matrix_world.to_quaternion() for o in objetos}


def posar(arm, pose):
    """Em repouso os ossos do jogo não têm giro nenhum: o giro da pose vai por cima do repouso de cada um."""
    for b in sorted(arm.pose.bones, key=lambda b: len(b.parent_recursive)):
        if b.name in pose:
            m4 = (pose[b.name] @ b.bone.matrix_local.to_quaternion()).to_matrix().to_4x4()
            m4.translation = b.matrix.translation
            b.matrix = m4
            bpy.context.view_layer.update()


def pessoa(arquivo, pose, lugar, giro, tintas, ajustes=(), careca=False, quanto=.26):
    """Uma pessoa da calçada na pose dada, com o quadril em `lugar` e a cor da roupa em cada vértice."""
    obs = importar(RAIZ / "public" / "modelos" / "calcada" / "gente" / f"{arquivo}.glb")
    arm = next(o for o in obs if o.type == "ARMATURE")
    posar(arm, pose)
    for osso, eixo, graus in ajustes:
        girar_osso(arm, osso, eixo, graus)
    quadril = m.do_blender([arm.matrix_world @ arm.pose.bones["quadril"].head])[0]
    pecas = []
    for o in [o for o in obs if o.type == "MESH" and o.data.materials]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        me.transform(o.matrix_world)
        pintar(me, o.data.materials[0], tintas, None if careca else np.array(arm.matrix_world @ arm.pose.bones["cabeca"].head))
        c = bpy.data.objects.new(f"gente_{arquivo}", me)
        bpy.context.scene.collection.objects.link(c)
        mod = c.modifiers.new("leve", "DECIMATE")
        mod.ratio = quanto
        leve = bpy.data.meshes.new_from_object(c.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        c.modifiers.clear()
        c.data = leve
        co = np.empty(len(leve.vertices) * 3, "f4")
        leve.vertices.foreach_get("co", co)
        v = m.do_blender(co.reshape(-1, 3)) - quadril
        a = np.radians(giro)
        v = np.stack([v[:, 0] * np.cos(a) + v[:, 2] * np.sin(a), v[:, 1], v[:, 2] * np.cos(a) - v[:, 0] * np.sin(a)], 1) + lugar
        leve.vertices.foreach_set("co", m.para_blender(v).astype("f4").ravel())
        leve.materials.clear()
        leve.materials.append(t.MATS["cores"])
        leve.polygons.foreach_set("use_smooth", [True] * len(leve.polygons))
        leve.update()
        pecas.append(c)
    for o in obs:
        bpy.data.objects.remove(o)
    return pecas


def linear(c):
    c = np.asarray(c, float)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def pintar(me, material, tintas, cabeca):
    """
    Uma cor só por vértice, como o jogo faria: a textura vezes a tinta da blusa, da calça e do cabelo.
    O vermelho, o verde e o azul do vértice dizem onde cada tinta pega.
    """
    no = next(n for n in material.node_tree.nodes if n.type == "TEX_IMAGE")
    l, a = no.image.size
    px = np.empty(l * a * 4, "f4")
    no.image.pixels.foreach_get(px)
    px = px.reshape(a, l, 4)[..., :3]
    uv = np.empty(len(me.loops) * 2, "f4")
    me.uv_layers[0].uv.foreach_get("vector", uv)
    uv = uv.reshape(-1, 2) % 1
    cor = px[np.minimum((uv[:, 1] * a).astype(int), a - 1), np.minimum((uv[:, 0] * l).astype(int), l - 1)].astype(float)
    marca = me.color_attributes[0]
    dados = np.empty(len(marca.data) * 4, "f4")
    marca.data.foreach_get("color", dados)
    dados = (dados.reshape(-1, 4)[:, :3] > .5).astype(float)
    if cabeca is not None:
        # A cabeça simplificada fura o cabelo no alto, bem onde a câmera olha: ali tudo é cabelo.
        idx = np.empty(len(me.loops), "i4")
        me.loops.foreach_get("vertex_index", idx)
        co = np.array([v.co for v in me.vertices])[idx]
        perto = np.hypot(*(co - cabeca)[:, :2].T) < .16
        pele = dados.prod(1) > .5
        dados[pele & perto & (co[:, 2] > co[perto, 2].max() - .075)] = (0, 0, 1)
    # Branco é pele, e não se tinge.
    dados *= 1 - dados.prod(1, keepdims=True)
    if marca.domain == "POINT":
        idx = np.empty(len(me.loops), "i4")
        me.loops.foreach_get("vertex_index", idx)
        dados = dados[idx]
    for k, tinta in enumerate(tintas):
        rgb = np.array([int(tinta[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        cor *= 1 + (rgb - 1) * dados[:, k:k + 1]
    while me.color_attributes:
        me.color_attributes.remove(me.color_attributes[0])
    novo = me.color_attributes.new("cor", "BYTE_COLOR", "CORNER")
    novo.data.foreach_set("color", np.column_stack([linear(cor), np.full(len(cor), .05)]).astype("f4").ravel())
    me.color_attributes.active_color = novo
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])


COLO = [(f"braco_{l}", "x", 34) for l in "ED"] + [(f"antebraco_{l}", "x", 4) for l in "ED"]


def turma(pose):
    """Dois na frente, um no sofá e três atrás, vestidos para passear. Tintas: blusa, calça e cabelo."""
    y = .70
    return [
        *pessoa("rapaz", pose, (.40, y, .74), 0, ("#e8e6dc", "#2b3a5c", "#3a2416")),
        *pessoa("moca_jeans", pose, (-.42, y, .74), 14, ("#d8742a", "#31456e", "#7a3d18"), [*COLO, ("cabeca", "y", 24)]),
        *pessoa("turista", pose, (.52, y - .04, -.78), -90, ("#f0c23c", "#8c8a62", "#4a3626"), [*COLO, ("cabeca", "y", 20)], careca=True),
        *pessoa("skatista", pose, (.47, y, -1.92), -8, ("#2c6a8c", "#24262c", "#171214"), [*COLO, ("cabeca", "y", -25)]),
        *pessoa("moca_mochila", pose, (0, y, -1.88), 0, ("#c8323a", "#8a9ab8", "#c89a4a"), [*COLO, ("braco_D", "x", -125), ("antebraco_D", "x", -30)]),
        *pessoa("senhor", pose, (-.48, y, -1.92), 8, ("#7a8f6a", "#b09a72", "#8a8a88"), [*COLO, ("cabeca", "y", 28)]),
    ]


def montar():
    gerar.limpar()
    mats = gerar.materiais()
    for nome, cor in CORES.items():
        if nome not in ("madeira", *mats):
            mats[nome] = m.material(nome, cor)
    t.CORES.update(CORES)
    t.BRILHO.update(BRILHO)
    t.preparar(mats)
    casca, corte, aro = lataria()
    lata = cortada("lata", casca, [corte], t.MATS)
    barriga(lata)
    resto = m.objeto("resto", [aro, *por_fora(), *por_dentro()], t.MATS)
    pintura, detalhe = t.separar("conversivel", [lata, resto], EIXOS, .34, 1.64)
    animacoes = importar(RAIZ / "public" / "modelos" / "personagens" / "animacoes.glb")
    gente = turma(pose_de(animacoes, "dirigir"))
    for o in animacoes:
        bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in [detalhe, *gente]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = detalhe
    bpy.ops.object.join()
    return [pintura, detalhe]


if __name__ == "__main__":
    saida, *previa = sys.argv[sys.argv.index("--") + 1:]
    obs = montar()
    print({o.name: gerar.triangulos(o) for o in obs})
    m.exportar(saida)
    if previa:
        cena = bpy.context.scene
        sol = bpy.data.objects.new("sol", bpy.data.lights.new("sol", "SUN"))
        sol.data.energy, sol.rotation_euler = 3.6, (.45, .25, .6)
        mundo = bpy.data.worlds.new("mundo")
        next(n for n in mundo.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (.4, .42, .5, 1)
        cena.world = mundo
        camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
        for o in (sol, camera):
            cena.collection.objects.link(o)
        cena.camera, camera.data.lens = camera, 40
        cena.render.engine, cena.view_settings.view_transform = "BLENDER_EEVEE", "Standard"
        cena.render.resolution_x, cena.render.resolution_y = 1500, 800
        bpy.data.materials["tinta"].node_tree.nodes["Principled BSDF"].inputs[0].default_value = (.85, .85, .83, 1)
        for i, (de, para) in enumerate((((0, 9.5, 0), (0, 0, 0)), ((0, 4.2, -.6), (0, .7, -.6)), ((3.2, 3.2, -4.6), (0, .7, -.5)))):
            d, p = (Vector(m.para_blender([x])[0]) for x in (de, para))
            camera.location = d
            camera.rotation_euler = (p - d).to_track_quat("-Z", "X" if i < 2 else "Y").to_euler()
            cena.render.filepath = previa[0].replace(".png", f"{i}.png")
            bpy.ops.render.render(write_still=True)
