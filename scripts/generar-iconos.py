# Genera todos los íconos de la app a partir de recursos/logo-original.jpg (el gato
# con anteojos sobre fondo turquesa-azul, en un cuadrado redondeado con esquinas blancas).
#
#   python scripts/generar-iconos.py [--revisar]
#
# Qué hace:
#  1. Separa el gato del fondo por color (el fondo es turquesa/azul; el gato,
#     naranja/blanco con contorno marrón y anteojos azul oscuro).
#  2. Ajusta el degradé del fondo con un polinomio, para poder rehacerlo liso y
#     extenderlo más allá del cuadrado original (íconos adaptativos y splash).
#  3. Escribe: íconos de Android (adaptativo: fondo + gato; y los clásicos
#     cuadrado y redondo), splash de Android, favicon y el logo para la app.
# Con --revisar deja además en recursos/ unas vistas previas para mirar el recorte.
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
ORIGEN = RAIZ / "recursos" / "logo-original.jpg"
RES = RAIZ / "frontend" / "android" / "app" / "src" / "main" / "res"
SRC = RAIZ / "frontend" / "src"
REVISAR = "--revisar" in sys.argv

im = Image.open(ORIGEN).convert("RGB")
N = im.size[0]
px = np.asarray(im).astype(np.float32)
R, G, B = px[..., 0], px[..., 1], px[..., 2]

def propagar(semilla, permitido):
    """Todo lo de `permitido` conectado con `semilla` (relleno por dilatación, sin scipy)."""
    semilla = semilla & permitido
    while True:
        d = semilla.copy()
        d[1:, :] |= semilla[:-1, :]
        d[:-1, :] |= semilla[1:, :]
        d[:, 1:] |= semilla[:, :-1]
        d[:, :-1] |= semilla[:, 1:]
        d &= permitido
        if d.sum() == semilla.sum():
            return semilla
        semilla = d


def dilatar(mascara, pasos):
    for _ in range(pasos):
        d = mascara.copy()
        d[1:, :] |= mascara[:-1, :]
        d[:-1, :] |= mascara[1:, :]
        d[:, 1:] |= mascara[:, :-1]
        d[:, :-1] |= mascara[:, 1:]
        mascara = d
    return mascara


# ---- 1. Qué es fondo ----------------------------------------------------------
# Afuera del cuadrado redondeado: el blanco conectado con las esquinas de la imagen
# (no el blanco del pecho o de las orejas, que también está cerca de las esquinas).
ys, xs = np.mgrid[0:N, 0:N]
blanco = px.min(axis=2) > 232
esquinas = np.zeros_like(blanco)
esquinas[[0, 0, -1, -1], [0, -1, 0, -1]] = True
afuera = propagar(esquinas, blanco)
# El borde del cuadrado redondeado tiene un filete oscuro: no es parte del gato.
borde = dilatar(afuera, 16) & ~afuera

# "Azulado": el fondo tiene B y G bastante por encima de R. El contorno marrón,
# el naranja, el blanco y el azul oscuro de los anteojos no cumplen.
azulado = np.minimum(B - R, G - R)
alfa = 1.0 - np.clip((azulado - 22.0) / (62.0 - 22.0), 0.0, 1.0)  # 1 = gato, 0 = fondo

# Solo cuenta como fondo lo que está conectado con el borde del dibujo (así no se
# borran reflejos o brillos azulados dentro del gato). Propagación por dilatación.
fondo_duro = (alfa < 0.5) & ~afuera
conectado = propagar(afuera | borde, fondo_duro | afuera | borde)
# Islas "azuladas" no conectadas: son parte del gato.
alfa = np.where(fondo_duro & ~conectado, 1.0, alfa)
alfa = np.where(afuera | borde, 0.0, alfa)

# ---- 2. Degradé del fondo -------------------------------------------------------
puro = (alfa < 0.02) & ~afuera & ~borde
idx = np.flatnonzero(puro)[:: 37]  # muestra
u = (xs.ravel()[idx] / N) * 2 - 1
v = (ys.ravel()[idx] / N) * 2 - 1


