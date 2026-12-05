import { FILE_TYPES, FileTypeConfig } from '@/types/fileTypes';
import { SharedFile } from '@/types';

export interface FileTypeInfo extends FileTypeConfig {
  typeKey: string;
  extension: string;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.csv': 'text/csv',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.ts': 'text/typescript',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
};

const TEXT_MIME_PREFIXES = ['text/'];
const TEXT_MIME_TYPES = new Set([
  'application/json',
  'application/xml',
  'application/javascript',
  'application/typescript',
  'application/x-yaml',
  'application/yaml',
  'application/x-sh',
  'application/sql',
  'image/svg+xml',
]);

export function getExtension(fileName: string): string {
  const base = fileName.split('/').pop() || fileName;
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return '';
  return base.slice(dot).toLowerCase();
}

export function getMimeType(fileName: string, fallback = 'application/octet-stream'): string {
  const byExtension = MIME_BY_EXTENSION[getExtension(fileName)];
  return byExtension || fallback || 'application/octet-stream';
}

export function getFileTypeInfo(fileName: string): FileTypeInfo {
  const extension = getExtension(fileName);

  for (const [typeKey, config] of Object.entries(FILE_TYPES)) {
    if (config.extensions.includes(extension)) {
      return { typeKey, ...config, extension };
    }
  }

  return {
    typeKey: 'unknown',
    extensions: extension ? [extension] : [],
    icon: 'File',
    color: 'text-slate-500',
    category: '其他',
    canPreview: true,
    isTextBased: false,
    maxSize: 100,
    extension,
  };
}

export function isMarkdownFile(fileName: string): boolean {
  const extension = getExtension(fileName);
  return extension === '.md' || extension === '.markdown' || extension === '.mdx';
}

export function isImageFile(fileName: string): boolean {
  return getFileTypeInfo(fileName).typeKey === 'image';
}

export function isTextLikeFile(file: File, typeInfo: FileTypeInfo): boolean {
  if (typeInfo.isTextBased) return true;
  if (typeInfo.typeKey === 'image') return false;

  const mime = file.type || getMimeType(file.name);
  return (
    TEXT_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix)) ||
    TEXT_MIME_TYPES.has(mime)
  );
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result.split(',')[1] || '');
      } else {
        reject(new Error('无法读取文件内容'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

export async function prepareSharedFile(file: File, uploadedBy: string): Promise<SharedFile> {
  const typeInfo = getFileTypeInfo(file.name);
  const textBased = isTextLikeFile(file, typeInfo);
  const content = textBased ? await file.text() : await fileToBase64(file);

  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`,
    name: file.name,
    type: file.type || getMimeType(file.name),
    size: file.size,
    content,
    uploadedBy,
    uploadedAt: new Date(),
    isTextFile: textBased,
    category: typeInfo.category,
    canPreview: true,
    fileTypeInfo: typeInfo,
  };
}

export function getSharedFileDataUrl(file: SharedFile): string {
  return `data:${file.type || getMimeType(file.name)};base64,${file.content}`;
}

export function downloadSharedFile(file: SharedFile): void {
  try {
    let blob: Blob;

    if (file.isTextFile) {
      blob = new Blob([file.content], { type: file.type || 'text/plain' });
    } else {
      const binaryString = atob(file.content);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i += 1) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      blob = new Blob([bytes], { type: file.type || getMimeType(file.name) });
    }

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file.name;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('下载失败:', error);
    alert('文件下载失败');
  }
}
