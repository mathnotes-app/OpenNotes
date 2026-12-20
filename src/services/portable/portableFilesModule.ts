import { NativeModules } from 'react-native';

/** ios/OpenNotes/PortableFiles.swift and android PortableFilesModule.kt. */
export type DestinationKind = 'folder' | 'icloud';

export type FolderInfo =
  | { state: 'ready'; id: string; name: string }
  | { state: 'none' | 'missing' | 'permission' };

export type DriveInfo = { state: 'ready'; id: string; device: string } | { state: 'unavailable' };

export interface NativeIdentity { size: number; modified: number | null; directory?: boolean }
export interface NativeWrite extends NativeIdentity { createdDirectories: string[] }

export interface NativeArchiveEntry { name: string; size: number; isDirectory: boolean; isSymlink: boolean }

/** A file picked for import, copied into the app's caches. Delete `directory` when done. */
export interface PickedImport { uri: string; directory: string; name: string; kind: 'zip' | 'package' }

export interface PortableFilesNative {
  pickFolder(): Promise<FolderInfo | null>;
  /** iOS only: Android picks archives through expo-document-picker. */
  pickImport?(): Promise<PickedImport | null>;
  folderInfo(): Promise<FolderInfo>;
  forgetFolder(): Promise<null>;
  driveInfo(): Promise<DriveInfo>;
  stat(kind: DestinationKind, folder: string, path: string): Promise<NativeIdentity | null>;
  writeFile(kind: DestinationKind, folder: string, path: string, source: string): Promise<NativeWrite>;
  /** `modified` of -1 means the provider reported none. */
  moveFile(kind: DestinationKind, folder: string, from: string, to: string, size: number, modified: number): Promise<NativeWrite>;
  removeFile(kind: DestinationKind, folder: string, path: string, size: number, modified: number): Promise<boolean>;
  removeEmptyDirectory(kind: DestinationKind, folder: string, path: string): Promise<boolean>;
  readText(kind: DestinationKind, folder: string, path: string): Promise<string | null>;
  writeText(kind: DestinationKind, folder: string, path: string, text: string): Promise<null>;
  zipCreate(uri: string): Promise<string>;
  zipAddFile(id: string, name: string, source: string, compress: boolean): Promise<null>;
  zipAddText(id: string, name: string, text: string): Promise<null>;
  zipFinish(id: string): Promise<string>;
  zipCancel(id: string): Promise<null>;
  zipList(uri: string, maxEntries: number): Promise<NativeArchiveEntry[]>;
  zipExtract(uri: string, root: string, items: Array<{ entry: string; path: string }>, maxTotalBytes: number): Promise<null>;
  stagePackage(source: string, stage: string, maxBytes: number): Promise<null>;
  freeBytes(uri: string): Promise<number>;
}

export const PortableFiles = NativeModules.PortableFiles as PortableFilesNative | undefined;

export function requirePortableFiles(): PortableFilesNative {
  if (!PortableFiles) throw new Error('This build cannot save files outside the app. Update OpenNotes.');
  return PortableFiles;
}

/** The native rejection code, e.g. "E_PERMISSION", or null. */
export function nativeCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}
