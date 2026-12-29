import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, GROUP_TITLE } from './group.js';

const MARK = '🤖 Claude | ';
const tab = (o) => ({ id: 1, windowId: 10, groupId: -1, pinned: false, title: MARK + 'page', ...o });
const claude = { id: 7, windowId: 10, title: GROUP_TITLE };

test('marked tab with no Claude group in its window creates one', () => {
  assert.deepEqual(plan(tab(), [], MARK), { action: 'create' });
  assert.deepEqual(plan(tab(), [{ ...claude, windowId: 99 }], MARK), { action: 'create' });
});

test('marked tab joins the existing Claude group of its window', () => {
  assert.deepEqual(plan(tab(), [claude], MARK), { action: 'join', groupId: 7 });
});

test('tab already in the Claude group is left alone', () => {
  assert.deepEqual(plan(tab({ groupId: 7 }), [claude], MARK), { action: 'skip' });
});

test('unmarked, pinned or user-grouped tabs are left alone', () => {
  assert.deepEqual(plan(tab({ title: 'NAVER' }), [claude], MARK), { action: 'skip' });
  assert.deepEqual(plan(tab({ title: undefined }), [claude], MARK), { action: 'skip' });
  assert.deepEqual(plan(tab({ pinned: true }), [claude], MARK), { action: 'skip' });
  assert.deepEqual(plan(tab({ groupId: 3 }), [claude], MARK), { action: 'skip' });
});

test('a marked tab alone in its window is not grouped', () => {
  // Closing a window whose only tab is grouped leaves a saved group on the bookmarks bar.
  assert.deepEqual(plan(tab(), [], MARK, 1), { action: 'skip' });
  assert.deepEqual(plan(tab(), [], MARK, 2), { action: 'create' });
});
