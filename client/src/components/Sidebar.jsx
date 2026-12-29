import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  FolderOpen,
  Users,
  Clock,
  Trash2,
  ShieldCheck,
  Cloud,
  HardDrive,
  Activity,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatBytes } from '../api/client';

export default function Sidebar({ mobileOpen, onClose }) {
  const { user } = useAuth();

  const navItems = [
    { to: '/', icon: Home, label: 'Home', end: true },
    { to: '/files', icon: FolderOpen, label: 'My Files' },
    { to: '/shared', icon: Users, label: 'Shared With Me' },
    { to: '/recent', icon: Clock, label: 'Recent' },
    { to: '/activity', icon: Activity, label: 'Activity' },
    { to: '/trash', icon: Trash2, label: 'Trash' },
  ];

  if (user?.role === 'admin') {
    navItems.push({ to: '/admin', icon: ShieldCheck, label: 'Admin Settings' });
  }

  const used = user?.storage_used || 0;
  const quota = user?.storage_quota || 10 * 1024 * 1024 * 1024;
  const pct = Math.min(100, Math.round((used / quota) * 100));

  const content = (
    <div className="flex flex-col h-full w-64 bg-white border-r border-slate-200 select-none">
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 h-16 border-b border-slate-100">
        <div className="w-9 h-9 rounded-lg bg-brand-500 flex items-center justify-center text-white shadow-sm">
          <Cloud size={20} />
        </div>
        <div>
          <div className="font-semibold text-slate-900 leading-tight">Office Drive</div>
          <div className="text-[11px] text-slate-500">Local OneDrive</div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClose}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-brand-50 text-brand-600'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <item.icon size={18} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Storage Meter */}
      <div className="p-4 m-3 rounded-xl bg-slate-50 border border-slate-200/80">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-700 mb-2">
          <HardDrive size={14} className="text-brand-500" />
          <span>Storage</span>
        </div>
        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-1.5">
          <div
            className={`h-full rounded-full transition-all ${pct > 90 ? 'bg-rose-500' : 'bg-brand-500'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="text-[11px] text-slate-500">
          {formatBytes(used)} of {formatBytes(quota)} used
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:block shrink-0">{content}</aside>
      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} />
          <div className="relative z-10">{content}</div>
        </div>
      )}
    </>
  );
}
