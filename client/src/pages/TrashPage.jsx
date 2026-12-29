import React, { useState, useEffect } from 'react';
import { Trash2, RotateCcw, AlertTriangle } from 'lucide-react';
import { apiRequest, formatBytes, formatDate } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { FileIcon } from '../components/FileIcon';

export default function TrashPage() {
  const { refreshUser } = useAuth();
  const { subscribe } = useSocket();
  const [data, setData] = useState({ folders: [], files: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTrash = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest('/files/trash');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadTrash(false);
    return subscribe(() => loadTrash(true));
  }, [subscribe]);

  const handleRestore = async (itemType, itemId) => {
    setError('');
    try {
      await apiRequest('/files/trash/restore', {
        method: 'POST',
        body: { itemType, itemId },
      });
      await loadTrash();
      refreshUser();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteForever = async (itemType, itemId, name) => {
    if (!window.confirm(`Permanently delete "${name}"? This cannot be undone.`)) return;
    setError('');
    try {
      await apiRequest(`/files/trash/${itemType}/${itemId}`, { method: 'DELETE' });
      await loadTrash();
      refreshUser();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleEmptyTrash = async () => {
    if (!window.confirm('Permanently delete all items in Trash? This cannot be undone.')) return;
    setError('');
    try {
      await apiRequest('/files/trash/empty', { method: 'DELETE' });
      await loadTrash();
      refreshUser();
    } catch (err) {
      setError(err.message);
    }
  };

  const allItems = [...(data.folders || []), ...(data.files || [])];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Trash2 size={22} className="text-rose-500" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">Trash</h1>
            <p className="text-xs text-slate-500">Restore deleted items or permanently remove them</p>
          </div>
        </div>

        {allItems.length > 0 && (
          <button
            onClick={handleEmptyTrash}
            className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 text-sm font-medium flex items-center gap-1.5"
          >
            <AlertTriangle size={15} />
            <span>Empty Trash</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading trash...</div>
      ) : allItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 py-16 text-center text-sm text-slate-400">
          Trash is empty
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                <th className="py-3 pl-4 pr-2">Name</th>
                <th className="py-3 px-3 hidden sm:table-cell">Deleted</th>
                <th className="py-3 px-3 hidden sm:table-cell">Size</th>
                <th className="py-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {allItems.map((item) => (
                <tr key={`${item.item_type}-${item.id}`} className="hover:bg-slate-50">
                  <td className="py-2.5 pl-4 pr-2">
                    <div className="flex items-center gap-3">
                      <FileIcon item={item} size={20} />
                      <span className="font-medium text-slate-800">{item.name}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-500 hidden sm:table-cell">
                    {formatDate(item.deleted_at)}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-500 hidden sm:table-cell">
                    {item.item_type === 'folder' ? '—' : formatBytes(item.size)}
                  </td>
                  <td className="py-2.5 pr-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        onClick={() => handleRestore(item.item_type, item.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1"
                      >
                        <RotateCcw size={13} />
                        <span>Restore</span>
                      </button>
                      <button
                        onClick={() => handleDeleteForever(item.item_type, item.id, item.name)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-medium"
                      >
                        Delete Forever
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
