import React, { useState, useRef, useEffect } from 'react';
import {
  LayoutGrid,
  List,
  MoreVertical,
  Download,
  Share2,
  Pencil,
  FolderInput,
  Trash2,
  History,
  Eye,
  FileEdit,
  ArrowUpDown,
  UploadCloud,
  Users,
} from 'lucide-react';
import { FileIcon } from './FileIcon';
import { formatBytes, formatDate, getDownloadUrl } from '../api/client';

export default function FileBrowser({
  folders = [],
  files = [],
  viewMode = 'list',
  onViewModeChange,
  sortField = 'name',
  sortOrder = 'asc',
  onSortChange,
  onOpenFolder,
  onOpenOnlyOffice,
  onPreviewFile,
  onShareItem,
  onVersionHistory,
  onRenameItem,
  onMoveItem,
  onDeleteItem,
  onUploadFiles,
  canUpload = false,
  emptyMessage = 'This folder is empty',
}) {
  const [openMenuKey, setOpenMenuKey] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const menuContainerRef = useRef(null);

  useEffect(() => {
    const close = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setOpenMenuKey(null);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const handleDragOver = (e) => {
    if (!canUpload || !onUploadFiles) return;
    e.preventDefault();
    setDragActive(true);
  };

  const handleDragLeave = (e) => {
    if (!canUpload) return;
    e.preventDefault();
    setDragActive(false);
  };

  const handleDrop = (e) => {
    if (!canUpload || !onUploadFiles) return;
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleItemOpen = (item) => {
    if (item.item_type === 'folder') {
      onOpenFolder && onOpenFolder(item);
    } else if (item.onlyoffice_supported) {
      onOpenOnlyOffice && onOpenOnlyOffice(item);
    } else if (item.preview_type) {
      onPreviewFile && onPreviewFile(item);
    } else {
      window.open(getDownloadUrl(item.id), '_blank');
    }
  };

  const renderMenu = (item) => {
    const key = `${item.item_type}-${item.id}`;
    const isOpen = openMenuKey === key;
    const isOwner = item.permission === 'owner';
    const isEditor = item.permission === 'owner' || item.permission === 'editor';

    return (
      <div className="relative" ref={isOpen ? menuContainerRef : null}>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setOpenMenuKey(isOpen ? null : key);
          }}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
          title="Actions"
        >
          <MoreVertical size={16} />
        </button>

        {isOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 mt-1 w-52 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-40 text-sm"
          >
            {item.item_type === 'file' && item.onlyoffice_supported && (
              <button
                onClick={() => {
                  setOpenMenuKey(null);
                  onOpenOnlyOffice && onOpenOnlyOffice(item);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-brand-600 font-medium hover:bg-brand-50"
              >
                <FileEdit size={15} />
                <span>{isEditor && item.onlyoffice_editable ? 'Edit in ONLYOFFICE' : 'View in ONLYOFFICE'}</span>
              </button>
            )}

            {item.item_type === 'file' && item.preview_type && (
              <button
                onClick={() => {
                  setOpenMenuKey(null);
                  onPreviewFile && onPreviewFile(item);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
              >
                <Eye size={15} />
                <span>Preview</span>
              </button>
            )}

            {item.item_type === 'file' && (
              <a
                href={getDownloadUrl(item.id)}
                onClick={() => setOpenMenuKey(null)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
              >
                <Download size={15} />
                <span>Download</span>
              </a>
            )}

            {isOwner && onShareItem && (
              <button
                onClick={() => {
                  setOpenMenuKey(null);
                  onShareItem(item);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
              >
                <Share2 size={15} />
                <span>Share</span>
              </button>
            )}

            {item.item_type === 'file' && onVersionHistory && (
              <button
                onClick={() => {
                  setOpenMenuKey(null);
                  onVersionHistory(item);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
              >
                <History size={15} />
                <span>Version History</span>
              </button>
            )}

            {isEditor && onRenameItem && (
              <button
                onClick={() => {
                  setOpenMenuKey(null);
                  onRenameItem(item);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
              >
                <Pencil size={15} />
                <span>Rename</span>
              </button>
            )}

            {isEditor && onMoveItem && (
              <button
                onClick={() => {
                  setOpenMenuKey(null);
                  onMoveItem(item);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
              >
                <FolderInput size={15} />
                <span>Move</span>
              </button>
            )}

            {isOwner && onDeleteItem && (
              <button
                onClick={() => {
                  setOpenMenuKey(null);
                  onDeleteItem(item);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-rose-600 hover:bg-rose-50 border-t border-slate-100 mt-1 pt-2"
              >
                <Trash2 size={15} />
                <span>Move to Trash</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const allItems = [...folders, ...files];

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex-1 flex flex-col min-h-[300px]"
    >
      {/* Drag & Drop Overlay */}
      {dragActive && (
        <div className="absolute inset-0 z-30 bg-brand-50/90 border-2 border-dashed border-brand-500 rounded-2xl flex flex-col items-center justify-center pointer-events-none">
          <UploadCloud size={48} className="text-brand-500 mb-2" />
          <p className="text-base font-semibold text-brand-700">Drop files here to upload</p>
        </div>
      )}

      {/* Toolbar: Sort & View Mode */}
      <div className="flex items-center justify-between mb-3">
        <div className="text-xs text-slate-500">
          {folders.length} {folders.length === 1 ? 'folder' : 'folders'}, {files.length} {files.length === 1 ? 'file' : 'files'}
        </div>

        <div className="flex items-center gap-2">
          {onSortChange && (
            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs">
              <ArrowUpDown size={13} className="text-slate-400" />
              <select
                value={sortField}
                onChange={(e) => onSortChange(e.target.value, sortOrder)}
                className="bg-transparent outline-none text-slate-700 font-medium"
              >
                <option value="name">Name</option>
                <option value="updated_at">Modified</option>
                <option value="size">Size</option>
                <option value="extension">Type</option>
              </select>
              <button
                onClick={() => onSortChange(sortField, sortOrder === 'asc' ? 'desc' : 'asc')}
                className="px-1.5 py-0.5 rounded hover:bg-slate-100 text-slate-500 uppercase font-semibold"
                title="Toggle sort direction"
              >
                {sortOrder}
              </button>
            </div>
          )}

          {onViewModeChange && (
            <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
              <button
                onClick={() => onViewModeChange('list')}
                className={`p-1.5 rounded-md ${viewMode === 'list' ? 'bg-slate-100 text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
                title="List view"
              >
                <List size={15} />
              </button>
              <button
                onClick={() => onViewModeChange('grid')}
                className={`p-1.5 rounded-md ${viewMode === 'grid' ? 'bg-slate-100 text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
                title="Grid view"
              >
                <LayoutGrid size={15} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Empty State */}
      {allItems.length === 0 ? (
        <div className="flex-1 bg-white rounded-2xl border border-slate-200/80 flex flex-col items-center justify-center py-16 px-4 text-center">
          <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
            <UploadCloud size={26} />
          </div>
          <p className="text-sm font-medium text-slate-700">{emptyMessage}</p>
          {canUpload && (
            <p className="text-xs text-slate-400 mt-1">Drag and drop files here, or click Upload above</p>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        /* Grid View */
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {allItems.map((item) => (
            <div
              key={`${item.item_type}-${item.id}`}
              onDoubleClick={() => handleItemOpen(item)}
              onClick={() => item.item_type === 'folder' && handleItemOpen(item)}
              className="group bg-white rounded-xl border border-slate-200/90 hover:border-brand-300 hover:shadow-sm p-3.5 cursor-pointer transition-all flex flex-col justify-between"
            >
              <div className="flex items-start justify-between mb-3">
                <div className="p-2.5 rounded-xl bg-slate-50 group-hover:bg-brand-50/50 transition-colors">
                  <FileIcon item={item} size={28} />
                </div>
                {renderMenu(item)}
              </div>
              <div>
                <div className="text-sm font-medium text-slate-800 truncate" title={item.name}>
                  {item.name}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                  <span>{item.item_type === 'folder' ? 'Folder' : formatBytes(item.size)}</span>
                  {item.share_count > 0 && <Users size={12} className="text-brand-500" title="Shared" />}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* List View */
        <div className="bg-white rounded-2xl border border-slate-200/90 overflow-visible">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/70">
                <th className="py-3 pl-4 pr-2">Name</th>
                <th className="py-3 px-3 hidden sm:table-cell">Modified</th>
                <th className="py-3 px-3 hidden md:table-cell">Type</th>
                <th className="py-3 px-3 hidden sm:table-cell">Size</th>
                <th className="py-3 px-3 hidden lg:table-cell">Sharing</th>
                <th className="py-3 pr-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {allItems.map((item) => (
                <tr
                  key={`${item.item_type}-${item.id}`}
                  onDoubleClick={() => handleItemOpen(item)}
                  onClick={() => item.item_type === 'folder' && handleItemOpen(item)}
                  className="hover:bg-slate-50/90 cursor-pointer transition-colors group"
                >
                  <td className="py-2.5 pl-4 pr-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileIcon item={item} size={20} className="shrink-0" />
                      <span className="font-medium text-slate-800 truncate">{item.name}</span>
                      {item.onlyoffice_supported && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenOnlyOffice && onOpenOnlyOffice(item);
                          }}
                          className="hidden group-hover:inline-flex px-2 py-0.5 rounded bg-brand-50 text-brand-600 text-[11px] font-medium hover:bg-brand-100 shrink-0"
                        >
                          Open
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-500 hidden sm:table-cell whitespace-nowrap">
                    {formatDate(item.updated_at)}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-500 hidden md:table-cell uppercase">
                    {item.item_type === 'folder' ? 'Folder' : (item.extension?.replace('.', '') || 'File')}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-500 hidden sm:table-cell whitespace-nowrap">
                    {item.item_type === 'folder' ? '—' : formatBytes(item.size)}
                  </td>
                  <td className="py-2.5 px-3 text-xs hidden lg:table-cell">
                    {item.permission && item.permission !== 'owner' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-medium capitalize">
                        {item.permission}
                      </span>
                    ) : item.share_count > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">
                        <Users size={11} /> Shared ({item.share_count})
                      </span>
                    ) : (
                      <span className="text-slate-400">Private</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-right">{renderMenu(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
