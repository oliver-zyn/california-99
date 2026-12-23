"""Os carros do trânsito, todos inventados. Cada um sai em duas malhas: `<tipo>_pintura`, que o jogo tinge,
e `<tipo>_detalhe`, com as cores nos vértices. As rodas são uma malha só para todos."""
import bpy
import numpy as np

import malha as m
from lataria import Forma, barriga, cilindro_do_eixo, cortada, juntar

CORES = {
    "vidro": (.055, .065, .10), "preto": (.025, .025, .03), "escuro": (.05, .05, .06), "cinza": (.30, .30, .33), "cromo": (.80, .81, .85),
    "vermelho": (.80, .05, .03), "leitoso": (.93, .92, .84), "ambar": (.95, .50, .10), "branco": (.93, .93, .95), "couro": (.09, .08, .08),
    "azul": (.08, .16, .72), "madeira": (.42, .25, .12), "aluminio": (.66, .67, .70), "placa": (.80, .83, .90), "verde": (.10, .42, .40),
    "vidro_escuro": (.020, .024, .045),
}
# Quanto cada peça reflete. Vai no quarto canal da cor do vértice, e o jogo usa como máscara do reflexo.
BRILHO = {"cromo": 1, "aluminio": .6, "vidro_escuro": .62, "leitoso": .3, "vermelho": .3, "ambar": .2, "placa": .15, "branco": .15, "azul": .2}


