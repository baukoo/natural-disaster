const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const SELFTEST = process.argv.includes('--selftest');
const BENCH = process.argv.includes('--bench') ? 20 : process.env.DN_BENCH;

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    fullscreen: !BENCH && !SELFTEST,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    title: 'Desastre Natural',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });
  win.removeMenu();
  const page = path.join(__dirname, '..', 'dist', 'index.html');

  if (BENCH || SELFTEST) {
    // modo prueba: reenviar la consola, guardar capturas y cerrar al terminar
    const shots = app.isPackaged ? path.join(app.getPath('userData'), 'test-shots') : path.join(__dirname, '..', 'test-shots');
    if (SELFTEST) fs.mkdirSync(shots, { recursive: true });
    win.webContents.on('console-message', async (e, level, message) => {
      const msg = message ?? e.message;
      console.log(msg);
      const shot = /^\[shot\] (\S+)/.exec(msg);
      if (shot) {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(shots, shot[1] + '.png'), img.toPNG());
      }
      if (/^\[done\]/.test(msg)) setTimeout(() => app.quit(), 500);
    });
    setTimeout(() => app.quit(), (SELFTEST ? 180 : Number(BENCH)) * 1000);
    const demoArg = process.argv.find((a) => a.startsWith('--demo='));
    const query = SELFTEST ? { selftest: '1' } : { bench: '1' };
    if (demoArg) query.demo = demoArg.slice(7);
    win.loadFile(page, { query });
  } else {
    win.loadFile(page);
  }

  // F11 alterna pantalla completa; F12 abre las herramientas de desarrollo
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); event.preventDefault(); }
    if (input.key === 'F12') { win.webContents.toggleDevTools(); event.preventDefault(); }
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
