import React, { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useSocket } from '../context/SocketContext';
import FileBrowser from '../components/FileBrowser';
import OnlyOfficeModal from '../components/OnlyOfficeModal';
import PreviewModal from '../components/PreviewModal';
import VersionHistoryModal from '../components/VersionHistoryModal';

export default function RecentPage() {
  const { subscribe } = useSocket();
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('list');
  const [ooFile, setOoFile] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [versionFile, setVersionFile] = useState(null);

  const loadRecent = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest('/search/recent');
      setFiles(res.files || []);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadRecent(false);
    return subscribe(() => loadRecent(true));
  }, [subscribe]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5">
        <Clock size={22} className="text-brand-500" />
        <div>
          <h1 className="text-xl font-bold text-slate-900">Recent Files</h1>
          <p className="text-xs text-slate-500">Files you recently opened, uploaded, or edited</p>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading recent files...</div>
      ) : (
        <FileBrowser
          folders={[]}
          files={files}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onOpenOnlyOffice={(file) => setOoFile(file)}
          onPreviewFile={(file) => setPreviewFile(file)}
          onVersionHistory={(file) => setVersionFile(file)}
          emptyMessage="No recent files yet"
        />
      )}

      {ooFile && <OnlyOfficeModal file={ooFile} onClose={() => setOoFile(null)} onSaved={loadRecent} />}
      {previewFile && <PreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />}
      {versionFile && <VersionHistoryModal file={versionFile} onClose={() => setVersionFile(null)} onRestored={loadRecent} />}
    </div>
  );
}
