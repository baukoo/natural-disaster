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

## Construcción (estilo Fortnite)

- `Q` alterna entre el pico y el modo construcción. `1` pared, `2` piso, `3` rampa (o la rueda del mouse).
- Un holograma azul muestra dónde va la pieza: rojo si no se puede, y abajo dice por qué.
- `Clic` coloca la pieza. Si lo mantienes, construyes rápido, por ejemplo para subir corriendo con rampas. `R` gira la rampa.
- Cada pieza cuesta 10 de madera. Empiezas con 300 y ganas 150 por cada desastre que sobrevives.
- Con el pico (`Clic` en modo pico) talas árboles y picas autos, paredes y escombros para conseguir madera.
- Integridad estructural: lo que no está conectado al suelo se derrumba. Los tornados, meteoritos y la lluvia ácida destruyen lo que construiste.

## Autos

- `E` cerca de cualquier auto para subir o bajar.
- `W/S` acelerar y frenar o ir en reversa, `A/D` girar, `Espacio` freno de mano para derrapar, `Shift` turbo, `R` enderezar si vuelcas, `H` bocina.
- Tienen suspensión real, cámara en tercera persona, velocímetro y sonido de motor. A toda velocidad atraviesan árboles, postes, autos, piezas construidas y hasta paredes.
- Te protegen de la lluvia ácida, flotan en las inundaciones y los tornados también se los llevan.

## Controles

`WASD` moverse · `Ratón` mirar · `Shift` correr · `Espacio` saltar o nadar · `W` frente a una escalera para trepar · `E` auto · `Q` construir · `Esc` pausa · `F11` pantalla completa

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
npm run selftest   # prueba automática: suelo, autos, construcción, pico y los 6 desastres (capturas en test-shots/)
npm run dist       # genera release/win-unpacked y el .exe portable
```

Nota técnica: el suelo y los muros del borde están hechos de tramos de 20 m. Con una sola caja gigante,
el controlador de personaje de Rapier a veces no detecta el suelo y el jugador se hunde.

Si `npm install` no logra bajar Electron (error `fetch failed`), descarga el zip de
`https://github.com/electron/electron/releases` (la versión de `node_modules/electron/package.json`),
descomprímelo en `node_modules/electron/dist` y crea `node_modules/electron/path.txt` con el texto `electron.exe`.

## Steam

Mira [STEAM.md](STEAM.md).
