'use client';

import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import * as Y from 'yjs';
import { User } from '@/types';
import { LOCAL_EDIT_ORIGIN, REMOTE_EDIT_ORIGIN } from '@/lib/collab';

interface CodeEditorProps {
  yText: Y.Text;
  onCursorChange: (line: number, column: number) => void;
  language: string;
  users: User[];
  readOnly?: boolean;
}

interface SavedSelection {
  start: Y.RelativePosition;
  end: Y.RelativePosition;
}

function normalizeColor(color: string): string {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  if (/^#[0-9a-f]{3}$/i.test(color)) {
    return `#${color
      .slice(1)
      .split('')
      .map((char) => char + char)
      .join('')}`;
  }
  return '#3b82f6';
}

export default function CodeEditor({
  yText,
  onCursorChange,
  language,
  users,
  readOnly = false,
}: CodeEditorProps) {
  const editorRef = useRef<any>(null);
  const modelRef = useRef<any>(null);
  const decorationIdsRef = useRef<string[]>([]);
  const applyingRemoteRef = useRef(false);
  const savedSelectionRef = useRef<SavedSelection | null>(null);
  const styleRef = useRef<HTMLStyleElement | null>(null);
  const [isEditorReady, setIsEditorReady] = useState(false);

  const handleEditorDidMount = (editor: any) => {
    editorRef.current = editor;
    modelRef.current = editor.getModel();
    setIsEditorReady(true);

    // 初始化模型内容（服务端状态可能已经到达）
    const model = editor.getModel();
    if (model) {
      const remoteContent = yText.toString();
      if (model.getValue() !== remoteContent) {
        applyingRemoteRef.current = true;
        model.setValue(remoteContent);
        applyingRemoteRef.current = false;
      }
    }

    editor.onDidChangeCursorPosition((event: any) => {
      onCursorChange(event.position.lineNumber, event.position.column);
    });

    editor.updateOptions({
      fontSize: 14,
      tabSize: 2,
      minimap: { enabled: true },
      scrollBeyondLastLine: false,
      automaticLayout: true,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
    });
  };


  // 创建光标颜色样式
  useEffect(() => {
    const style = document.createElement('style');
    style.setAttribute('data-collab-cursor-styles', '');
    document.head.appendChild(style);
    styleRef.current = style;

    return () => {
      style.remove();
      styleRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!styleRef.current) return;

    const css = users
      .map((user, index) => {
        const color = normalizeColor(user.color);
        return [
          `.collab-cursor-${index}{background-color:${color}22;box-shadow:inset 2px 0 0 ${color};}`,
          `.collab-cursor-label-${index}{background-color:${color} !important;color:#ffffff !important;}`,
        ].join('');
      })
      .join('\n');

    styleRef.current.textContent = css;
  }, [users]);

  // Monaco 本地编辑 -> Y.Text
  useEffect(() => {
    if (!isEditorReady || !modelRef.current) return;

    const model = modelRef.current;
    const disposable = model.onDidChangeContent((event: any) => {
      if (applyingRemoteRef.current) return;

      const doc = yText.doc;
      if (!doc) return;

      doc.transact(() => {
        // 从右往左应用，保证 rangeOffset 不受前面编辑影响
        [...event.changes]
          .sort((a: any, b: any) => b.rangeOffset - a.rangeOffset)
          .forEach((change: any) => {
            if (change.rangeLength > 0) {
              yText.delete(change.rangeOffset, change.rangeLength);
            }
            if (change.text.length > 0) {
              yText.insert(change.rangeOffset, change.text);
            }
          });
      }, LOCAL_EDIT_ORIGIN);
    });

    return () => disposable.dispose();
  }, [isEditorReady, yText]);

  // Y.Text 远程更新 -> Monaco，并尽量保持本地光标位置
  useEffect(() => {
    if (!isEditorReady || !modelRef.current || !editorRef.current) return;

    const editor = editorRef.current;
    const model = modelRef.current;
    const doc = yText.doc;

    const beforeTransaction = () => {
      const selection = editor.getSelection();
      if (!selection || !doc) {
        savedSelectionRef.current = null;
        return;
      }

      try {
        savedSelectionRef.current = {
          start: Y.createRelativePositionFromTypeIndex(
            yText,
            model.getOffsetAt(selection.getStartPosition())
          ),
          end: Y.createRelativePositionFromTypeIndex(
            yText,
            model.getOffsetAt(selection.getEndPosition())
          ),
        };
      } catch {
        savedSelectionRef.current = null;
      }
    };

    const observer = (event: Y.YTextEvent, transaction: Y.Transaction) => {
      if (transaction.origin !== REMOTE_EDIT_ORIGIN) return;

      applyingRemoteRef.current = true;

      try {
        let index = 0;

        event.delta.forEach((operation) => {
          if (operation.retain !== undefined) {
            index += operation.retain;
          } else if (operation.insert !== undefined) {
            const text = String(operation.insert);
            const position = model.getPositionAt(index);
            model.applyEdits([
              {
                range: {
                  startLineNumber: position.lineNumber,
                  startColumn: position.column,
                  endLineNumber: position.lineNumber,
                  endColumn: position.column,
                },
                text,
              },
            ]);
            index += text.length;
          } else if (operation.delete !== undefined) {
            const start = model.getPositionAt(index);
            const end = model.getPositionAt(index + operation.delete);
            model.applyEdits([
              {
                range: {
                  startLineNumber: start.lineNumber,
                  startColumn: start.column,
                  endLineNumber: end.lineNumber,
                  endColumn: end.column,
                },
                text: '',
              },
            ]);
          }
        });
      } catch (error) {
        console.error('Failed to apply remote edit:', error);
        model.setValue(yText.toString());
      } finally {
        applyingRemoteRef.current = false;
      }

      const saved = savedSelectionRef.current;
      if (saved && doc) {
        const startAbsolute = Y.createAbsolutePositionFromRelativePosition(
          saved.start,
          doc
        );
        const endAbsolute = Y.createAbsolutePositionFromRelativePosition(
          saved.end,
          doc
        );

        if (
          startAbsolute &&
          endAbsolute &&
          startAbsolute.type === yText &&
          endAbsolute.type === yText
        ) {
          const start = model.getPositionAt(startAbsolute.index);
          const end = model.getPositionAt(endAbsolute.index);
          editor.setSelection({
            startLineNumber: start.lineNumber,
            startColumn: start.column,
            endLineNumber: end.lineNumber,
            endColumn: end.column,
          });
        }
      }
    };

    doc?.on('beforeAllTransactions', beforeTransaction);
    yText.observe(observer);

    // 兜底同步：如果编辑器挂载晚于初始状态
    const current = yText.toString();
    if (model.getValue() !== current) {
      applyingRemoteRef.current = true;
      model.setValue(current);
      applyingRemoteRef.current = false;
    }

    return () => {
      yText.unobserve(observer);
      doc?.off('beforeAllTransactions', beforeTransaction);
    };
  }, [isEditorReady, yText]);

  // 显示其他用户光标，使用稳定 decoration id 避免闪烁
  useEffect(() => {
    if (!isEditorReady || !editorRef.current || !modelRef.current) return;

    const editor = editorRef.current;
    const model = modelRef.current;
    const decorations: any[] = [];
    const lineCount = model.getLineCount();

    users.forEach((user, index) => {
      if (!user.cursor) return;

      const line = Math.min(Math.max(1, user.cursor.line), lineCount);
      const maxColumn = model.getLineMaxColumn(line);
      const column = Math.min(Math.max(1, user.cursor.column), maxColumn);

      decorations.push({
        range: {
          startLineNumber: line,
          startColumn: column,
          endLineNumber: line,
          endColumn: Math.min(maxColumn, column + 1),
        },
        options: {
          className: `collab-cursor-${index}`,
          before: {
            content: user.name,
            inlineClassName: `user-cursor-label collab-cursor-label-${index}`,
            inlineClassNameAffectsLetterSpacing: true,
          },
          hoverMessage: { value: `**${user.name}**` },
        },
      });
    });

    decorationIdsRef.current = editor.deltaDecorations(
      decorationIdsRef.current,
      decorations
    );
  }, [users, isEditorReady]);

  useEffect(() => {
    return () => {
      const editor = editorRef.current;
      if (editor && decorationIdsRef.current.length > 0) {
        try {
          editor.deltaDecorations(decorationIdsRef.current, []);
        } catch {
          // ignore editor already disposed
        }
      }
      decorationIdsRef.current = [];
    };
  }, []);

  return (
    <div className="h-full overflow-hidden rounded-lg border">
      <Editor
        height="100%"
        language={language}
        defaultValue={yText.toString()}
        onMount={handleEditorDidMount}
        options={{
          readOnly,
          theme: 'vs-dark',
          automaticLayout: true,
        }}
      />
    </div>
  );
}