def cabine(base, teto, y0, y1, colunas=(), curvo=.035, mat_teto="pintura", n=6):
    """Vidros em volta, colunas e teto. `base` e `teto`: (z de trás, z da frente, meia largura atrás, na frente)."""
    def contorno(q, folga=0.0):
        a, b, la, lb = q
        p = [(0, b + .06), (lb * .75, b + .035), (lb, b - .06), ((la + lb) / 2 * 1.015, (a + b) / 2), (la, a + .06), (la * .75, a - .02), (0, a - .035)]
        p = [(x * (1 + folga), z + np.sign(z - (a + b) / 2) * folga * .5) for x, z in p]
        return m.suave(p + [(-x, z) for x, z in p[-2:0:-1]], n // 2, True)
    c0, c1 = contorno(base), contorno(teto)
    linha = lambda c, y: [[x, y, z] for x, z in c]
    meio = c0 * .5 + c1 * .5 + (c1 - c0) * 0
    pecas = [m.grade([linha(c0, y0 - .05), linha(meio, (y0 + y1) / 2), linha(c1, y1)], "vidro", True, lisa=60)]
    centro = c1.mean(0)
    telha = [linha(contorno(teto, .015), y1 - .025), linha(contorno(teto, .02), y1 + .004)]
    for k, sobe in ((.93, .75), (.72, 1.15), (.38, 1.32)):
        telha.append(linha(centro + (c1 - centro) * k, y1 + curvo * sobe))
    pecas.append(m.grade(telha, mat_teto, True, (True, True), 60))
    for z0, z1, larga in colunas:
        x0 = np.interp(z0, *ordenado(c0)) + .004
        x1 = np.interp(z1, *ordenado(c1)) + .004
        for lado in (1, -1):
            pecas.append(m.tubo([(lado * x0, y0 - .06, z0), (lado * (x0 + x1) / 2 * 1.004, (y0 + y1) / 2, (z0 + z1) / 2), (lado * x1, y1, z1)],
                                m.retangulo(.03, larga, .01, 1), "pintura", cima=(lado, 0, 0)))
    return pecas


def ordenado(c):
    lado = c[c[:, 0] > 0]
    lado = lado[np.argsort(lado[:, 1])]
    return lado[:, 1], lado[:, 0]


def frente_e_traseira(f, y_farol=.62, y_lanterna=.68, meia=.62, grade=True, redondo=False, parachoque="cromo", y_para=.45, lanterna=(.40, .13)):
    pecas = []
    for z, s in ((f.ate, 1), (f.de, -1)):
        l = float(f.largura(z)) * .99
        caminho = [(x, y_para, z + s * (.055 - .07 * (x / l) ** 2)) for x in np.linspace(-l, l, 7)]
        caminho = [(-l - .03, y_para, z - s * .28), *caminho, (l + .03, y_para, z - s * .28)]
        pecas.append(m.tubo(caminho[::s], m.retangulo(.055, .12, .02, 1), parachoque))
        pecas.append(m.caixa(.40, .13, .02, 0, y_para - (.0 if s < 0 else .02), z + s * .085, "placa"))
    for lado in (1, -1):
        if redondo:
            pecas.append(m.torno([(0, .03), (.06, .024), (.085, .004), (.09, -.02)], "leitoso", 12).girar("y", -90).mover(lado * meia, y_farol, f.ate + .002))
        else:
            pecas.append(m.caixa(.30, .13, .05, lado * meia, y_farol, f.ate, "leitoso", .015, 1))
        pecas.append(m.caixa(*lanterna, .05, lado * (meia - .02), y_lanterna, f.de, "vermelho", .015, 1))
        pecas.append(m.caixa(min(.09, lanterna[0] * .4), lanterna[1] * .3, .054, lado * (meia - .02 - lanterna[0] * .28), y_lanterna, f.de, "leitoso"))
        pecas.append(m.caixa(.02, .025, .13, lado * (float(f.largura(-.3)) + .004), y_farol + .14, -.42, "cromo"))
        pecas.append(m.caixa(.13, .09, .07, lado * (float(f.largura(.6)) + .07), float(f.topo(.6)) + .07, .62, "pintura", .02, 1))
    if grade:
        pecas.append(m.caixa(meia * 2 - .34, .15, .04, 0, y_farol - .01, f.ate + .004, "escuro"))
        for k in range(3):
            pecas.append(m.caixa(meia * 2 - .36, .012, .05, 0, y_farol - .05 + k * .045, f.ate + .008, "cromo"))
    return pecas


def carro(nome, forma, eixos, raio=.33, bitola=1.54, pecas=(), vao=None, cortes=(), estacoes=30, divide=(1, 1, 2, 2, 2, 1, 2, 1, 1, 1, 1, 1, 1)):
    casca = forma.casca(estacoes, divide, 2)
    vao = vao or raio + .065
    rodas = [cilindro_do_eixo(z, raio + .02, vao, l * (bitola / 2 - .22), l * 1.6, 20) for z in eixos for l in (1, -1)]
    lata = cortada("lata", casca, [*rodas, *cortes], MATS)
    barriga(lata)
    return separar(nome, [lata, m.objeto("resto", list(pecas), MATS)], eixos, raio, bitola)


def separar(nome, objetos, eixos, raio, bitola):
    """Uma malha só com a tinta e outra com o resto, pintado por vértice."""
    ob = juntar(nome, objetos)
    me = ob.data
    nomes = [x.name for x in me.materials]
    pintura = [nomes[p.material_index] == "pintura" for p in me.polygons]
    saida = []
    for sufixo, quer in (("pintura", True), ("detalhe", False)):
        c = ob.copy()
        c.data = me.copy()
        bpy.context.scene.collection.objects.link(c)
        c.name = c.data.name = f"{nome}_{sufixo}"
        if not quer:
            cor = c.data.color_attributes.new("cor", "BYTE_COLOR", "CORNER")
            for p in c.data.polygons:
                nome_da_peca = nomes[p.material_index]
                k = (0, 0, 0) if nome_da_peca == "pintura" else CORES[nome_da_peca]
                for li in p.loop_indices:
                    cor.data[li].color_srgb = (*k, BRILHO.get(nome_da_peca, .05))
            c.data.color_attributes.active_color = cor
        apagar(c, [i for i, eh in enumerate(pintura) if eh != quer])
        c.data.materials.clear()
        c.data.materials.append(MATS["tinta"] if quer else MATS["cores"])
        while c.data.uv_layers:
            c.data.uv_layers.remove(c.data.uv_layers[0])
        saida.append(c)
    saida[0]["eixos"], saida[0]["raio"], saida[0]["bitola"] = list(eixos), raio, bitola
    bpy.data.objects.remove(ob)
    return saida


def apagar(ob, faces):
    import bmesh
    b = bmesh.new()
    b.from_mesh(ob.data)
    b.faces.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[b.faces[i] for i in faces], context="FACES")
    b.to_mesh(ob.data)
    b.free()


