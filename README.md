# WebAR Character Placement

Aplicación web de realidad aumentada que coloca un **personaje 3D animado**
en el espacio real, frente a la cámara del teléfono, y deja al usuario
moverlo, escalarlo, orientarlo y cambiar su animación. Corre en el navegador,
sin instalar una app. Está construida con el motor de 8th Wall (ECS) y
TypeScript.

Versión 1.0.0 · Semillero de investigación Gamedev · 2026

## Qué hace

- **Aparición automática:** unos 20 frames después de iniciar, el personaje
  aparece en el suelo a 1,5 m frente a la cámara, mirando al usuario (o hacia
  la orientación del selector).
- **Arrastrar con un dedo:** mueve el personaje sobre el plano del suelo
  (hasta 30 m). Si el rayo no toca el suelo, lo desplaza según el movimiento
  del dedo. Un toque que empieza sobre la interfaz no lo mueve.
- **Pellizcar con dos dedos:** escala uniforme entre 0,05× y 5×.
- **Joystick** (abajo a la derecha): lo mueve a 1,1 m/s con la palanca al
  máximo, relativo a hacia dónde mira la cámara.
- **"Mirando hacia"** (arriba a la derecha): 8 orientaciones relativas al
  usuario.
- **Next** (arriba a la izquierda): siguiente animación, en ciclo, con un
  fundido de 0,4 s.

El personaje incluido (`src/assets/character.glb`) trae 6 animaciones:
Idle, Jumping, Squat, Strech, Stretch y Stretch.001.

## Requisitos

- Teléfono con cámara y sensores de movimiento (Chrome en Android o Safari en
  iOS). En escritorio se ve en 3D, sin AR.
- **HTTPS** o `localhost` para acceder a la cámara.
- Para compilar: Node.js 22.12+.

## Ejecución con Docker

```bash
cp .env.example .env
docker compose up --build -d
curl http://localhost:8000/health     # OK
```

Abre `http://localhost:8000`. Para probar desde el teléfono, publica el
contenedor detrás de HTTPS (proxy inverso o túnel) o despliega `dist/` en un
hosting estático con HTTPS.

## Ejecución sin Docker

```bash
npm ci
npm run serve      # desarrollo, con recarga en caliente
npm run build      # producción, en dist/
```

## Personalización

| Qué | Dónde |
|---|---|
| Modelo del personaje | Reemplaza `src/assets/character.glb` o cambia la ruta del objeto `Character` en `src/.expanse.json` |
| Animaciones y su orden | `ANIMATION_CLIPS` en `src/config.ts` (deben existir en el `.glb`; la escena empieza en la primera) |
| Fundido entre animaciones | `ANIMATION_CROSSFADE` en `src/config.ts` |
| Escala inicial y posición | Objeto `Character` en `src/.expanse.json` |
| Límites de escala y velocidad del joystick | `src/lib/character-math.js` |
| Color de acento y textos de la interfaz | `src/index.html` (`--ui-accent` y el HTML de los controles) |

## Pruebas

```bash
npm ci
npm test     # 12 pruebas: escala, orientación, joystick, ciclo de animaciones, escena y modelo
```

La experiencia AR completa se prueba en un teléfono real.

## Estructura

```
src/components/character-gesture-controls.ts    Aparición, arrastre, pellizco, joystick, orientación
src/components/character-animation-switcher.ts  Botón Next
src/lib/character-math.js   Cálculos puros (probados)
src/config.ts               Animaciones y fundido
src/.expanse.json           Escena (cámara, luces, personaje)
src/index.html              Interfaz (aviso, selector, joystick, Next)
src/assets/                 Modelo 3D
config/                     Compilación (plantilla de 8th Wall, licencia MIT)
docker/                     nginx con /health
extras/models/              Versión sin optimizar del modelo (no se compila)
tests/                      Pruebas (node:test)
```

## Avisos

- No hay botón para volver a colocar el personaje: recarga la página.
- El componente del botón Next se reconstruyó a partir de la compilación del
  proyecto original, porque faltaba su archivo fuente. Su comportamiento es el
  mismo.
