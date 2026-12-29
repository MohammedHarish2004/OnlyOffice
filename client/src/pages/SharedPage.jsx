import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useSocket } from '../context/SocketContext';
import FileBrowser from '../components/FileBrowser';
import OnlyOfficeModal from '../components/OnlyOfficeModal';
import PreviewModal from '../components/PreviewModal';
import VersionHistoryModal from '../components/VersionHistoryModal';

export default function SharedPage() {
  const navigate = useNavigate();
  const { subscribe } = useSocket();
  const [data, setData] = useState({ folders: [], files: [] });
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('list');
  const [ooFile, setOoFile] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [versionFile, setVersionFile] = useState(null);

  const loadShared = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest('/sharing/shared-with-me');
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadShared(false);
    return subscribe(() => loadShared(true));
  }, [subscribe]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5">
        <Users size={22} className="text-brand-500" />
        <div>
          <h1 className="text-xl font-bold text-slate-900">Shared With Me</h1>
          <p className="text-xs text-slate-500">Files and folders shared with you by colleagues</p>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading shared items...</div>
      ) : (
        <FileBrowser
          folders={data.folders}
          files={data.files}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onOpenFolder={(folder) => navigate(`/files/${folder.id}`)}
          onOpenOnlyOffice={(file) => setOoFile(file)}
          onPreviewFile={(file) => setPreviewFile(file)}
          onVersionHistory={(file) => setVersionFile(file)}
          emptyMessage="Nothing has been shared with you yet"
        />
      )}

      {ooFile && <OnlyOfficeModal file={ooFile} onClose={() => setOoFile(null)} onSaved={loadShared} />}
      {previewFile && <PreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />}
      {versionFile && <VersionHistoryModal file={versionFile} onClose={() => setVersionFile(null)} onRestored={loadShared} />}
    </div>
  );
}
