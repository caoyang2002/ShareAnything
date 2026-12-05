'use client';

import { User } from '@/types';
import { Users, Wifi } from 'lucide-react';

interface UserListProps {
  users: User[];
  currentUserId: string;
  className?: string;
}

function getInitial(name: string): string {
  const trimmed = name.trim();
  return (trimmed[0] || 'U').toUpperCase();
}

export default function UserList({ users, currentUserId, className = '' }: UserListProps) {
  const orderedUsers = [...users].sort((a, b) => {
    if (a.id === currentUserId) return -1;
    if (b.id === currentUserId) return 1;
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  return (
    <section
      className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">在线用户</h2>
            <p className="text-xs text-slate-400">实时协作中</p>
          </div>
        </div>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
          {users.length}
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {orderedUsers.length === 0 ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center">
            <Users className="mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm text-slate-500">还没有用户在线</p>
          </div>
        ) : (
          orderedUsers.map((user) => {
            const isCurrent = user.id === currentUserId;
            return (
              <div
                key={user.id}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition ${
                  isCurrent
                    ? 'border-blue-100 bg-blue-50/70'
                    : 'border-slate-100 bg-slate-50/60 hover:bg-slate-50'
                }`}
              >
                <div
                  className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm"
                  style={{ backgroundColor: user.color }}
                >
                  {getInitial(user.name)}
                  <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium text-slate-800">
                    <span className="truncate">{user.name}</span>
                    {isCurrent && (
                      <span className="shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        你
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                    <Wifi className="h-3 w-3 text-emerald-500" />
                    {user.cursor
                      ? `光标 ${user.cursor.line}:${user.cursor.column}`
                      : '在线'}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-slate-100 px-4 py-3 text-[11px] text-slate-400">
        分享链接邀请更多协作者加入
      </div>
    </section>
  );
}
