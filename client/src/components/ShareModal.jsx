import React, { useState, useEffect } from 'react';
import { X, UserPlus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function ShareModal({ item, onClose, onUpdated }) {
  const [employees, setEmployees] = useState([]);
  const [shares, setShares] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [permission, setPermission] = useState('viewer');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const itemType = item.item_type;

  const loadData = async () => {
    setLoading(true);
    try {
      const [empRes, shareRes] = await Promise.all([
        apiRequest('/auth/employees'),
        apiRequest(`/sharing/${itemType}/${item.id}`),
      ]);
      setEmployees(empRes.employees || []);
      setShares(shareRes.shares || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [item.id, itemType]);

  const handleShare = async (e) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setError('');
    try {
      await apiRequest(`/sharing/${itemType}/${item.id}`, {
        method: 'POST',
        body: { sharedWithUserId: parseInt(selectedUserId, 10), permission },
      });
      setSelectedUserId('');
      await loadData();
      if (onUpdated) onUpdated();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleChangePermission = async (userId, newPermission) => {
    setError('');
    try {
      await apiRequest(`/sharing/${itemType}/${item.id}`, {
        method: 'POST',
        body: { sharedWithUserId: userId, permission: newPermission },
      });
      await loadData();
      if (onUpdated) onUpdated();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRevoke = async (shareId) => {
    setError('');
    try {
      await apiRequest(`/sharing/revoke/${shareId}`, { method: 'DELETE' });
      await loadData();
      if (onUpdated) onUpdated();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl p-6 overflow-hidden">
        <div className="flex items-center justify-between mb-4 gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-slate-900 truncate">Share "{item.name}"</h3>
            <p className="text-xs text-slate-500">Grant office employees view or edit access</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0">
            <X size={18} />
          </button>
        </div>

        {error && <div className="mb-3 p-3 rounded-lg bg-rose-50 text-rose-700 text-sm">{error}</div>}

        <form onSubmit={handleShare} className="grid grid-cols-1 sm:grid-cols-12 gap-2 mb-5">
          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="sm:col-span-5 w-full min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-brand-500"
            required
          >
            <option value="">Select employee...</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.full_name} (@{emp.username}){emp.department ? ` - ${emp.department}` : ''}
              </option>
            ))}
          </select>

          <select
            value={permission}
            onChange={(e) => setPermission(e.target.value)}
            className="sm:col-span-4 w-full min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="viewer">Viewer (View &amp; Download)</option>
            <option value="editor">Editor (View, Download &amp; Edit)</option>
          </select>

          <button
            type="submit"
            className="sm:col-span-3 w-full px-4 py-2 bg-brand-500 text-white rounded-lg text-sm font-medium hover:bg-brand-600 flex items-center justify-center gap-1.5"
          >
            <UserPlus size={16} />
            <span>Share</span>
          </button>
        </form>

        <div className="border-t border-slate-200 pt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
            People with access
          </h4>
          {loading ? (
            <div className="text-sm text-slate-500 py-4 text-center">Loading...</div>
          ) : shares.length === 0 ? (
            <div className="text-sm text-slate-400 py-4 text-center">Not shared with anyone yet</div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {shares.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{s.full_name}</div>
                    <div className="text-xs text-slate-500 truncate">@{s.username} {s.department ? `· ${s.department}` : ''}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={s.permission}
                      onChange={(e) => handleChangePermission(s.user_id, e.target.value)}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-brand-500"
                    >
                      <option value="viewer">Viewer</option>
                      <option value="editor">Editor</option>
                    </select>
                    <button
                      onClick={() => handleRevoke(s.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                      title="Remove access"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