def base(uu, vv):
    return np.stack([np.ones_like(uu), uu, vv, uu * uu, uu * vv, vv * vv, uu ** 3, uu * uu * vv, uu * vv * vv, vv ** 3], axis=-1)


A = base(u, v)
coef = [np.linalg.lstsq(A, px[..., c].ravel()[idx], rcond=None)[0] for c in range(3)]


def fondo(ancho, alto, x0, y0, x1, y1):
    """Degradé en un lienzo de ancho×alto que cubre [x0,x1]×[y0,y1] en coordenadas del original.
    Fuera del cuadrado original se repite el color del borde (sin extrapolar el polinomio)."""
    gx = np.linspace(x0, x1, ancho)
    gy = np.linspace(y0, y1, alto)
    uu, vv = np.meshgrid(np.clip(gx, 0, N) / N * 2 - 1, np.clip(gy, 0, N) / N * 2 - 1)
    b = base(uu, vv)
    rgb = np.stack([b @ c for c in coef], axis=-1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")


# Descontaminar los bordes semitransparentes: sacarles el turquesa del fondo.
bg_full = np.asarray(fondo(N, N, 0, 0, N, N)).astype(np.float32)
a = alfa[..., None]
color = np.where(a > 0.02, (px - (1 - a) * bg_full) / np.maximum(a, 0.02), px)
gato = np.dstack([np.clip(color, 0, 255), alfa * 255]).astype(np.uint8)
GATO = Image.fromarray(gato, "RGBA")
# Original con esquinas transparentes (el cuadrado redondeado tal cual).
redondeado = np.dstack([px, np.where(afuera, 0, 255)]).astype(np.uint8)
REDONDEADO = Image.fromarray(redondeado, "RGBA").filter(ImageFilter.SMOOTH)

if REVISAR:
    prueba = Image.new("RGBA", GATO.size, (255, 0, 255, 255))
    prueba.alpha_composite(GATO)
    prueba.convert("RGB").resize((800, 800), Image.LANCZOS).save(RAIZ / "recursos" / "revisar-recorte.png")
    fondo(800, 800, 0, 0, N, N).save(RAIZ / "recursos" / "revisar-fondo.png")

# ---- 3. Salidas ----------------------------------------------------------------
# Ícono adaptativo (108 dp): el gato ocupa 86 dp, apoyado abajo y centrado; así
# las orejas quedan dentro de la zona que muestran todas las máscaras (círculo,
# gota, cuadrado redondeado). El fondo es el mismo degradé, extendido.
ESCALA = 86 / 108
DESDE_X = -(108 - 86) / 2 / 86 * N  # coordenada del original en el borde izquierdo del lienzo
DESDE_Y = -(108 - 86) / 86 * N
HASTA = DESDE_X + 108 / 86 * N


def lienzo_adaptativo(lado, con_fondo):
    lienzo = fondo(lado, lado, DESDE_X, DESDE_Y, HASTA, DESDE_Y + 108 / 86 * N).convert("RGBA") if con_fondo else Image.new("RGBA", (lado, lado))
    tam = round(lado * ESCALA)
    g = GATO.resize((tam, tam), Image.LANCZOS)
    lienzo.alpha_composite(g, ((lado - tam) // 2, lado - tam))
    return lienzo


def recortar_visible(lienzo):
    """La parte que muestran los lanzadores: los 72 dp del centro."""
    lado = lienzo.size[0]
    m = round(lado * 18 / 108)
    return lienzo.crop((m, m, lado - m, lado - m))


def con_mascara(imagen, forma, margen=0.04):
    lado = imagen.size[0]
    grande = lado * 4
    mascara = Image.new("L", (grande, grande), 0)
    d = ImageDraw.Draw(mascara)
    m = round(grande * margen)
    if forma == "circulo":
        d.ellipse((m, m, grande - m, grande - m), fill=255)
    else:
        d.rounded_rectangle((m, m, grande - m, grande - m), radius=round((grande - 2 * m) * 0.22), fill=255)
    mascara = mascara.resize((lado, lado), Image.LANCZOS)
    salida = imagen.copy()
    salida.putalpha(mascara)
    return salida


DENSIDADES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for nombre, f in DENSIDADES.items():
    carpeta = RES / f"mipmap-{nombre}"
    capa = round(108 * f)
    lienzo_adaptativo(capa, con_fondo=False).save(carpeta / "ic_launcher_foreground.png")
    fondo(capa, capa, DESDE_X, DESDE_Y, HASTA, DESDE_Y + 108 / 86 * N).save(carpeta / "ic_launcher_background.png")
    clasico = round(48 * f)
    visible = recortar_visible(lienzo_adaptativo(capa * 2, con_fondo=True)).resize((clasico, clasico), Image.LANCZOS)
    con_mascara(visible, "cuadrado").save(carpeta / "ic_launcher.png")
    con_mascara(visible, "circulo").save(carpeta / "ic_launcher_round.png")

adaptativo = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
"""
for archivo in ("ic_launcher.xml", "ic_launcher_round.xml"):
    (RES / "mipmap-anydpi-v26" / archivo).write_text(adaptativo, encoding="utf-8")

# Splash: degradé vertical liso con los colores del logo y el ícono entero al centro.
# (Estirar el degradé original a pantalla completa deja bandas: no se usa acá.)
def color_en(x, y):
    b = base(np.array([x / N * 2 - 1]), np.array([y / N * 2 - 1]))
    return np.array([(b @ c).item() for c in coef])


ARRIBA, ABAJO = color_en(N / 2, N * 0.12), color_en(N * 0.1, N * 0.9)
# Color liso del logo (mitad del degradé): fondo del splash de Android 12+, que
# muestra el ícono adaptativo sobre un color (ver windowSplashScreenBackground).
medio = np.clip((ARRIBA + ABAJO) / 2, 0, 255).astype(int)
(RES / "values" / "ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
    f'    <color name="ic_launcher_background">#{medio[0]:02X}{medio[1]:02X}{medio[2]:02X}</color>\n'
    "</resources>\n",
    encoding="utf-8",
)
SOMBRA = REDONDEADO.split()[3].filter(ImageFilter.GaussianBlur(N / 40))
for carpeta in sorted(RES.glob("drawable*")):
    archivo = carpeta / "splash.png"
    if not archivo.exists():
        continue
    ancho, alto = Image.open(archivo).size
    t = np.linspace(0, 1, alto)[:, None, None]
    degrade = (ARRIBA * (1 - t) + ABAJO * t) * np.ones((1, ancho, 1))
    splash = Image.fromarray(np.clip(degrade, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    tam = round(min(ancho, alto) * 0.42)
    x, y = (ancho - tam) // 2, (alto - tam) // 2
    sombra = Image.new("RGBA", (tam, tam), (0, 20, 40, 0))
    sombra.putalpha(SOMBRA.resize((tam, tam), Image.LANCZOS).point(lambda a: a * 0.45))
    splash.alpha_composite(sombra, (x, y + tam // 30))
    splash.alpha_composite(REDONDEADO.resize((tam, tam), Image.LANCZOS), (x, y))
    splash.convert("RGB").save(archivo)

# Web: favicon y logo para las pantallas de bienvenida.
favicon = REDONDEADO.resize((256, 256), Image.LANCZOS)
favicon.save(SRC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
(SRC / "assets").mkdir(exist_ok=True)
REDONDEADO.resize((384, 384), Image.LANCZOS).save(SRC / "assets" / "logo.png", optimize=True)
REDONDEADO.resize((192, 192), Image.LANCZOS).save(SRC / "assets" / "icono-192.png", optimize=True)

print("Listo: íconos de Android (5 densidades), splash, favicon y logo.")
