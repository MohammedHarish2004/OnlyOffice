import React, { useState, useEffect } from 'react';
import { X, Download, RotateCcw, History, Trash2 } from 'lucide-react';
import { apiRequest, formatBytes, formatDate, getVersionDownloadUrl, getDownloadUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function VersionHistoryModal({ file, onClose, onRestored }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const loadVersions = async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/versions/${file.id}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVersions();
  }, [file.id]);

  const handleRestore = async (versionId) => {
    setRestoring(versionId);
    setError('');
    try {
      await apiRequest(`/versions/restore/${versionId}`, { method: 'POST' });
      await loadVersions();
      if (onRestored) onRestored();
    } catch (err) {
      setError(err.message);
    } finally {
      setRestoring(null);
    }
  };

  const handleDeleteVersion = async (versionId, versionNumber) => {
    if (!window.confirm(`Permanently delete Version ${versionNumber}?`)) return;
    setDeleting(versionId);
    setError('');
    try {
      await apiRequest(`/versions/${versionId}`, { method: 'DELETE' });
      await loadVersions();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(null);
    }
  };

  const canEdit = data?.file?.permission === 'owner' || data?.file?.permission === 'editor';
  const canDeleteVersion = data?.file?.permission === 'owner' || user?.role === 'admin';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <History size={20} className="text-brand-500" />
            <div>
              <h3 className="text-lg font-semibold text-slate-900">Version History</h3>
              <p className="text-xs text-slate-500">{file.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={18} />
          </button>
        </div>

        {error && <div className="mb-3 p-3 rounded-lg bg-rose-50 text-rose-700 text-sm">{error}</div>}

        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading version history...</div>
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            {/* Current version */}
            {data?.file && (
              <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-brand-700">
                      Version {data.file.current_version} (Current)
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {formatBytes(data.file.size)} · Modified {formatDate(data.file.updated_at)}
                    {data.file.updated_by_name ? ` by ${data.file.updated_by_name}` : ''}
                  </div>
                </div>
                <a
                  href={getDownloadUrl(file.id)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-brand-200 text-brand-600 text-xs font-medium hover:bg-brand-100 flex items-center gap-1.5"
                >
                  <Download size={14} />
                  <span>Download</span>
                </a>
              </div>
            )}

            {/* Previous versions */}
            {data?.versions?.length === 0 ? (
              <div className="py-6 text-center text-sm text-slate-400">
                No previous versions yet. Versions are automatically saved when edited in ONLYOFFICE.
              </div>
            ) : (
              data?.versions?.map((v) => (
                <div key={v.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-slate-900">Version {v.version_number}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {formatBytes(v.size)} · {formatDate(v.created_at)}
                      {v.created_by_name ? ` · ${v.created_by_name}` : ''}
                    </div>
                    {v.comment && <div className="text-xs text-slate-500 italic mt-0.5">{v.comment}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={getVersionDownloadUrl(v.id)}
                      className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      title="Download this version"
                    >
                      <Download size={15} />
                    </a>
                    {canEdit && (
                      <button
                        onClick={() => handleRestore(v.id)}
                        disabled={restoring === v.id}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-100 flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <RotateCcw size={13} />
                        <span>{restoring === v.id ? 'Restoring...' : 'Restore'}</span>
                      </button>
                    )}
                    {canDeleteVersion && (
                      <button
                        onClick={() => handleDeleteVersion(v.id, v.version_number)}
                        disabled={deleting === v.id}
                        className="p-2 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                        title="Delete this version"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
