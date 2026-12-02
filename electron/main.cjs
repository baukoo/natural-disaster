const { app, BrowserWindow } = require('electron');
const path = require('path');

const BENCH = process.argv.includes('--bench') ? 20 : process.env.DN_BENCH;

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    fullscreen: !BENCH,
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
  if (BENCH) {
    win.webContents.on('console-message', (e, level, message) => console.log(message ?? e.message));
    setTimeout(() => app.quit(), Number(BENCH) * 1000);
    const demoArg = process.argv.find((a) => a.startsWith('--demo='));
    const query = { bench: '1' };
    if (demoArg) query.demo = demoArg.slice(7);
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { query });
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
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