def faixas(f, zs, larguras=((.10, .27),), mat="branco"):
    """Listras de corrida coladas no capô e na tampa."""
    pecas = []
    for de, ate in zs:
        for a, b in larguras:
            z = np.linspace(de, ate, 10)
            linhas = [[(x, float(f.topo(k)) + .006 - .004 * (x / .5) ** 2, k) for x in (b, (a + b) / 2, a)] for k in z]
            pecas += m.dos_dois_lados(m.grade(linhas, mat))
    return pecas


def sedan(policia=False):
    f = Forma([(-2.45, .84), (-2.1, .90), (0, .93), (1.6, .91), (2.45, .83)], [(-2.45, .90), (-1.5, .955), (1.0, .94), (2.0, .87), (2.45, .80)],
              [(-2.45, .85), (-1.2, .88), (1, .87), (2.45, .75)], [(-2.45, .34), (-1.6, .22), (1.6, .22), (2.45, .28)], quadrada=.6)
    pecas = cabine((-1.62, .98, .80, .80), (-1.05, .22, .64, .64), .95, 1.385, ((-1.2, -.92, .20), (-.32, -.32, .07), (.80, .16, .05)))
    pecas += frente_e_traseira(f, lanterna=(.46, .14))
    if policia:
        pecas += [m.caixa(1.1, .05, .22, 0, 1.45, -.35, "aluminio"), m.caixa(.48, .12, .20, .29, 1.52, -.35, "vermelho", .03, 1), m.caixa(.48, .12, .20, -.29, 1.52, -.35, "azul", .03, 1)]
        pecas += m.dos_dois_lados(m.caixa(.012, .42, 1.62, .934, .60, .02, "branco"))
        pecas += [m.caixa(1.24, .012, 1.0, 0, 1.428, -.42, "branco")]
    return carro("policia" if policia else "sedan", f, (-1.42, 1.42), pecas=pecas)


def cupe():
    f = Forma([(-2.3, .82), (-1.4, .93), (-.3, .89), (1.4, .915), (2.3, .82)], [(-2.3, .87), (-1.4, .93), (.8, .93), (1.8, .875), (2.3, .79)],
              [(-2.3, .80), (-1.35, .885), (0, .81), (1.3, .83), (2.3, .73)], [(-2.3, .34), (-1.4, .22), (1.5, .22), (2.3, .28)])
    pecas = cabine((-1.95, .78, .70, .77), (-.72, .10, .60, .62), .925, 1.29, ((-1.25, -.55, .34), (.62, .05, .05)))
    pecas += frente_e_traseira(f, redondo=True, lanterna=(.42, .12)) + faixas(f, ((.95, 2.24), (-2.25, -1.98)))
    return carro("cupe", f, (-1.36, 1.38), pecas=pecas)


def esportivo():
    f = Forma([(-2.2, .78), (-1.3, .94), (-.2, .86), (1.25, .92), (1.9, .84), (2.2, .62)], [(-2.2, .82), (-1.5, .90), (.4, .82), (1.4, .74), (2.0, .60), (2.2, .52)],
              [(-2.2, .74), (-1.25, .86), (0, .72), (1.2, .76), (2.2, .47)], [(-2.2, .32), (-1.3, .18), (1.3, .17), (2.2, .22)], chanfro=.07)
    pecas = cabine((-1.65, .62, .62, .70), (-.55, -.12, .50, .53), .83, 1.13, ((-1.0, -.45, .30), (.42, -.10, .05)))
    pecas += faixas(f, ((.70, 2.12), (-2.15, -1.62))) + m.dos_dois_lados(
        m.caixa(.22, .10, .20, .62, .635, 1.86, "leitoso", .03, 1), m.torno([(0, .03), (.05, .025), (.07, 0)], "vermelho", 12).girar("y", 90).mover(.58, .66, -2.2),
        m.torno([(0, .03), (.05, .025), (.07, 0)], "vermelho", 12).girar("y", 90).mover(.40, .66, -2.2), m.caixa(.10, .08, .08, .90, .86, .42, "pintura", .03, 1))
    pecas += [m.caixa(.75, .13, .06, 0, .36, 2.17, "escuro", .02, 1), m.caixa(1.2, .16, .05, 0, .42, -2.19, "escuro", .02, 1), m.caixa(.40, .12, .02, 0, .58, -2.23, "placa")]
    return carro("esportivo", f, (-1.27, 1.27), .335, 1.58, pecas)


