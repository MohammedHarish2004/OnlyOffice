import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  FolderPlus,
  Upload,
  FilePlus,
  ChevronRight,
  Home,
} from 'lucide-react';
import { apiRequest, uploadFilesWithProgress } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import FileBrowser from '../components/FileBrowser';
import ShareModal from '../components/ShareModal';
import VersionHistoryModal from '../components/VersionHistoryModal';
import PreviewModal from '../components/PreviewModal';
import OnlyOfficeModal from '../components/OnlyOfficeModal';
import MoveModal from '../components/MoveModal';
import NewDocModal from '../components/NewDocModal';

export default function FilesPage() {
  const { folderId } = useParams();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const { subscribe } = useSocket();
  const fileInputRef = useRef(null);

  const [data, setData] = useState({ folders: [], files: [], breadcrumbs: [], permission: 'owner' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState('list');
  const [sortField, setSortField] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc');
  const [uploadProgress, setUploadProgress] = useState(null);

  // Modals
  const [shareItem, setShareItem] = useState(null);
  const [versionFile, setVersionFile] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [ooFile, setOoFile] = useState(null);
  const [moveItem, setMoveItem] = useState(null);
  const [newDocOpen, setNewDocOpen] = useState(false);

  const loadFolder = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        sort: sortField,
        order: sortOrder,
      });
      if (folderId) qs.set('folderId', folderId);
      const res = await apiRequest(`/folders/contents?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadFolder(false);
  }, [folderId, sortField, sortOrder]);

  useEffect(() => {
    return subscribe(() => {
      loadFolder(true);
      refreshUser();
    });
  }, [folderId, sortField, sortOrder, subscribe]);

  const handleUploadFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setUploadProgress(0);
    try {
      await uploadFilesWithProgress(fileList, folderId || null, (pct) => setUploadProgress(pct));
      await loadFolder();
      refreshUser();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateFolder = async () => {
    const name = window.prompt('Enter new folder name:');
    if (!name || !name.trim()) return;
    setError('');
    try {
      await apiRequest('/folders', {
        method: 'POST',
        body: { name: name.trim(), parentId: folderId ? parseInt(folderId, 10) : null },
      });
      loadFolder();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRenameItem = async (item) => {
    const newName = window.prompt(`Rename "${item.name}" to:`, item.name);
    if (!newName || !newName.trim() || newName.trim() === item.name) return;
    setError('');
    try {
      const endpoint = item.item_type === 'folder' ? `/folders/${item.id}/rename` : `/files/${item.id}/rename`;
      await apiRequest(endpoint, { method: 'PATCH', body: { name: newName.trim() } });
      loadFolder();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteItem = async (item) => {
    if (!window.confirm(`Move "${item.name}" to Trash?`)) return;
    setError('');
    try {
      const endpoint = item.item_type === 'folder' ? `/folders/${item.id}` : `/files/${item.id}`;
      await apiRequest(endpoint, { method: 'DELETE' });
      loadFolder();
      refreshUser();
    } catch (err) {
      setError(err.message);
    }
  };

  const canEditHere = data.permission === 'owner' || data.permission === 'editor';

  return (
    <div className="space-y-4 flex flex-col h-full">
      {/* Header & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Breadcrumbs */}
        <nav className="flex items-center gap-1.5 text-sm flex-wrap">
          <Link to="/files" className="flex items-center gap-1.5 font-semibold text-slate-800 hover:text-brand-600">
            <Home size={16} />
            <span>My Files</span>
          </Link>
          {data.breadcrumbs?.map((crumb) => (
            <React.Fragment key={crumb.id}>
              <ChevronRight size={15} className="text-slate-400" />
              <Link
                to={`/files/${crumb.id}`}
                className="font-medium text-slate-600 hover:text-brand-600 truncate max-w-[180px]"
              >
                {crumb.name}
              </Link>
            </React.Fragment>
          ))}
        </nav>

        {/* Action buttons */}
        {canEditHere && (
          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => handleUploadFiles(Array.from(e.target.files))}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-500 hover:bg-brand-600 text-white rounded-xl text-sm font-medium shadow-sm"
            >
              <Upload size={16} />
              <span>Upload</span>
            </button>
            <button
              onClick={handleCreateFolder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-sm font-medium"
            >
              <FolderPlus size={16} />
              <span>New Folder</span>
            </button>
            <button
              onClick={() => setNewDocOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-sm font-medium"
            >
              <FilePlus size={16} className="text-brand-500" />
              <span>New Document</span>
            </button>
          </div>
        )}
      </div>

      {/* Upload Progress */}
      {uploadProgress !== null && (
        <div className="bg-white border border-brand-200 rounded-xl p-3">
          <div className="flex justify-between text-xs font-medium text-brand-700 mb-1.5">
            <span>Uploading files...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="w-full h-2 bg-brand-100 rounded-full overflow-hidden">
            <div className="h-full bg-brand-500 transition-all" style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500">Loading files...</div>
      ) : (
        <FileBrowser
          folders={data.folders}
          files={data.files}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          sortField={sortField}
          sortOrder={sortOrder}
          onSortChange={(f, o) => {
            setSortField(f);
            setSortOrder(o);
          }}
          onOpenFolder={(folder) => navigate(`/files/${folder.id}`)}
          onOpenOnlyOffice={(file) => setOoFile(file)}
          onPreviewFile={(file) => setPreviewFile(file)}
          onShareItem={(item) => setShareItem(item)}
          onVersionHistory={(file) => setVersionFile(file)}
          onRenameItem={handleRenameItem}
          onMoveItem={(item) => setMoveItem(item)}
          onDeleteItem={handleDeleteItem}
          onUploadFiles={handleUploadFiles}
          canUpload={canEditHere}
        />
      )}

      {shareItem && (
        <ShareModal item={shareItem} onClose={() => setShareItem(null)} onUpdated={loadFolder} />
      )}
      {versionFile && (
        <VersionHistoryModal file={versionFile} onClose={() => setVersionFile(null)} onRestored={loadFolder} />
      )}
      {previewFile && (
        <PreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
      )}
      {ooFile && (
        <OnlyOfficeModal file={ooFile} onClose={() => setOoFile(null)} onSaved={loadFolder} />
      )}
      {moveItem && (
        <MoveModal item={moveItem} onClose={() => setMoveItem(null)} onMoved={loadFolder} />
      )}
      {newDocOpen && (
        <NewDocModal
          folderId={folderId ? parseInt(folderId, 10) : null}
          onClose={() => setNewDocOpen(false)}
          onCreated={(createdFile) => {
            loadFolder();
            setOoFile({ ...createdFile, onlyoffice_supported: true, onlyoffice_editable: true });
          }}
        />
      )}
    </div>
  );
}
