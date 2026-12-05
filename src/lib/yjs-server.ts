import * as Y from 'yjs';
import { storage } from './storage';
import { base64ToUpdate, updateToBase64 } from './collab';

const sessionDocs = new Map<string, Y.Doc>();

export function getSessionDoc(sessionId: string): Y.Doc {
  const existing = sessionDocs.get(sessionId);
  if (existing) return existing;

  const doc = new Y.Doc();
  const session = storage.getSession(sessionId);
  const initialContent = session?.content || '';

  if (initialContent) {
    doc.getText('content').insert(0, initialContent);
  }

  sessionDocs.set(sessionId, doc);
  return doc;
}

export function getSessionStateUpdate(sessionId: string): string {
  const doc = getSessionDoc(sessionId);
  return updateToBase64(Y.encodeStateAsUpdate(doc));
}

export function applySessionUpdate(sessionId: string, updateBase64: string): boolean {
  try {
    const doc = getSessionDoc(sessionId);
    Y.applyUpdate(doc, base64ToUpdate(updateBase64));
    storage.updateContent(sessionId, doc.getText('content').toString());
    return true;
  } catch (error) {
    console.error('Invalid Yjs update:', error);
    return false;
  }
}

export function cleanupYjsDocs(): void {
  for (const sessionId of sessionDocs.keys()) {
    if (!storage.getSession(sessionId)) {
      sessionDocs.delete(sessionId);
    }
  }
}
