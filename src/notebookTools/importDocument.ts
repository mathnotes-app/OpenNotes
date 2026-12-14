import * as FS from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import { Image } from 'react-native';

export const importTypes = ['application/pdf', 'text/plain', 'text/markdown', 'image/png', 'image/jpeg'];
export function textDocument(text: string) {
  if (!text.trim() || text.includes('\0')) throw Error('Choose a non-empty UTF-8 text or Markdown file.');
  const body = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<!DOCTYPE html><meta charset="utf-8"><style>body{margin:40px;font:17px/1.6 sans-serif;white-space:pre-wrap;overflow-wrap:anywhere}</style><body>' + body + '</body>';
}

// Convert external content locally. Never interpret imported Markdown as HTML.
export async function asPdf(asset: { name: string; uri: string; mimeType?: string; size?: number }) {
  const { name, uri, mimeType } = asset;
  if (/\.pdf$/i.test(name) || mimeType === 'application/pdf') return uri;
  const image = /\.(png|jpe?g)$/i.test(name) || /^image\/(png|jpeg)$/.test(mimeType ?? '');
  const info = await FS.getInfoAsync(uri);
  if (!info.exists || info.isDirectory || info.size > (image ? 32 : 4) * 1024 * 1024) {
    throw Error('Choose a text file up to 4 MB or a photo up to 32 MB.');
  }
  if (!image) {
    if (!/\.(md|txt|markdown)$/i.test(name) && !['text/plain', 'text/markdown'].includes(mimeType ?? '')) {
      throw Error('Unsupported note format');
    }
    return (await Print.printToFileAsync({ html: textDocument(await FS.readAsStringAsync(uri)) })).uri;
  }
  const { width, height } = await Image.getSize(uri);
  if (!width || !height) throw Error('Unreadable photo');
  const bytes = await FS.readAsStringAsync(uri, { encoding: FS.EncodingType.Base64 });
  const type = bytes.startsWith('iVBOR') ? 'png' : 'jpeg';
  const html = '<!DOCTYPE html><style>*{margin:0}img{display:block;object-fit:contain;width:100%;height:100vh}</style><img src="data:image/' + type + ';base64,' + bytes + '">';
  return (await Print.printToFileAsync({ html, width: 612, height: Math.round(612 * height / width) })).uri;
}
