import test from 'node:test';
import assert from 'node:assert/strict';
import { cn } from './utils';

test('cn merges class names, filters falsy values, and resolves Tailwind conflicts', () => {
  assert.equal(cn('px-2', 'py-1'), 'px-2 py-1');
  assert.equal(cn('px-2', false && 'hidden', null, undefined, 'text-sm'), 'px-2 text-sm');
  assert.equal(cn('px-2', 'px-4'), 'px-4');
  assert.equal(cn(['flex', 'items-center'], { 'gap-2': true, 'gap-4': false }), 'flex items-center gap-2');
});
