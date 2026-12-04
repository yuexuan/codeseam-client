import test from 'node:test';
import assert from 'node:assert/strict';
import { nextMenuIndex } from '../src/components/ui/dropdownMenuModel.ts';

test('nextMenuIndex cycles through menu items and respects Home/End', () => {
  assert.equal(nextMenuIndex('ArrowDown', -1, 3), 0);
  assert.equal(nextMenuIndex('ArrowDown', 0, 3), 1);
  assert.equal(nextMenuIndex('ArrowDown', 2, 3), 0);
  assert.equal(nextMenuIndex('ArrowUp', -1, 3), 2);
  assert.equal(nextMenuIndex('ArrowUp', 0, 3), 2);
  assert.equal(nextMenuIndex('ArrowUp', 2, 3), 1);
  assert.equal(nextMenuIndex('Home', 2, 3), 0);
  assert.equal(nextMenuIndex('End', 0, 3), 2);
});

test('nextMenuIndex ignores unrelated keys and empty menus', () => {
  assert.equal(nextMenuIndex('Enter', 0, 3), undefined);
  assert.equal(nextMenuIndex('Tab', 0, 3), undefined);
  assert.equal(nextMenuIndex('ArrowDown', 0, 0), undefined);
  assert.equal(nextMenuIndex('Home', -1, 0), undefined);
});
