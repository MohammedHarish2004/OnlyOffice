import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { apiRequest } from '../api/client';
import FileBrowser from '../components/FileBrowser';
import OnlyOfficeModal from '../components/OnlyOfficeModal';
import PreviewModal from '../components/PreviewModal';
import VersionHistoryModal from '../components/VersionHistoryModal';

export default function SearchPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const query = searchParams.get('q') || '';
  const [data, setData] = useState({ folders: [], files: [] });
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState('list');
  const [ooFile, setOoFile] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [versionFile, setVersionFile] = useState(null);

  const runSearch = async () => {
    if (!query.trim()) {
      setData({ folders: [], files: [] });
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest(`/search?q=${encodeURIComponent(query.trim())}`);
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch();
  }, [query]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5">
        <Search size={22} className="text-brand-500" />
        <div>
          <h1 className="text-xl font-bold text-slate-900">Search Results</h1>
          <p className="text-xs text-slate-500">Showing matches for "{query}"</p>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Searching...</div>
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
          emptyMessage={`No files or folders match "${query}"`}
        />
      )}

      {ooFile && <OnlyOfficeModal file={ooFile} onClose={() => setOoFile(null)} onSaved={runSearch} />}
      {previewFile && <PreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />}
      {versionFile && <VersionHistoryModal file={versionFile} onClose={() => setVersionFile(null)} onRestored={runSearch} />}
    </div>
  );
}
