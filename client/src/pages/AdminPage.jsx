import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  UserPlus,
  KeyRound,
  HardDrive,
  Activity,
  Share2,
  Download,
  Trash2,
  Archive,
  Pencil,
  Ban,
  CheckCircle2,
  X,
} from 'lucide-react';
import { apiRequest, formatBytes, formatDate, getBackupDownloadUrl } from '../api/client';
import { useSocket } from '../context/SocketContext';

export default function AdminPage() {
  const { subscribe } = useSocket();
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [shares, setShares] = useState([]);
  const [stats, setStats] = useState(null);
  const [ooHealth, setOoHealth] = useState(null);
  const [storageLoc, setStorageLoc] = useState(null);
  const [newStoragePath, setNewStoragePath] = useState('');
  const [pickingFolder, setPickingFolder] = useState(false);
  const [confirmMoveOpen, setConfirmMoveOpen] = useState(false);
  const [migratingStorage, setMigratingStorage] = useState(false);
  const [activity, setActivity] = useState([]);
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creatingBackup, setCreatingBackup] = useState(false);

  // Create / Edit User modal
  const [userModal, setUserModal] = useState(null); // null | { mode: 'create' | 'edit', user?: ... }
  const [formState, setFormState] = useState({
    username: '',
    fullName: '',
    email: '',
    department: '',
    role: 'employee',
    password: '',
    storageQuotaGb: 10,
  });

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [uRes, sRes, stRes, aRes, bRes, ooRes, locRes] = await Promise.all([
        apiRequest('/admin/users'),
        apiRequest('/admin/shares'),
        apiRequest('/admin/stats'),
        apiRequest('/admin/activity?limit=100'),
        apiRequest('/admin/backups'),
        apiRequest('/onlyoffice/health'),
        apiRequest('/admin/storage-location'),
      ]);
      setUsers(uRes.users || []);
      setShares(sRes.shares || []);
      setStats(stRes);
      setActivity(aRes.logs || []);
      setBackups(bRes.backups || []);
      setOoHealth(ooRes);
      setStorageLoc(locRes);
      setNewStoragePath(locRes.currentPath || '');
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(false);
    return subscribe(() => loadAll(true));
  }, [subscribe]);

  const openCreateModal = () => {
    setFormState({
      username: '',
      fullName: '',
      email: '',
      department: '',
      role: 'employee',
      password: '',
      storageQuotaGb: 10,
    });
    setUserModal({ mode: 'create' });
  };

  const openEditModal = (u) => {
    setFormState({
      username: u.username,
      fullName: u.full_name,
      email: u.email || '',
      department: u.department || '',
      role: u.role,
      password: '',
      storageQuotaGb: Math.round((u.storage_quota || 10737418240) / (1024 * 1024 * 1024)),
    });
    setUserModal({ mode: 'edit', user: u });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (userModal.mode === 'create') {
        await apiRequest('/admin/users', { method: 'POST', body: formState });
      } else {
        await apiRequest(`/admin/users/${userModal.user.id}`, {
          method: 'PATCH',
          body: {
            fullName: formState.fullName,
            email: formState.email,
            department: formState.department,
            role: formState.role,
            storageQuotaGb: formState.storageQuotaGb,
          },
        });
      }
      setUserModal(null);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleActive = async (u) => {
    setError('');
    try {
      await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        body: { isActive: !u.is_active },
      });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleResetPassword = async (u) => {
    const pw = window.prompt(`Enter new password (min 6 chars) for ${u.full_name}:`);
    if (!pw) return;
    if (pw.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    try {
      await apiRequest(`/admin/users/${u.id}/reset-password`, {
        method: 'POST',
        body: { newPassword: pw },
      });
      alert(`Password reset for ${u.username}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRevokeShare = async (shareId) => {
    try {
      await apiRequest(`/admin/shares/${shareId}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    setError('');
    try {
      await apiRequest('/admin/backup', { method: 'POST' });
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDeleteBackup = async (name) => {
    if (!window.confirm(`Delete backup "${name}"?`)) return;
    try {
      await apiRequest(`/admin/backups/${encodeURIComponent(name)}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const openNativeFolderPicker = async () => {
    setPickingFolder(true);
    setError('');
    try {
      const res = await apiRequest('/admin/pick-folder', { method: 'POST' });
      if (!res.canceled && res.path) {
        if (res.path.toLowerCase() === storageLoc?.currentPath?.toLowerCase()) {
          setError('Selected folder is already the current storage location.');
        } else {
          setNewStoragePath(res.path);
          setConfirmMoveOpen(true);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setPickingFolder(false);
    }
  };

  const handleConfirmMoveStorage = async () => {
    setMigratingStorage(true);
    setError('');
    try {
      const res = await apiRequest('/admin/storage-location', {
        method: 'POST',
        body: { newPath: newStoragePath.trim() },
      });
      setConfirmMoveOpen(false);
      alert(res.message || 'Storage moved! Reconnecting in a few seconds...');
      setTimeout(() => window.location.reload(), 4000);
    } catch (err) {
      setError(err.message);
    } finally {
      setMigratingStorage(false);
    }
  };

  const handleDeleteActivity = async (id) => {
    try {
      await apiRequest(`/admin/activity/${id}`, { method: 'DELETE' });
      setActivity((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleClearAllActivity = async () => {
    if (!window.confirm('Clear all system activity logs?')) return;
    try {
      await apiRequest('/admin/activity', { method: 'DELETE' });
      setActivity([]);
    } catch (err) {
      setError(err.message);
    }
  };

  const tabs = [
    { id: 'users', label: 'Employees', icon: ShieldCheck },
    { id: 'shares', label: 'Shared Access', icon: Share2 },
    { id: 'storage', label: 'Storage & Backups', icon: HardDrive },
    { id: 'activity', label: 'Activity History', icon: Activity },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Admin Settings</h1>
          <p className="text-xs text-slate-500">Manage employees, shared access, storage backups, and system activity</p>
        </div>
        {tab === 'users' && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-500 hover:bg-brand-600 text-white rounded-xl text-sm font-medium shadow-sm self-start"
          >
            <UserPlus size={16} />
            <span>Add Employee</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'border-brand-500 text-brand-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <t.icon size={16} />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading admin data...</div>
      ) : (
        <>
          {/* EMPLOYEES TAB */}
          {tab === 'users' && (
            <div className="bg-white rounded-2xl border border-slate-200/90 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                    <th className="py-3 pl-4 pr-2">Employee</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Storage</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-3 pl-4 pr-2">
                        <div className="font-medium text-slate-900">{u.full_name}</div>
                        <div className="text-xs text-slate-500">@{u.username} {u.email ? `· ${u.email}` : ''}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">{u.department || '—'}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${
                          u.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        {formatBytes(u.storage_used)} / {formatBytes(u.storage_quota)}
                      </td>
                      <td className="py-3 px-3">
                        {u.is_active ? (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                            <CheckCircle2 size={12} /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                            <Ban size={12} /> Disabled
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => openEditModal(u)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
                          title="Edit employee"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => handleResetPassword(u)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
                          title="Reset password"
                        >
                          <KeyRound size={15} />
                        </button>
                        <button
                          onClick={() => handleToggleActive(u)}
                          className={`p-1.5 rounded-lg ${u.is_active ? 'hover:bg-rose-50 text-rose-600' : 'hover:bg-emerald-50 text-emerald-600'}`}
                          title={u.is_active ? 'Disable account' : 'Enable account'}
                        >
                          {u.is_active ? <Ban size={15} /> : <CheckCircle2 size={15} />}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* SHARED ACCESS TAB */}
          {tab === 'shares' && (
            <div className="bg-white rounded-2xl border border-slate-200/90 overflow-x-auto">
              {shares.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">No active shares in the system</div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                      <th className="py-3 pl-4 pr-2">Item</th>
                      <th className="py-3 px-3">Shared By</th>
                      <th className="py-3 px-3">Shared With</th>
                      <th className="py-3 px-3">Permission</th>
                      <th className="py-3 pr-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {shares.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pl-4 pr-2 font-medium text-slate-800">
                          {s.item_name || `#${s.item_id}`} <span className="text-xs text-slate-400 capitalize">({s.item_type})</span>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">{s.shared_by_name}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">{s.shared_with_name} (@{s.shared_with_username})</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded-full text-xs bg-blue-50 text-blue-700 capitalize">{s.permission}</span>
                        </td>
                        <td className="py-2.5 pr-4 text-right">
                          <button
                            onClick={() => handleRevokeShare(s.id)}
                            className="px-2.5 py-1 rounded-lg text-xs text-rose-600 hover:bg-rose-50"
                          >
                            Revoke
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* STORAGE & BACKUPS TAB */}
          {tab === 'storage' && (
            <div className="space-y-6">
              {storageLoc && (
                <div className={`p-5 rounded-2xl border ${
                  storageLoc.missing ? 'bg-rose-50 border-rose-300' : 'bg-white border-slate-200/90'
                }`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-semibold text-slate-900">Storage Location (Files, Versions, Backups &amp; Database)</h2>
                        {storageLoc.missing ? (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-600 text-white">
                            MISSING / DISCONNECTED
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                            Connected
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Current path: <code className="px-1.5 py-0.5 bg-slate-100 rounded font-mono text-slate-800">{storageLoc.currentPath}</code>
                      </p>
                      {storageLoc.missing && (
                        <p className="text-xs font-semibold text-rose-700 mt-1">
                          The configured SSD/drive is missing or disconnected! Reconnect the drive or select a new storage location below.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="flex-1 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-slate-700 truncate">
                      {newStoragePath || storageLoc.currentPath}
                    </div>
                    <button
                      type="button"
                      disabled={pickingFolder}
                      onClick={openNativeFolderPicker}
                      className="px-4 py-2 bg-brand-500 hover:bg-brand-600 text-white rounded-xl text-sm font-medium shrink-0 disabled:opacity-50"
                    >
                      {pickingFolder ? 'Opening Windows Picker...' : 'Choose Folder...'}
                    </button>
                  </div>
                </div>
              )}

              {ooHealth && (
                <div className={`p-4 rounded-2xl border flex items-center justify-between ${
                  ooHealth.available ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
                }`}>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      ONLYOFFICE Document Server: {ooHealth.available ? 'Healthy & Connected' : 'Unavailable'}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Endpoint: {ooHealth.url} {ooHealth.error ? `(${ooHealth.error})` : ''}
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                    ooHealth.available ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {ooHealth.status}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-slate-200/90">
                  <div className="text-xs text-slate-500 uppercase font-medium">Total Disk Used</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">{formatBytes(stats?.storage?.totalBytes)}</div>
                  <div className="text-xs text-slate-400 mt-1">{stats?.totalFiles} files · {stats?.totalFolders} folders</div>
                </div>
                <div className="bg-white p-5 rounded-2xl border border-slate-200/90">
                  <div className="text-xs text-slate-500 uppercase font-medium">Live Files</div>
                  <div className="text-2xl font-bold text-brand-600 mt-1">{formatBytes(stats?.storage?.liveBytes)}</div>
                </div>
                <div className="bg-white p-5 rounded-2xl border border-slate-200/90">
                  <div className="text-xs text-slate-500 uppercase font-medium">Version History</div>
                  <div className="text-2xl font-bold text-amber-600 mt-1">{formatBytes(stats?.storage?.versionsBytes)}</div>
                  <div className="text-xs text-slate-400 mt-1">{stats?.totalVersions} saved versions</div>
                </div>
                <div className="bg-white p-5 rounded-2xl border border-slate-200/90">
                  <div className="text-xs text-slate-500 uppercase font-medium">Backups</div>
                  <div className="text-2xl font-bold text-emerald-600 mt-1">{formatBytes(stats?.storage?.backupsBytes)}</div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/90 p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Server Backups</h2>
                    <p className="text-xs text-slate-500">Creates a full ZIP archive of SQLite database, files, and versions in storage/backups/</p>
                  </div>
                  <button
                    onClick={handleCreateBackup}
                    disabled={creatingBackup}
                    className="px-4 py-2 bg-brand-500 hover:bg-brand-600 text-white rounded-xl text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <Archive size={16} />
                    <span>{creatingBackup ? 'Creating Backup...' : 'Create Backup Now'}</span>
                  </button>
                </div>

                {backups.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-400">No backups created yet</div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {backups.map((b) => (
                      <div key={b.name} className="py-3 flex items-center justify-between">
                        <div>
                          <div className="text-sm font-medium text-slate-800">{b.name}</div>
                          <div className="text-xs text-slate-500">{formatBytes(b.size)} · {formatDate(b.created_at)}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <a
                            href={getBackupDownloadUrl(b.name)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
                          >
                            <Download size={14} />
                            <span>Download</span>
                          </a>
                          <button
                            onClick={() => handleDeleteBackup(b.name)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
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
          )}

          {/* ACTIVITY HISTORY TAB */}
          {tab === 'activity' && (
            <div className="bg-white rounded-2xl border border-slate-200/90 overflow-x-auto">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-600">System Activity Logs ({activity.length})</span>
                {activity.length > 0 && (
                  <button
                    onClick={handleClearAllActivity}
                    className="px-3 py-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Trash2 size={13} />
                    <span>Clear All</span>
                  </button>
                )}
              </div>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                    <th className="py-3 pl-4 pr-2">Time</th>
                    <th className="py-3 px-3">User</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Target</th>
                    <th className="py-3 px-3">Details</th>
                    <th className="py-3 pr-4 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {activity.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pl-4 pr-2 text-slate-500 whitespace-nowrap">{formatDate(log.created_at)}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{log.full_name || log.username || 'System'}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {log.action.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{log.target_name || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-500">{log.details || '—'}</td>
                      <td className="py-2.5 pr-4 text-right">
                        <button
                          onClick={() => handleDeleteActivity(log.id)}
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
        </>
      )}

      {/* Confirm Storage Migration Modal */}
      {confirmMoveOpen && storageLoc && (
        <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-slate-900 mb-2">Confirm Storage Location Change</h3>
            <p className="text-xs text-slate-600 mb-3">
              Your files and database are currently stored at:
            </p>
            <div className="p-2.5 rounded-lg bg-slate-100 font-mono text-xs text-slate-800 mb-3 break-all">
              {storageLoc.currentPath}
            </div>
            <p className="text-xs text-slate-600 mb-1">Are you sure you want to move all files, version history, backups, and the SQLite database to:</p>
            <div className="p-2.5 rounded-lg bg-brand-50 border border-brand-200 font-mono text-xs text-brand-800 mb-4 break-all">
              {newStoragePath}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={migratingStorage}
                onClick={() => setConfirmMoveOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-300 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={migratingStorage}
                onClick={handleConfirmMoveStorage}
                className="px-4 py-2 text-sm rounded-lg bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50"
              >
                {migratingStorage ? 'Moving Files & DB...' : 'Yes, Move & Restart'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Employee Modal */}
      {userModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-900">
                {userModal.mode === 'create' ? 'Add Employee' : 'Edit Employee'}
              </h3>
              <button onClick={() => setUserModal(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-3.5">
              {userModal.mode === 'create' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    value={formState.username}
                    onChange={(e) => setFormState({ ...formState, username: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={formState.fullName}
                  onChange={(e) => setFormState({ ...formState, fullName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={formState.email}
                    onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    value={formState.department}
                    onChange={(e) => setFormState({ ...formState, department: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={formState.role}
                    onChange={(e) => setFormState({ ...formState, role: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    <option value="employee">Employee</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quota (GB)</label>
                  <input
                    type="number"
                    min="1"
                    value={formState.storageQuotaGb}
                    onChange={(e) => setFormState({ ...formState, storageQuotaGb: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>

              {userModal.mode === 'create' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Initial Password (min 6 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={formState.password}
                    onChange={(e) => setFormState({ ...formState, password: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setUserModal(null)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 hover:bg-slate-50">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-sm rounded-lg bg-brand-500 text-white hover:bg-brand-600">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
