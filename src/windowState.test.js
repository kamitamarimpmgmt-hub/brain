'use strict';

const os = require('os');
const fs = require('fs');
const path = require('path');

// Mock Electron's screen module before requiring the module under test
const mockDisplays = [
  { workArea: { x: 0, y: 0, width: 1920, height: 1040 } },
];

jest.mock('electron', () => ({
  screen: {
    getAllDisplays: () => mockDisplays,
    getPrimaryDisplay: () => ({
      workAreaSize: { width: 1920, height: 1040 },
    }),
  },
}));

const WindowStateManager = require('./windowState');

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'wstate-test-'));
}

describe('WindowStateManager', () => {
  test('returns default bounds when no state file exists', () => {
    const dir = makeTmpDir();
    const mgr = new WindowStateManager(dir);
    const state = mgr.load();

    expect(state.width).toBeGreaterThanOrEqual(800);
    expect(state.height).toBeGreaterThanOrEqual(600);
    expect(state.isMaximized).toBe(false);
    expect(state.isFullScreen).toBe(false);
  });

  test('restores valid saved bounds', () => {
    const dir = makeTmpDir();
    const saved = { x: 100, y: 100, width: 1100, height: 700, isMaximized: false, isFullScreen: false };
    fs.writeFileSync(path.join(dir, 'window-state.json'), JSON.stringify(saved));

    const mgr = new WindowStateManager(dir);
    const state = mgr.load();

    expect(state.x).toBe(100);
    expect(state.y).toBe(100);
    expect(state.width).toBe(1100);
    expect(state.height).toBe(700);
  });

  test('resets to defaults when saved position is off-screen', () => {
    const dir = makeTmpDir();
    // Position is completely outside the mock display (x=5000 is off-screen)
    const saved = { x: 5000, y: 5000, width: 1100, height: 700, isMaximized: true, isFullScreen: false };
    fs.writeFileSync(path.join(dir, 'window-state.json'), JSON.stringify(saved));

    const mgr = new WindowStateManager(dir);
    const state = mgr.load();

    // Should be repositioned within the primary display
    expect(state.x).toBeLessThan(1920);
    expect(state.y).toBeLessThan(1040);
    // Should NOT restore maximized because we had to move the window
    expect(state.isMaximized).toBe(false);
  });

  test('handles corrupt state file gracefully', () => {
    const dir = makeTmpDir();
    fs.writeFileSync(path.join(dir, 'window-state.json'), 'NOT JSON {{{{');

    const mgr = new WindowStateManager(dir);
    const state = mgr.load();

    expect(state.width).toBeGreaterThanOrEqual(800);
    expect(state.height).toBeGreaterThanOrEqual(600);
  });

  test('isBoundsVisible() returns true for on-screen bounds', () => {
    const dir = makeTmpDir();
    const mgr = new WindowStateManager(dir);
    expect(mgr.isBoundsVisible({ x: 100, y: 100, width: 800, height: 600 })).toBe(true);
  });

  test('isBoundsVisible() returns false for off-screen bounds', () => {
    const dir = makeTmpDir();
    const mgr = new WindowStateManager(dir);
    expect(mgr.isBoundsVisible({ x: 5000, y: 5000, width: 800, height: 600 })).toBe(false);
  });

  test('reset() deletes state file and returns defaults', () => {
    const dir = makeTmpDir();
    const saved = { x: 100, y: 100, width: 1100, height: 700, isMaximized: false, isFullScreen: false };
    const file = path.join(dir, 'window-state.json');
    fs.writeFileSync(file, JSON.stringify(saved));

    const mgr = new WindowStateManager(dir);
    mgr.load();
    const defaults = mgr.reset();

    expect(fs.existsSync(file)).toBe(false);
    expect(defaults.isMaximized).toBe(false);
    expect(defaults.isFullScreen).toBe(false);
  });
});
