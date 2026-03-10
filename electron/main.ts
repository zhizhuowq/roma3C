import { app, BrowserWindow } from 'electron';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { spawn, ChildProcess } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let serverProcess: ChildProcess | null = null;

async function startBackend() {
  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  if (!isDev) {
    // In production, we start the server from the packaged files
    // Assuming server.ts is compiled or run via tsx if available
    // For now, let's try to run it using node if it's compiled, or tsx if not
    const serverPath = path.join(__dirname, '../server.ts');
    const tsxPath = path.join(__dirname, '../node_modules/tsx/dist/cli.mjs');
    
    // Check if tsx exists, otherwise fallback to npx
    const fs = await import('fs');
    if (fs.existsSync(tsxPath)) {
      serverProcess = spawn('node', [tsxPath, serverPath], {
        env: { ...process.env, NODE_ENV: 'production' }
      });
    } else {
      serverProcess = spawn('npx', ['tsx', serverPath], {
        env: { ...process.env, NODE_ENV: 'production' },
        shell: true
      });
    }

    serverProcess.stdout?.on('data', (data) => {
      console.log(`Server: ${data}`);
    });

    serverProcess.stderr?.on('data', (data) => {
      console.error(`Server Error: ${data}`);
    });
  }
}

function createWindow() {
  startBackend();
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  
  if (isDev) {
    win.loadURL('http://localhost:3000').catch(err => {
      console.error('Failed to load URL:', err);
    });
    win.webContents.openDevTools();
  } else {
    // In production, we still might want to see what's wrong if it's white
    win.loadFile(path.join(__dirname, '../dist/index.html')).catch(err => {
      console.error('Failed to load file:', err);
    });
    
    // Optional: Open DevTools in production if a specific env var is set
    if (process.env.DEBUG_PROD === 'true') {
      win.webContents.openDevTools();
    }
  }
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (serverProcess) {
    serverProcess.kill();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