def perua():
    f = Forma([(-2.5, .86), (-1.5, .92), (0, .94), (1.6, .91), (2.5, .83)], [(-2.5, .95), (1.0, .95), (2.0, .88), (2.5, .80)],
              [(-2.5, .89), (1, .87), (2.5, .74)], [(-2.5, .32), (-1.6, .22), (1.6, .22), (2.5, .28)], quadrada=.7)
    pecas = cabine((-2.44, .95, .80, .80), (-2.22, .25, .68, .64), .95, 1.43, ((-2.32, -2.12, .12), (-1.45, -1.38, .08), (-.32, -.32, .07), (.80, .18, .05)))
    pecas += frente_e_traseira(f, lanterna=(.16, .26)) + m.dos_dois_lados(m.caixa(.012, .30, 2.0, .938, .62, .01, "madeira"), m.tubo([(.55, 1.50, -2.0), (.55, 1.50, 0)], m.circulo(.014, 5), "cromo"))
    return carro("perua", f, (-1.46, 1.45), pecas=pecas)


def picape():
    f = Forma([(-2.5, .92), (0, .95), (1.7, .93), (2.5, .86)], [(-2.5, 1.02), (.2, 1.03), (1.2, 1.06), (2.1, 1.0), (2.5, .90)],
              [(-2.5, .97), (1.2, .97), (2.5, .84)], [(-2.5, .46), (-1.5, .34), (1.6, .34), (2.5, .38)], quadrada=1)
    pecas = cabine((-.52, 1.12, .82, .82), (-.42, .42, .70, .69), 1.04, 1.68, ((-.48, -.40, .14), (.95, .36, .06)))
    pecas += frente_e_traseira(f, .78, .82, .70, redondo=True, y_para=.55, lanterna=(.13, .26))
    pecas += [m.caixa(1.5, .04, 1.7, 0, .72, -1.52, "cinza")]
    return carro("picape", f, (-1.5, 1.5), .37, 1.6, pecas, cortes=[m.caixa(1.56, .7, 1.78, 0, 1.08, -1.52, "cinza")])


def jipe():
    f = Forma([(-2.05, .90), (0, .92), (1.3, .91), (2.05, .86)], [(-2.05, 1.12), (.7, 1.12), (1.3, 1.08), (2.05, 1.0)],
              [(-2.05, 1.06), (.8, 1.05), (2.05, .94)], [(-2.05, .50), (-1.2, .40), (1.2, .40), (2.05, .44)], quadrada=1)
    pecas = cabine((-2.0, .75, .80, .80), (-1.88, .32, .73, .72), 1.12, 1.76, ((-1.93, -1.82, .12), (-.95, -.92, .10), (-.05, -.05, .08), (.62, .26, .06)))
    pecas += frente_e_traseira(f, .84, .88, .66, redondo=True, parachoque="escuro", y_para=.60, lanterna=(.12, .22))
    pecas += [m.torno([(.0, .10), (.30, .10), (.37, .06), (.37, -.08), (0, -.08)], "preto", 18).girar("y", 90).mover(.15, 1.05, -2.16)]
    pecas += [m.tubo([(x, 1.85, -1.7), (x, 1.85, .1)], m.circulo(.018, 5), "escuro") for x in (.55, -.55)] + [m.caixa(1.2, .03, .04, 0, 1.85, z, "escuro") for z in (-1.6, -.8, 0)]
    # Pranchas de surfe no teto.
    for x, c in ((.24, "branco"), (-.22, "ambar")):
        prancha = [[(x + l * np.cos(a), 1.90 + .035 * np.sin(a) + .05 * (z / 1.5) ** 4, z - .7) for a in np.linspace(0, 2 * np.pi, 8, endpoint=False)] for z, l in ((-1.35, .05), (-1.0, .17), (0, .24), (.8, .20), (1.3, .08), (1.5, .015))]
        pecas.append(m.grade(prancha[::-1], c, True, (True, True), 80))
    return carro("jipe", f, (-1.18, 1.2), .39, 1.58, pecas)


