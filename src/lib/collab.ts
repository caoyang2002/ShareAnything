export const LOCAL_EDIT_ORIGIN = 'local-editor';
export const REMOTE_EDIT_ORIGIN = 'remote-collaboration';

export function updateToBase64(update: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;

  for (let i = 0; i < update.length; i += chunkSize) {
    binary += String.fromCharCode(...update.subarray(i, i + chunkSize));
  }

  return btoa(binary);
}

export function base64ToUpdate(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}
