'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Book,
  Code,
  Database,
  Download,
  Eye,
  File as FileIcon,
  FileText,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Music,
  Palette,
  Presentation,
  Settings,
  Shield,
  Sheet,
  Trash2,
  Upload,
  Video,
  Zap,
} from 'lucide-react';
import { SharedFile } from '@/types';
import FilePreviewModal from './FilePreviewModal';
import {
  downloadSharedFile,
  formatFileSize,
  getExtension,
  getFileTypeInfo,
  isImageFile,
  prepareSharedFile,
} from '@/lib/fileUtils';

interface FileGalleryProps {
  files: SharedFile[];
  onFileUpload: (file: SharedFile) => void;
  onFileDelete: (fileId: string) => void;
  currentUserId: string;
}

const CATEGORY_ACCENTS: Record<string, { thumb: string; badge: string; text: string }> = {
  图像: {
    thumb: 'bg-gradient-to-br from-sky-100 to-blue-100',
    badge: 'bg-sky-100 text-sky-700',
    text: 'text-sky-600',
  },
  文档: {
    thumb: 'bg-gradient-to-br from-rose-100 to-red-100',
    badge: 'bg-rose-100 text-rose-700',
    text: 'text-rose-600',
  },
  文本: {
    thumb: 'bg-gradient-to-br from-slate-100 to-slate-200',
    badge: 'bg-slate-200 text-slate-700',
    text: 'text-slate-600',
  },
  代码: {
    thumb: 'bg-gradient-to-br from-emerald-100 to-green-100',
    badge: 'bg-emerald-100 text-emerald-700',
    text: 'text-emerald-600',
  },
  数据: {
    thumb: 'bg-gradient-to-br from-cyan-100 to-teal-100',
    badge: 'bg-cyan-100 text-cyan-700',
    text: 'text-cyan-600',
  },
  表格: {
    thumb: 'bg-gradient-to-br from-lime-100 to-green-100',
    badge: 'bg-lime-100 text-lime-700',
    text: 'text-lime-600',
  },
  音频: {
    thumb: 'bg-gradient-to-br from-pink-100 to-fuchsia-100',
    badge: 'bg-pink-100 text-pink-700',
    text: 'text-pink-600',
  },
  视频: {
    thumb: 'bg-gradient-to-br from-indigo-100 to-violet-100',
    badge: 'bg-indigo-100 text-indigo-700',
    text: 'text-indigo-600',
  },
  压缩文件: {
    thumb: 'bg-gradient-to-br from-amber-100 to-yellow-100',
    badge: 'bg-amber-100 text-amber-700',
    text: 'text-amber-600',
  },
  演示文稿: {
    thumb: 'bg-gradient-to-br from-orange-100 to-amber-100',
    badge: 'bg-orange-100 text-orange-700',
    text: 'text-orange-600',
  },
  电子书: {
    thumb: 'bg-gradient-to-br from-yellow-100 to-amber-100',
    badge: 'bg-yellow-100 text-yellow-700',
    text: 'text-yellow-600',
  },
  其他: {
    thumb: 'bg-gradient-to-br from-slate-100 to-slate-200',
    badge: 'bg-slate-100 text-slate-600',
    text: 'text-slate-500',
  },
};

const ICONS: Record<string, typeof FileIcon> = {
  File: FileIcon,
  FileText,
  Image: ImageIcon,
  Code,
  Music,
  Video,
  Archive,
  Database,
  Shield,
  Settings,
  Zap,
  Book,
  Gamepad2,
  Globe,
  Palette,
  Sheet,
  Presentation,
};

const FILTERS = [
  { key: 'all', label: '全部', categories: [] as string[] },
  { key: 'image', label: '图片', categories: ['图像'] },
  { key: 'document', label: '文档', categories: ['文档', '电子书'] },
  { key: 'text', label: '文本', categories: ['文本'] },
  { key: 'code', label: '代码', categories: ['代码'] },
  { key: 'data', label: '数据', categories: ['数据', '表格'] },
  { key: 'media', label: '音视频', categories: ['音频', '视频'] },
  { key: 'archive', label: '压缩包', categories: ['压缩文件'] },
];

const KNOWN_CATEGORIES = new Set(FILTERS.flatMap((filter) => filter.categories));

function getAccent(category: string) {
  return CATEGORY_ACCENTS[category] || CATEGORY_ACCENTS['其他'];
}

function getFileIcon(typeKey: string) {
  return ICONS[typeKey] || FileIcon;
}

