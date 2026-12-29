import React, { useState, useEffect } from 'react';
import { X, Folder, Home } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function MoveModal({ item, onClose, onMoved }) {
  const [folders, setFolders] = useState([]);
  const [selectedFolderId, setSelectedFolderId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    apiRequest('/folders/tree')
      .then((res) => {
        const list = (res.folders || []).filter(
          (f) => !(item.item_type === 'folder' && f.id === item.id)
        );
        setFolders(list);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [item]);

  const handleMove = async () => {
    setMoving(true);
    setError('');
    try {
      if (item.item_type === 'folder') {
        await apiRequest(`/folders/${item.id}/move`, {
          method: 'PATCH',
          body: { targetParentId: selectedFolderId },
        });
      } else {
        await apiRequest(`/files/${item.id}/move`, {
          method: 'PATCH',
          body: { targetFolderId: selectedFolderId },
        });
      }
      if (onMoved) onMoved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setMoving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-slate-900">Move "{item.name}"</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={18} />
          </button>
        </div>

        {error && <div className="mb-3 p-3 rounded-lg bg-rose-50 text-rose-700 text-sm">{error}</div>}

        <div className="border border-slate-200 rounded-xl max-h-64 overflow-y-auto divide-y divide-slate-100 mb-4">
          <button
            type="button"
            onClick={() => setSelectedFolderId(null)}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-left ${
              selectedFolderId === null ? 'bg-brand-50 text-brand-700 font-medium' : 'hover:bg-slate-50 text-slate-700'
            }`}
          >
            <Home size={16} />
            <span>My Files (Root)</span>
          </button>
          {loading ? (
            <div className="p-4 text-center text-sm text-slate-500">Loading folders...</div>
          ) : (
            folders.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFolderId(f.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-left ${
                  selectedFolderId === f.id ? 'bg-brand-50 text-brand-700 font-medium' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <Folder size={16} className="text-amber-500" />
                <span className="truncate">{f.name}</span>
              </button>
            ))
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 hover:bg-slate-50">
            Cancel
          </button>
          <button
            onClick={handleMove}
            disabled={moving}
            className="px-4 py-2 text-sm rounded-lg bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50"
          >
            {moving ? 'Moving...' : 'Move Here'}
          </button>
        </div>
      </div>
    </div>
  );
}
