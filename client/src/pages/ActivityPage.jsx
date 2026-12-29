import React, { useState, useEffect } from 'react';
import { Activity, Trash2 } from 'lucide-react';
import { apiRequest, formatDate } from '../api/client';
import { useSocket } from '../context/SocketContext';

export default function ActivityPage() {
  const { subscribe } = useSocket();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest('/search/my-activity?limit=150');
      setLogs(res.logs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs(false);
    return subscribe(() => loadLogs(true));
  }, [subscribe]);

  const handleDeleteOne = async (id) => {
    setError('');
    try {
      await apiRequest(`/search/my-activity/${id}`, { method: 'DELETE' });
      setLogs((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Clear all of your activity history?')) return;
    setError('');
    try {
      await apiRequest('/search/my-activity', { method: 'DELETE' });
      setLogs([]);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Activity size={22} className="text-brand-500" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">My Activity History</h1>
            <p className="text-xs text-slate-500">Your uploads, downloads, shares, and document edits</p>
          </div>
        </div>
        {logs.length > 0 && (
          <button
            onClick={handleClearAll}
            className="px-3.5 py-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 text-sm font-medium flex items-center gap-1.5"
          >
            <Trash2 size={15} />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading activity...</div>
      ) : logs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 py-16 text-center text-sm text-slate-400">
          No activity recorded yet
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/90 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                <th className="py-3 pl-4 pr-2">Time</th>
                <th className="py-3 px-3">Action</th>
                <th className="py-3 px-3">Target</th>
                <th className="py-3 px-3">Details</th>
                <th className="py-3 pr-4 text-right">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pl-4 pr-2 text-slate-500 whitespace-nowrap">{formatDate(log.created_at)}</td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                      {log.action.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-800 font-medium">{log.target_name || '—'}</td>
                  <td className="py-2.5 px-3 text-slate-500">{log.details || '—'}</td>
                  <td className="py-2.5 pr-4 text-right">
                    <button
                      onClick={() => handleDeleteOne(log.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Delete activity entry"
                    >
                      <Trash2 size={14} />
                    </button>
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
