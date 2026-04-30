'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const WindowStateManager = require('./windowState');

let mainWindow = null;

function createWindow() {
  const stateManager = new WindowStateManager(app.getPath('userData'));
  const state = stateManager.load();

  mainWindow = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 800,
    minHeight: 600,
    // Prevent the window from being resized beyond the work area on Windows
    // when display scaling is active.
    useContentSize: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  stateManager.attach(mainWindow);

  // Restore maximised state AFTER attaching the state manager so that
  // getNormalBounds() is already available for subsequent saves.
  if (state.isMaximized) {
    mainWindow.maximize();
  } else if (state.isFullScreen) {
    mainWindow.setFullScreen(true);
  }

  mainWindow.loadFile(path.join(__dirname, '..', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Allow the renderer to request a window state reset (e.g. a "Reset window
  // size" menu item or button that the user can click when the window is stuck).
  ipcMain.handle('window:reset-state', () => {
    const defaults = stateManager.reset();
    mainWindow.setSize(defaults.width, defaults.height);
    mainWindow.center();
    mainWindow.unmaximize();
    mainWindow.setFullScreen(false);
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) createWindow();
});
