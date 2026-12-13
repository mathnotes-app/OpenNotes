import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { imageId as makeImageId } from '../utils/id';
import { IMAGES_SUBDIR } from '../utils/appDocumentUri';

function noteImagesDir(noteId: string): string {
  if (!FileSystem.documentDirectory) throw new Error('Image storage unavailable');
  return `${FileSystem.documentDirectory}${IMAGES_SUBDIR}${encodeURIComponent(noteId)}/`;
}

async function ensureDir(noteId: string): Promise<void> {
  const dir = noteImagesDir(noteId);
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

function inferExtension(uri: string, mimeType?: string | null): string {
  const fromUri = uri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/)?.[1]?.toLowerCase();
  if (fromUri) return fromUri;
  if (mimeType?.includes('png')) return 'png';
  if (mimeType?.includes('jpeg') || mimeType?.includes('jpg')) return 'jpg';
  if (mimeType?.includes('gif')) return 'gif';
  if (mimeType?.includes('heic')) return 'heic';
  return 'jpg';
}

export interface PickedImageResult {
  id: string;
  uri: string;
  width: number;
  height: number;
}

async function copyAssetToNote(
  noteId: string,
  asset: ImagePicker.ImagePickerAsset,
): Promise<PickedImageResult | null> {
  try {
    await ensureDir(noteId);
    const id = makeImageId();
    const ext = inferExtension(asset.uri, asset.mimeType);
    const dest = `${noteImagesDir(noteId)}${id}.${ext}`;
    await FileSystem.copyAsync({ from: asset.uri, to: dest });
    return {
      id,
      uri: dest,
      width: asset.width > 0 ? asset.width : 800,
      height: asset.height > 0 ? asset.height : 600,
    };
  } catch (error) {
    if (__DEV__) console.warn('[imageInsertStorage] copy failed', error);
    throw error;
  }
}

export async function pickFromLibrary(noteId: string): Promise<PickedImageResult | null> {
  // The system picker grants access to the selected item; full photo-library
  // access is not required and can be denied even when picking is allowed.
  const result = await ImagePicker.launchImageLibraryAsync({
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    // Full-screen dismissal can detach the canvas long enough to tear down its ink engine.
    presentationStyle: ImagePicker.UIImagePickerPresentationStyle.OVER_FULL_SCREEN,
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
    exif: false,
  });
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (!asset) throw new Error('Missing picked image');
  return copyAssetToNote(noteId, asset);
}

export async function pickFromCamera(noteId: string): Promise<PickedImageResult | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('camera-access-denied');
  const result = await ImagePicker.launchCameraAsync({
    // Full-screen dismissal can detach the canvas long enough to tear down its ink engine.
    presentationStyle: ImagePicker.UIImagePickerPresentationStyle.OVER_FULL_SCREEN,
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
    exif: false,
  });
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (!asset) throw new Error('Missing picked image');
  return copyAssetToNote(noteId, asset);
}

/** Copies a file (e.g. from the document picker) into the note's image storage. */
export async function copyImageFileToNote(
  noteId: string,
  sourceUri: string,
  mimeType: string | null | undefined,
  size: { width: number; height: number },
): Promise<PickedImageResult> {
  await ensureDir(noteId);
  const id = makeImageId();
  const dest = `${noteImagesDir(noteId)}${id}.${inferExtension(sourceUri, mimeType)}`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });
  return { id, uri: dest, width: size.width > 0 ? size.width : 800, height: size.height > 0 ? size.height : 600 };
}

export async function deleteImagesForNote(noteId: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(noteImagesDir(noteId), { idempotent: true });
  } catch (error) {
    if (__DEV__) console.log('[imageInsertStorage] delete failed', noteId, error);
  }
}
