const OWN_APPLICATION_ID = 'com.builderpro.opennotes';

/**
 * True for a content:// URI that another app granted. URIs on OpenNotes' own
 * providers (com.builderpro.opennotes and its sub-authorities) are refused: a
 * sender could otherwise point one at OpenNotes' private files and have them
 * read with OpenNotes' privileges.
 */
export function isForeignContentUri(uri: string): boolean {
  const match = /^content:\/\/([^/?#]+)/i.exec(uri);
  if (!match) return false;
  const authority = match[1].toLowerCase();
  return authority !== OWN_APPLICATION_ID && !authority.startsWith(OWN_APPLICATION_ID + '.');
}
