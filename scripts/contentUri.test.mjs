import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isForeignContentUri } from '../src/utils/contentUri.ts';

test('accepts documents granted by other apps', () => {
  assert.equal(isForeignContentUri('content://com.android.providers.downloads.documents/document/42'), true);
  assert.equal(isForeignContentUri('content://com.google.android.apps.docs.storage/document/acc%3D1'), true);
  assert.equal(isForeignContentUri('content://com.builderpro.opennotesx/file.pdf'), true);
});

test("refuses OpenNotes' own providers and non-content URIs", () => {
  for (const uri of [
    'content://com.builderpro.opennotes.FileSystemFileProvider/files/notebook.pdf',
    'CONTENT://COM.BUILDERPRO.OPENNOTES.ImagePickerFileProvider/x',
    'content://com.builderpro.opennotes/x',
    'file:///data/user/0/com.builderpro.opennotes/files/a.pdf',
    '/sdcard/a.pdf',
    'content://',
  ]) assert.equal(isForeignContentUri(uri), false, uri);
});
