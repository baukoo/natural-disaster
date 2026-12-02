# Cómo publicar Desastre Natural en Steam

El juego ya genera la carpeta que se sube a Steam: `release/win-unpacked` (con `npm run dist`).
Lo que sigue lo tienes que hacer tú, porque requiere tu cuenta, tus datos fiscales y un pago.

## 1. Cuenta de Steamworks (una sola vez)

1. Entra a https://partner.steamgames.com y crea la cuenta de desarrollador.
2. Completa los datos fiscales y bancarios.
3. Paga la tarifa de **Steam Direct: 100 USD por juego**. Valve te la devuelve cuando el juego vende 1000 USD.
4. Steam te asigna un **App ID** y un **Depot ID** para Windows (normalmente App ID + 1).

## 2. Página de la tienda

Steam exige estas imágenes antes de publicar:

| Recurso | Tamaño |
|---|---|
| Header capsule | 920 × 430 |
| Small capsule | 462 × 174 |
| Main capsule | 1232 × 706 |
| Vertical capsule | 748 × 896 |
| Library capsule | 600 × 900 |
| Library hero | 3840 × 1240 |
| Library logo | 1280 × 720 (PNG transparente) |
| Capturas | mínimo 5, 1920 × 1080 |
| Tráiler | recomendado |

También necesitas la descripción corta y larga, las etiquetas (Supervivencia, Simulación, Física, Destrucción, Indie) y los requisitos mínimos.

Requisitos sugeridos (Windows 10/11 de 64 bits):
- Mínimo: GPU compatible con DirectX 11 (GTX 960 o similar), 4 GB de RAM, 600 MB de disco. Usar calidad "Baja".
- Recomendado: GTX 1660 / RTX 2060 o superior, 8 GB de RAM.

La página tiene que estar visible como "Próximamente" **al menos 2 semanas** antes del lanzamiento.

## 3. Subir el build con SteamPipe

1. Descarga el **Steamworks SDK** desde el panel de Steamworks.
2. Edita `steam/app_build.vdf` y `steam/depot_build.vdf`: cambia `TU_APP_ID` y `TU_DEPOT_ID` por tus números.
3. Genera el build:
   ```bash
   npm run dist
   ```
4. Súbelo con `steamcmd` (viene en `sdk/tools/ContentBuilder/builder`):
   ```bash
   steamcmd +login TU_USUARIO_STEAM +run_app_build "C:\Users\2odcu\proyectos\natural-disaster\steam\app_build.vdf" +quit
   ```
5. En Steamworks, en **SteamPipe > Builds**, pon el build en la rama `default`.
6. En **Instalación > General**, configura la opción de lanzamiento:
   - Ejecutable: `Desastre Natural.exe`
   - Sistema operativo: Windows

## 4. Revisión y lanzamiento

- Valve revisa la página de la tienda y el build (tarda unos 3 a 5 días hábiles cada uno).
- Cuando lo aprueben, pulsas "Publicar".

## Próximos pasos opcionales

- **Logros, estadísticas y overlay de Steam:** se integran con [steamworks.js](https://github.com/ceifa/steamworks.js) en Electron (`npm i steamworks.js`).
- **Firma de código:** evita la advertencia de SmartScreen si distribuyes el .exe fuera de Steam. Dentro de Steam no es obligatoria.
- **Idioma inglés:** la mayoría del público de Steam lee en inglés. Los textos del juego están en `index.html`, `src/disasters.js` y `src/game.js`.
