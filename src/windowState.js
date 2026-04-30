'use strict';

const { screen } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULT_WIDTH = 1200;
const DEFAULT_HEIGHT = 800;
const MIN_WIDTH = 800;
const MIN_HEIGHT = 600;

/**
 * Returns true if the given bounds rectangle is fully visible on at least one
 * connected display.  Windows allows saving bounds from a monitor that has
 * since been disconnected; without this check the window would restore
 * off-screen or in a bad maximised state with no title bar accessible.
 */
function boundsAreVisible(bounds) {
  const displays = screen.getAllDisplays();
  const MARGIN = 50; // minimum pixels that must be on-screen

  return displays.some((display) => {
    const wa = display.workArea;
    return (
      bounds.x + bounds.width - MARGIN > wa.x &&
      bounds.x + MARGIN < wa.x + wa.width &&
      bounds.y + bounds.height - MARGIN > wa.y &&
      bounds.y + MARGIN < wa.y + wa.height
    );
  });
}

function defaultBounds() {
  const primary = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(DEFAULT_WIDTH, primary.width);
  const height = Math.min(DEFAULT_HEIGHT, primary.height);
  return {
    width,
    height,
    x: Math.round((primary.width - width) / 2),
    y: Math.round((primary.height - height) / 2),
    isMaximized: false,
    isFullScreen: false,
  };
}

class WindowStateManager {
  /**
   * @param {string} userDataPath  – pass app.getPath('userData')
   * @param {string} [filename]    – override the state file name
   */
  constructor(userDataPath, filename = 'window-state.json') {
    this._file = path.join(userDataPath, filename);
    this._state = null;
    this._win = null;
    this._saveTimer = null;
  }

  /** Load (and validate) persisted state.  Falls back to defaults on any error. */
  load() {
    try {
      const raw = fs.readFileSync(this._file, 'utf8');
      const saved = JSON.parse(raw);

      const bounds = {
        x: saved.x,
        y: saved.y,
        width: Math.max(saved.width || DEFAULT_WIDTH, MIN_WIDTH),
        height: Math.max(saved.height || DEFAULT_HEIGHT, MIN_HEIGHT),
        isMaximized: Boolean(saved.isMaximized),
        isFullScreen: Boolean(saved.isFullScreen),
      };

      // If the stored position is off-screen (e.g. external monitor removed)
      // fall back to defaults but preserve the user's preferred size.
      if (
        typeof bounds.x !== 'number' ||
        typeof bounds.y !== 'number' ||
        !boundsAreVisible(bounds)
      ) {
        const def = defaultBounds();
        bounds.x = def.x;
        bounds.y = def.y;
        // Keep saved size if it fits, otherwise clamp
        const primary = screen.getPrimaryDisplay().workAreaSize;
        bounds.width = Math.min(bounds.width, primary.width);
        bounds.height = Math.min(bounds.height, primary.height);
        // Never restore maximised/fullscreen if we had to reposition
        bounds.isMaximized = false;
        bounds.isFullScreen = false;
      }

      this._state = bounds;
    } catch (_err) {
      // File missing, corrupt JSON, or any other I/O error → use defaults
      this._state = defaultBounds();
    }

    return this._state;
  }

  /** Public wrapper around boundsAreVisible for use in main process. */
  isBoundsVisible(bounds) {
    return boundsAreVisible(bounds);
  }

  /**
   * Attach a BrowserWindow so the manager can listen for resize/move events
   * and persist state automatically.
   * @param {Electron.BrowserWindow} win
   */
  attach(win) {
    this._win = win;

    const save = () => this._scheduleSave();
    win.on('resize', save);
    win.on('move', save);
    win.on('maximize', save);
    win.on('unmaximize', save);
    win.on('enter-full-screen', save);
    win.on('leave-full-screen', save);
    win.on('close', () => {
      this._cancelScheduled();
      this._persist();
    });
  }

  _scheduleSave() {
    this._cancelScheduled();
    this._saveTimer = setTimeout(() => this._persist(), 500);
  }

  _cancelScheduled() {
    if (this._saveTimer !== null) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
  }

  _persist() {
    if (!this._win) return;

    const isMaximized = this._win.isMaximized();
    const isFullScreen = this._win.isFullScreen();
    let bounds;

    // While maximised/fullscreen the reported bounds are the full display;
    // we want to remember the restored size so the next open looks right.
    if (isMaximized || isFullScreen) {
      bounds = this._win.getNormalBounds();
    } else {
      bounds = this._win.getBounds();
    }

    const state = {
      x: bounds.x,
      y: bounds.y,
      width: Math.max(bounds.width, MIN_WIDTH),
      height: Math.max(bounds.height, MIN_HEIGHT),
      isMaximized,
      isFullScreen,
    };

    try {
      fs.writeFileSync(this._file, JSON.stringify(state, null, 2), 'utf8');
    } catch (_err) {
      // userData directory not writable – silently ignore
    }

    this._state = state;
  }

  /** Reset persisted state and return default bounds. */
  reset() {
    try {
      fs.unlinkSync(this._file);
    } catch (_err) {
      // File may not exist yet
    }
    this._state = defaultBounds();
    return this._state;
  }
}

module.exports = WindowStateManager;