def compacto():
    f = Forma([(-1.9, .46), (-1.5, .62), (-.7, .70), (.5, .69), (1.2, .60), (1.75, .42)], [(-1.9, .62), (-1.6, .86), (-1.1, 1.02), (.55, 1.0), (1.1, .94), (1.5, .78), (1.75, .58)],
              [(-1.9, .56), (-1.2, .86), (.4, .86), (1.2, .78), (1.75, .52)], [(-1.9, .36), (-1.2, .26), (1.1, .26), (1.75, .36)], chanfro=.09)
    pecas = cabine((-1.42, .62, .56, .63), (-.62, .10, .47, .50), .98, 1.40, ((-1.0, -.55, .20), (-.12, -.14, .07), (.48, .05, .05)), curvo=.085)
    for z0, comp in ((-1.18, .52), (1.18, .54)):
        for lado in (1, -1):
            aneis = []
            for t in np.linspace(-1, 1, 9):
                r = np.sqrt(max(1 - t * t, .003))
                aneis.append([(lado * (.56 + .24 * np.cos(a) * (.45 + .55 * r)), .42 + .32 * np.sin(a) * r ** .8, z0 + t * comp) for a in np.linspace(-.35, np.pi - .5, 7)][::lado])
            pecas.append(m.grade(aneis[::-1], "pintura", lisa=80))
    for lado in (1, -1):
        pecas += [m.torno([(0, .03), (.06, .024), (.085, .0), (.09, -.10)], "leitoso", 14).girar("y", -90).girar("x", -12).mover(lado * .60, .66, 1.60),
                  m.caixa(.09, .16, .06, lado * .62, .62, -1.64, "vermelho", .025, 1), m.caixa(.13, .05, 1.35, lado * .72, .30, 0, "escuro", .02, 1)]
    for z, s in ((1.86, 1), (-2.0, -1)):
        pecas.append(m.tubo([(x, .42, z - s * .10 * (x / .7) ** 2) for x in np.linspace(-.72, .72, 7)][::s], m.retangulo(.05, .08, .02, 2), "cromo"))
        pecas.append(m.caixa(.36, .12, .02, 0, .54, z - s * .03, "placa"))
    return carro("compacto", f, (-1.18, 1.18), .31, 1.34, pecas, vao=.35, estacoes=26)


def onibus():
    f = Forma([(-5.8, 1.24), (5.8, 1.24)], [(-5.8, 3.12), (-5, 3.2), (5, 3.2), (5.8, 3.1)], [(-5.8, 3.02), (5.8, 3.0)], [(-5.8, .52), (-5, .45), (5, .45), (5.8, .5)],
              [(-5.8, 1.6), (5.8, 1.6)], chanfro=.12, quadrada=1)
    pecas = [m.caixa(2.505, .78, 10.2, 0, 2.28, -.3, "vidro"), m.caixa(2.30, 1.05, .06, 0, 2.22, 5.79, "vidro", .02, 1), m.caixa(2.30, .34, .05, 0, 2.90, 5.76, "escuro", .02, 1),
             m.caixa(1.9, .75, .05, 0, 2.35, -5.79, "vidro", .02, 1), m.caixa(2.52, .10, 11.0, 0, 1.55, 0, "azul"), m.caixa(2.52, .10, 11.0, 0, 1.38, 0, "vermelho"),
             m.caixa(2.2, .30, .10, 0, .66, 5.82, "aluminio", .03, 1), m.caixa(2.3, .30, .10, 0, .66, -5.82, "aluminio", .03, 1), m.caixa(1.4, .28, .05, 0, 1.18, 5.80, "escuro")]
    for k in range(9):
        pecas.append(m.caixa(2.52, .80, .07, 0, 2.28, -5.0 + k * 1.22, "aluminio"))
    for lado in (1, -1):
        pecas += [m.caixa(.42, .17, .05, lado * .92, 1.12, 5.81, "leitoso", .02, 1), m.caixa(.16, .40, .05, lado * 1.05, 1.25, -5.81, "vermelho", .02, 1),
                  m.caixa(.10, .42, .22, lado * 1.40, 2.45, 5.75, "escuro", .03, 1)]
    return carro("onibus", f, (-3.4, 3.7), .50, 2.24, pecas, estacoes=14)


