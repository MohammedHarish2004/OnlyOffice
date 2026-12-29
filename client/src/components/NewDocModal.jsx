import React, { useState } from 'react';
import { X, FileText, FileSpreadsheet, Presentation } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function NewDocModal({ folderId, onClose, onCreated }) {
  const [type, setType] = useState('docx');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const res = await apiRequest('/onlyoffice/create', {
        method: 'POST',
        body: { name: name.trim() || `Untitled.${type}`, type, folderId },
      });
      if (onCreated) onCreated(res.file);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const docTypes = [
    { id: 'docx', label: 'Word Document', ext: '.docx', icon: FileText, color: 'text-blue-600 bg-blue-50 border-blue-200' },
    { id: 'xlsx', label: 'Excel Workbook', ext: '.xlsx', icon: FileSpreadsheet, color: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
    { id: 'pptx', label: 'PowerPoint', ext: '.pptx', icon: Presentation, color: 'text-orange-600 bg-orange-50 border-orange-200' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-slate-900">New Office Document</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X size={18} />
          </button>
        </div>

        {error && <div className="mb-3 p-3 rounded-lg bg-rose-50 text-rose-700 text-sm">{error}</div>}

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            {docTypes.map((dt) => (
              <button
                key={dt.id}
                type="button"
                onClick={() => setType(dt.id)}
                className={`p-3 rounded-xl border text-center transition-all ${
                  type === dt.id
                    ? `${dt.color} ring-2 ring-brand-500`
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <dt.icon size={24} className="mx-auto mb-1.5" />
                <div className="text-xs font-medium">{dt.label}</div>
                <div className="text-[10px] opacity-70">{dt.ext}</div>
              </button>
            ))}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Document Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`e.g. Monthly Report.${type}`}
              autoFocus
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-sm rounded-lg bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create & Open'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