function getTimeLabel(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function FileGallery({
  files,
  onFileUpload,
  onFileDelete,
  currentUserId,
}: FileGalleryProps) {
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [previewingFile, setPreviewingFile] = useState<SharedFile | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, []);

  const processFiles = useCallback(
    async (incoming: File[]) => {
      if (incoming.length === 0) return;

      setIsUploading(true);
      let uploaded = 0;

      for (const file of incoming) {
        const typeInfo = getFileTypeInfo(file.name);
        const maxSize = typeInfo.maxSize || 100;

        if (file.size > maxSize * 1024 * 1024) {
          alert(`${typeInfo.category}文件大小不能超过 ${maxSize}MB：${file.name}`);
          continue;
        }

        if (
          typeInfo.warning &&
          !confirm(
            `警告：${typeInfo.warning}\n\n文件：${file.name}\n类型：${typeInfo.category}\n大小：${formatFileSize(file.size)}\n\n确定要上传吗？`
          )
        ) {
          continue;
        }

        try {
          const sharedFile = await prepareSharedFile(file, currentUserId);
          onFileUpload(sharedFile);
          uploaded += 1;
        } catch (error) {
          console.error('文件处理失败:', error);
          alert(
            `文件上传失败：${file.name}\n${
              error instanceof Error ? error.message : '未知错误'
            }`
          );
        }
      }

      setIsUploading(false);

      if (uploaded > 0) {
        showNotice(`已添加 ${uploaded} 个文件`);
      }
    },
    [currentUserId, onFileUpload, showNotice]
  );

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const clipboardData = event.clipboardData;
      if (!clipboardData) return;

      const pastedFiles = Array.from(clipboardData.files || []);

      if (pastedFiles.length === 0 && clipboardData.items) {
        for (const item of Array.from(clipboardData.items)) {
          if (item.kind !== 'file') continue;
          const file = item.getAsFile();
          if (file) pastedFiles.push(file);
        }
      }

      if (pastedFiles.length === 0) return;

      event.preventDefault();
      void processFiles(pastedFiles);
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [processFiles]);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files;
    if (selected) void processFiles(Array.from(selected));
    event.target.value = '';
  };

  const handleDragEnter = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
  };

  const handleDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragOver(false);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragOver(false);
    const dropped = event.dataTransfer.files;
    if (dropped) void processFiles(Array.from(dropped));
  };

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: files.length };
    for (const filter of FILTERS) {
      if (filter.key === 'all') continue;
      result[filter.key] = files.filter((file) =>
        filter.categories.includes(file.category || '')
      ).length;
    }
    result.other = files.filter(
      (file) => !KNOWN_CATEGORIES.has(file.category || '')
    ).length;
    return result;
  }, [files]);

  const visibleFilters = useMemo(
    () =>
      FILTERS.filter((filter) => filter.key === 'all' || counts[filter.key] > 0).concat(
        counts.other > 0 ? [{ key: 'other', label: '其他', categories: [] }] : []
      ),
    [counts]
  );

  const filteredFiles = useMemo(() => {
    if (selectedFilter === 'all') return files;
    if (selectedFilter === 'other') {
      return files.filter((file) => !KNOWN_CATEGORIES.has(file.category || ''));
    }
    const filter = FILTERS.find((item) => item.key === selectedFilter);
    if (!filter) return files;
    return files.filter((file) => filter.categories.includes(file.category || ''));
  }, [files, selectedFilter]);

  useEffect(() => {
    if (selectedFilter !== 'all' && counts[selectedFilter] === 0) {
      setSelectedFilter('all');
    }
  }, [counts, selectedFilter]);

  const handleDelete = (file: SharedFile) => {
    if (confirm(`确定要删除「${file.name}」吗？`)) {
      onFileDelete(file.id);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Upload className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                共享文件
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                  {files.length}
                </span>
              </h2>
              <p className="text-xs text-slate-400">点击卡片即可预览</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-blue-700"
          >
            <Upload className="h-3.5 w-3.5" />
            上传
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>

        <div
          onDrop={handleDrop}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`flex items-center justify-between gap-3 rounded-xl border-2 border-dashed px-3 py-2.5 text-xs transition ${
            isDragOver
              ? 'border-blue-400 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-slate-50/80 text-slate-500'
          }`}
        >
          <span className="flex items-center gap-2">
            <Upload className="h-4 w-4" />
            {isUploading ? '正在处理文件…' : '拖拽文件到这里，或直接粘贴'}
          </span>
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
            Ctrl / ⌘ + V
          </kbd>
        </div>

        {notice && (
          <div className="mt-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
            {notice}
          </div>
        )}

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {visibleFilters.map((filter) => {
            const active = selectedFilter === filter.key;
            return (
              <button
                key={filter.key}
                type="button"
                onClick={() => setSelectedFilter(filter.key)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {filter.label}
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                  }`}
                >
                  {counts[filter.key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto bg-slate-50/50 p-3">
        {isDragOver && (
          <div className="pointer-events-none absolute inset-3 z-20 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-400 bg-blue-50/90 text-blue-700">
            <Upload className="mb-2 h-8 w-8" />
            <p className="text-sm font-semibold">松开鼠标即可上传</p>
          </div>
        )}

        {filteredFiles.length === 0 ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-slate-300 shadow-sm">
              <Upload className="h-7 w-7" />
            </div>
            <p className="text-sm font-medium text-slate-600">
              {files.length === 0 ? '还没有上传任何文件' : '当前分类下没有文件'}
            </p>
            <p className="mt-1 max-w-[240px] text-xs text-slate-400">
              拖拽文件到左侧面板，或直接按 Ctrl / ⌘ + V 粘贴文件与截图
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition hover:border-blue-300 hover:text-blue-600"
            >
              选择文件上传
            </button>
          </div>
        ) : (
          <div className="columns-2 gap-3 [column-fill:_balance] xl:columns-3">
            {filteredFiles.map((file) => {
              const typeInfo = getFileTypeInfo(file.name);
              const accent = getAccent(file.category || typeInfo.category);
              const Icon = getFileIcon(typeInfo.icon);
              const extension = getExtension(file.name).replace('.', '').toUpperCase();
              const image = isImageFile(file.name);
              const snippet = file.isTextFile
                ? file.content.slice(0, 400)
                : '';

              return (
                <div
                  key={file.id}
                  className="group relative mb-3 break-inside-avoid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewingFile(file)}
                    className="block w-full text-left"
                  >
                    <div className="relative overflow-hidden">
                      {image ? (
                        <img
                          src={`data:${file.type || 'image/png'};base64,${file.content}`}
                          alt={file.name}
                          loading="lazy"
                          draggable={false}
                          className="max-h-56 w-full bg-slate-100 object-cover"
                        />
                      ) : file.isTextFile ? (
                        <div className="relative max-h-40 overflow-hidden bg-slate-900/95 px-3 pb-3 pt-8">
                          <div className="pointer-events-none whitespace-pre-wrap break-words font-mono text-[10px] leading-4 text-slate-200">
                            {snippet || ' '}
                          </div>
                          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-slate-900/95 to-transparent" />
                        </div>
                      ) : (
                        <div className={`flex h-28 items-center justify-center ${accent.thumb}`}>
                          <Icon className={`h-9 w-9 ${accent.text}`} />
                        </div>
                      )}

                      <span className="absolute left-2 top-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-700 shadow-sm backdrop-blur">
                        {extension || typeInfo.category}
                      </span>

                      {typeInfo.warning && (
                        <span
                          title={typeInfo.warning}
                          className="absolute right-2 top-2 rounded-md bg-red-500/90 p-1 text-white shadow-sm"
                        >
                          <AlertTriangle className="h-3 w-3" />
                        </span>
                      )}
                    </div>

                    <div className="p-2.5">
                      <p className="truncate text-xs font-semibold text-slate-800" title={file.name}>
                        {file.name}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span className={`truncate rounded-full px-1.5 py-0.5 font-medium ${accent.badge}`}>
                          {file.category || typeInfo.category}
                        </span>
                        <span className="shrink-0">
                          {formatFileSize(file.size)}
                          <span className="mx-1">·</span>
                          {getTimeLabel(file.uploadedAt)}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="absolute inset-x-0 top-0 flex justify-end gap-1 bg-gradient-to-b from-black/35 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      title="预览"
                      onClick={(event) => {
                        event.stopPropagation();
                        setPreviewingFile(file);
                      }}
                      className="rounded-md bg-white/95 p-1.5 text-slate-600 shadow-sm transition hover:text-blue-600"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="下载"
                      onClick={(event) => {
                        event.stopPropagation();
                        downloadSharedFile(file);
                      }}
                      className="rounded-md bg-white/95 p-1.5 text-slate-600 shadow-sm transition hover:text-emerald-600"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="删除"
                      onClick={(event) => {
                        event.stopPropagation();
                        handleDelete(file);
                      }}
                      className="rounded-md bg-white/95 p-1.5 text-slate-600 shadow-sm transition hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <FilePreviewModal
        file={previewingFile}
        onClose={() => setPreviewingFile(null)}
        onDownload={downloadSharedFile}
      />
    </section>
  );
}
