# Desastre Natural

Juego 3D de supervivencia en primera persona. Cada ronda cae un desastre sobre una ciudad destructible y tu objetivo es seguir vivo hasta que termine. Cada desastre es más fuerte que el anterior y desde la ronda 6 pueden llegar dos a la vez.

## Desastres

| Desastre | Qué hace | Cómo sobrevivir |
|---|---|---|
| Tornado | Recorre la ciudad y succiona autos, árboles y paredes | Aléjate del embudo y cuídate de los escombros |
| Terremoto | Derrumba edificios piso por piso | Sal a campo abierto. Algunos edificios son antisísmicos |
| Inundación | El agua sube sin parar | Trepa a los techos con las escaleras amarillas |
| Lluvia de meteoritos | Impactos explosivos que dejan cráteres | No te quedes quieto |
| Lluvia ácida | Quema a la intemperie y derrite los techos | Métete bajo techo, mejor en planta baja |
| Tsunami | Una ola gigante cruza la ciudad | Sube a un techo alto antes de que llegue |

## Controles

`WASD` moverse · `Ratón` mirar · `Shift` correr · `Espacio` saltar o nadar · `W` frente a una escalera para trepar · `Esc` pausa · `F11` pantalla completa

## Tecnología

- [three.js](https://threejs.org) para el render 3D (con `BatchedMesh`: ~70 draw calls aunque haya cientos de bloques volando)
- [Rapier](https://rapier.rs) para la física de los bloques y el controlador del jugador
- WebAudio para el sonido. Todo es sintetizado, no hay archivos de audio
- Las texturas se generan por código, no hay assets externos
- Electron + electron-builder para el ejecutable de Windows

## Desarrollo

```bash
npm install
npm run dev        # navegador con recarga en vivo
npm start          # compila y abre en Electron
npm run bench      # Electron 20 s mostrando GPU y FPS por consola
npm run dist       # genera release/win-unpacked y el .exe portable
```

Si `npm install` no logra bajar Electron (error `fetch failed`), descarga el zip de
`https://github.com/electron/electron/releases` (la versión de `node_modules/electron/package.json`),
descomprímelo en `node_modules/electron/dist` y crea `node_modules/electron/path.txt` con el texto `electron.exe`.

## Steam

Mira [STEAM.md](STEAM.md).
