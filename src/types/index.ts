export interface User {
  id: string;
  name: string;
  color: string;
  cursor?: {
    line: number;
    column: number;
  };
}

export interface SharedFile {
  id: string;
  name: string;
  type: string;
  size: number;
  content: string;
  uploadedBy: string;
  uploadedAt: Date;
  isTextFile: boolean;
  category?: string;
  canPreview?: boolean;
  fileTypeInfo?: any;
}

export interface CodeSession {
  id: string;
  content: string;
  language: string;
  users: Map<string, User>;
  files: Map<string, SharedFile>;
  lastModified: Date;
}

export interface SocketMessage {
  type:
    | 'join'
    | 'leave'
    | 'content-change'
    | 'yjs-state'
    | 'yjs-update'
    | 'cursor-change'
    | 'user-update'
    | 'user-list-update'
    | 'file-upload'
    | 'file-delete'
    | 'file-list-update';
  sessionId: string;
  userId?: string;
  user?: User;
  users?: User[];
  content?: string;
  update?: string;
  cursor?: {
    line: number;
    column: number;
  };
  file?: SharedFile;
  fileId?: string;
  files?: SharedFile[];
}