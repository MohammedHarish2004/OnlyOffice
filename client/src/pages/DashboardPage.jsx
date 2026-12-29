import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderOpen, Users, Clock, HardDrive, Upload, FileText, ArrowRight } from 'lucide-react';
import { apiRequest, formatBytes, formatDate, getDownloadUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { FileIcon } from '../components/FileIcon';
import OnlyOfficeModal from '../components/OnlyOfficeModal';
import PreviewModal from '../components/PreviewModal';

export default function DashboardPage() {
  const { user } = useAuth();
  const { subscribe } = useSocket();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ooFile, setOoFile] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);

  const loadDashboard = async (silent = false) => {
    try {
      const res = await apiRequest('/search/dashboard');
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard(false);
    return subscribe(() => loadDashboard(true));
  }, [subscribe]);

  const openFile = (file) => {
    if (file.onlyoffice_supported) setOoFile(file);
    else if (file.preview_type) setPreviewFile(file);
    else window.open(getDownloadUrl(file.id), '_blank');
  };

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading dashboard...</div>;
  }

  const stats = data?.stats || {};
  const pct = stats.quota_bytes ? Math.min(100, Math.round((stats.used_bytes / stats.quota_bytes) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Welcome header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Welcome back, {user?.full_name}</h1>
          <p className="text-sm text-slate-500 mt-0.5">Quick overview of your office files and shared documents</p>
        </div>
        <Link
          to="/files"
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-brand-500 hover:bg-brand-600 text-white rounded-xl text-sm font-medium shadow-sm self-start"
        >
          <Upload size={16} />
          <span>Go to My Files</span>
        </Link>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link to="/files" className="bg-white p-5 rounded-2xl border border-slate-200/90 hover:border-brand-300 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-500 uppercase">My Files</span>
            <FolderOpen size={18} className="text-brand-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{stats.file_count || 0}</div>
          <div className="text-xs text-slate-500 mt-1">{stats.folder_count || 0} folders</div>
        </Link>

        <Link to="/shared" className="bg-white p-5 rounded-2xl border border-slate-200/90 hover:border-brand-300 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-500 uppercase">Shared With Me</span>
            <Users size={18} className="text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{stats.shared_count || 0}</div>
          <div className="text-xs text-slate-500 mt-1">Files & folders</div>
        </Link>

        <Link to="/recent" className="bg-white p-5 rounded-2xl border border-slate-200/90 hover:border-brand-300 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-500 uppercase">Recent Activity</span>
            <Clock size={18} className="text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{data?.recentFiles?.length || 0}</div>
          <div className="text-xs text-slate-500 mt-1">Recently accessed</div>
        </Link>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/90">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-500 uppercase">Storage Used</span>
            <HardDrive size={18} className="text-purple-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{formatBytes(stats.used_bytes)}</div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-brand-500 rounded-full" style={{ width: `${pct}%` }} />
          </div>
          <div className="text-[11px] text-slate-500 mt-1">of {formatBytes(stats.quota_bytes)} ({pct}%)</div>
        </div>
      </div>

      {/* Content sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Files */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">Recent Files</h2>
            <Link to="/recent" className="text-xs text-brand-600 hover:underline flex items-center gap-1">
              <span>View all</span>
              <ArrowRight size={13} />
            </Link>
          </div>
          {data?.recentFiles?.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">No recent files yet</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.recentFiles?.map((file) => (
                <button
                  key={file.id}
                  onClick={() => openFile(file)}
                  className="w-full flex items-center justify-between py-2.5 px-2 rounded-lg hover:bg-slate-50 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <FileIcon item={file} size={20} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-800 truncate">{file.name}</div>
                      <div className="text-xs text-slate-400">{file.owner_name} · {formatDate(file.updated_at)}</div>
                    </div>
                  </div>
                  <span className="text-xs text-slate-400 shrink-0 ml-2">{formatBytes(file.size)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Shared With Me & Recent Uploads */}
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900">Shared With Me</h2>
              <Link to="/shared" className="text-xs text-brand-600 hover:underline flex items-center gap-1">
                <span>View all</span>
                <ArrowRight size={13} />
              </Link>
            </div>
            {data?.sharedWithMe?.length === 0 ? (
              <div className="py-6 text-center text-sm text-slate-400">No files shared with you yet</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data?.sharedWithMe?.map((file) => (
                  <button
                    key={file.id}
                    onClick={() => openFile(file)}
                    className="w-full flex items-center justify-between py-2.5 px-2 rounded-lg hover:bg-slate-50 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileIcon item={file} size={20} className="shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-800 truncate">{file.name}</div>
                        <div className="text-xs text-slate-400">From {file.owner_name}</div>
                      </div>
                    </div>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 capitalize">
                      {file.permission}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900">Recently Uploaded</h2>
              <Link to="/files" className="text-xs text-brand-600 hover:underline flex items-center gap-1">
                <span>My Files</span>
                <ArrowRight size={13} />
              </Link>
            </div>
            {data?.recentUploads?.length === 0 ? (
              <div className="py-6 text-center text-sm text-slate-400">No uploads yet</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data?.recentUploads?.map((file) => (
                  <button
                    key={file.id}
                    onClick={() => openFile(file)}
                    className="w-full flex items-center justify-between py-2.5 px-2 rounded-lg hover:bg-slate-50 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileIcon item={file} size={20} className="shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-800 truncate">{file.name}</div>
                        <div className="text-xs text-slate-400">{formatDate(file.created_at)}</div>
                      </div>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0 ml-2">{formatBytes(file.size)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {ooFile && <OnlyOfficeModal file={ooFile} onClose={() => setOoFile(null)} onSaved={loadDashboard} />}
      {previewFile && <PreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />}
    </div>
  );
}