def caminhao():
    f = Forma([(1.75, 1.10), (4.0, 1.10), (4.3, 1.05)], [(1.75, 2.45), (2.7, 2.5), (3.4, 2.42), (3.75, 1.75), (4.3, 1.55)], [(1.75, 2.35), (3.4, 2.3), (3.75, 1.65), (4.3, 1.45)],
              [(1.75, .6), (4.3, .55)], [(1.75, 1.3), (3.7, 1.25), (4.3, 1.1)], chanfro=.07, quadrada=1)
    pecas = [m.caixa(2.42, 2.25, 5.9, 0, 2.05, -1.33, "branco", .04, 1), m.caixa(1.0, .28, 7.4, 0, .75, -.6, "escuro"), m.caixa(2.44, .45, 5.0, 0, 2.35, -1.33, "ambar"),
             m.caixa(2.235, .62, .95, 0, 1.98, 2.78, "vidro"), m.caixa(1.95, .72, .05, 0, 2.03, 3.59, "vidro").girar("x", 0), m.caixa(1.3, .42, .05, 0, 1.12, 4.30, "escuro"),
             m.caixa(2.2, .22, .12, 0, .66, 4.33, "aluminio", .03, 1), m.caixa(2.3, .14, .10, 0, .72, -4.25, "aluminio", .02, 1)]
    for k in range(6):
        pecas.append(m.caixa(2.46, 2.2, .05, 0, 2.05, -4.1 + k * 1.1, "aluminio"))
    for lado in (1, -1):
        pecas += [m.caixa(.30, .18, .05, lado * .84, 1.12, 4.30, "leitoso", .02, 1), m.caixa(.26, .14, .05, lado * .9, .95, -4.27, "vermelho"), m.caixa(.08, .36, .20, lado * 1.28, 2.0, 3.6, "escuro", .02, 1),
                  m.caixa(.03, 2.1, .07, lado * .02, 2.05, -4.30, "cinza")]
    return carro("caminhao", f, (-2.9, 3.0), .48, 2.0, pecas, estacoes=16)


def roda_comum():
    """Raio 1 e largura 0,66, para caber em qualquer carro."""
    pecas = [m.torno([(.62, .32), (.90, .34), (.98, .27), (1, .15), (1, -.15), (.98, -.27), (.90, -.34), (.62, -.32)], "preto", 22, 40),
             m.torno([(0, .33), (.22, .31), (.28, .22), (.52, .20), (.60, .31), (.65, .33)], "cromo", 22, 30)]
    for k in range(5):
        pecas.append(m.caixa(.03, .13, .16, .225, .41, 0, "escuro").girar("x", k * 72))
    return pecas


def preparar(mats):
    """Os materiais que `separar` espera."""
    global MATS
    MATS = dict(mats)
    MATS["madeira"] = m.material("madeira", CORES["madeira"])
    MATS["verde"] = m.material("verde", CORES["verde"])
    MATS["vidro"] = m.material("vidro_escuro", CORES["vidro"], .1)
    MATS["tinta"] = m.material("tinta", (.62, .10, .08), .2)
    cores = MATS["cores"] = m.material("cores", (1, 1, 1), .4)
    nos, b = cores.node_tree, next(n for n in cores.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    atributo = nos.nodes.new("ShaderNodeVertexColor")
    atributo.layer_name = "cor"
    nos.links.new(atributo.outputs["Color"], b.inputs["Base Color"])


def montar(mats):
    preparar(mats)
    obs = []
    for f in (sedan, cupe, esportivo, perua, picape, jipe, compacto, onibus, caminhao):
        obs += f()
    obs += sedan(True)
    roda = m.objeto("roda", roda_comum(), MATS)
    return obs + separar("roda", [roda], (), 1, 0)[1:]
