const test = require('node:test');
const assert = require('node:assert/strict');
const { changeVolume, getPlayerShortcut, getSoundpadShortcut } = require('../src/lib/shortcuts.ts');

const press = (key, options = {}) => ({ altKey: false, code: '', ctrlKey: false, key, metaKey: false, shiftKey: false, ...options });

test('each key controls the music, with Caps Lock too', () => {
  for (const [keys, type] of [[['k', 'K', ' '], 'toggle'], [['n', 'N'], 'skip'], [['m', 'M'], 'mute'], [['p', 'P'], 'toggleChannel'], [['s', 'S'], 'soundpad'], [['?'], 'help']]) {
    for (const key of keys) assert.deepEqual(getPlayerShortcut(press(key)), { type }, key);
  }
  for (const key of ['a', '0', '5', 'Enter', 'Tab', 'Escape', 'ArrowUp', 'Dead']) assert.equal(getPlayerShortcut(press(key)), null, key);
});

test('the volume changes in steps and stays between 0 and 100', () => {
  const step = (key, options) => getPlayerShortcut(press(key, options)).step;
  assert.deepEqual([step('+', { shiftKey: true }), step('+', { code: 'NumpadAdd' }), step('='), step('-')], [5, 5, 5, -5]);
  assert.deepEqual([changeVolume(50, 5), changeVolume(98, 5), changeVolume(3, -5)], [55, 100, 0]);
});

test('numbers choose a mixer channel, even on layouts that type them with Shift', () => {
  assert.deepEqual(getPlayerShortcut(press('1', { code: 'Digit1' })), { type: 'channel', index: 0 });
  assert.deepEqual(getPlayerShortcut(press('4', { code: 'Numpad4' })), { type: 'channel', index: 3 });
  assert.deepEqual(getPlayerShortcut(press('é', { code: 'Digit2' })), { type: 'channel', index: 1 });
  assert.deepEqual(getPlayerShortcut(press('2', { code: 'Digit2', shiftKey: true })), { type: 'channel', index: 1 });
  assert.equal(getPlayerShortcut(press('!', { code: 'Digit1', shiftKey: true })), null);
  assert.equal(getPlayerShortcut(press('End', { code: 'Numpad1' })), null, 'Num Lock off');
});

test('the shortcuts of the browser and of the system are left alone', () => {
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
    for (const key of ['k', 'n', 'p', 's', '+', '-', '1', ' ']) assert.equal(getPlayerShortcut(press(key, { [modifier]: true })), null, `${modifier} ${key}`);
  }
  assert.equal(getPlayerShortcut(press('N', { shiftKey: true })), null);
});

test('Ctrl plays the sounds of the page and turns it', () => {
  const ctrl = (key, options) => getSoundpadShortcut(press(key, { ctrlKey: true, ...options }));
  assert.deepEqual([ctrl('1'), ctrl('8'), ctrl('&', { code: 'Digit1' })], [{ type: 'play', index: 0 }, { type: 'play', index: 7 }, { type: 'play', index: 0 }]);
  assert.deepEqual([ctrl(','), ctrl('.')], [{ type: 'page', step: -1 }, { type: 'page', step: 1 }]);
  assert.deepEqual(ctrl('.', { code: 'Comma', shiftKey: true }), { type: 'page', step: 1 }, 'AZERTY');
  for (const key of ['0', '9', 'c', 'Enter']) assert.equal(ctrl(key), null, key);
  for (const modifier of ['altKey', 'metaKey', 'shiftKey']) assert.equal(ctrl('1', { [modifier]: true }), null, modifier);
  assert.equal(getSoundpadShortcut(press('1')), null);
});
