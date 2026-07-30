const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 850,
    minWidth: 900,
    minHeight: 600,
    title: '图片压缩工具',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// ── IPC: Select folder ─
ipcMain.handle('select-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

// ── IPC: Scan folder recursively for images ──
ipcMain.handle('scan-folder', async (event, folderPath) => {
  const VALID_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
  const results = [];

  function scan(dir, relPrefix) {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scan(fullPath, relPrefix + entry.name + path.sep);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).slice(1).toLowerCase();
          if (VALID_EXTS.has(ext)) {
            results.push({
              fullPath,
              relativePath: relPrefix + entry.name,
              name: entry.name
            });
          }
        }
      }
    } catch (e) {
      console.warn('Cannot read directory:', dir, e.message);
    }
  }

  scan(folderPath, '');
  return results;
});

// ── IPC: Read image file as base64 ──
ipcMain.handle('read-file', async (event, filePath) => {
  try {
    const buffer = fs.readFileSync(filePath);
    return { data: buffer.toString('base64'), size: buffer.length };
  } catch (e) {
    return null;
  }
});

// ── IPC: Write compressed blob back to file (base64 input) ──
ipcMain.handle('write-file', async (event, filePath, base64Data) => {
  try {
    const buffer = Buffer.from(base64Data, 'base64');
    fs.writeFileSync(filePath, buffer);
    return true;
  } catch (e) {
    console.error('Write failed:', filePath, e.message);
    return false;
  }
});
