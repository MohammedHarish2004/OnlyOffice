import React, { useEffect, useState, useRef } from 'react';
import { X, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useSocket } from '../context/SocketContext';

function loadDocsApiScript(scriptUrl) {
  return new Promise((resolve, reject) => {
    if (window.DocsAPI) return resolve();

    let script = document.querySelector(`script[src="${scriptUrl}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = scriptUrl;
      script.async = true;
      document.body.appendChild(script);
    }

    const startedAt = Date.now();
    const poll = setInterval(() => {
      if (window.DocsAPI) {
        clearInterval(poll);
        resolve();
      } else if (Date.now() - startedAt > 15000) {
        clearInterval(poll);
        reject(new Error(`Could not connect to ONLYOFFICE server at ${scriptUrl}. Ensure Docker Desktop & ONLYOFFICE container are running.`));
      }
    }, 100);

    script.addEventListener('error', () => {
      clearInterval(poll);
      reject(new Error(`Could not connect to ONLYOFFICE server at ${scriptUrl}.`));
    }, { once: true });
  });
}

export default function OnlyOfficeModal({ file, onClose, onSaved }) {
  const { subscribe } = useSocket();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('view');
  const [retryCount, setRetryCount] = useState(0);
  const editorRef = useRef(null);
  const modeRef = useRef('view');
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const containerId = `onlyoffice-editor-${file.id}-${retryCount}`;

  useEffect(() => {
    return () => {
      if (onSavedRef.current) onSavedRef.current();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    async function initEditor() {
      try {
        const res = await apiRequest(`/onlyoffice/config/${file.id}`);
        if (cancelled) return;
        setMode(res.mode);
        modeRef.current = res.mode;

        const scriptUrl = `${res.onlyofficeUrl.replace(/\/$/, '')}/web-apps/apps/api/documents/api.js`;
        await loadDocsApiScript(scriptUrl);
        if (cancelled) return;

        // Wait one tick to ensure the fresh containerId div is mounted in the DOM
        await new Promise((r) => setTimeout(r, 80));
        if (cancelled) return;

        const targetEl = document.getElementById(containerId);
        if (!targetEl) {
          throw new Error('Editor container failed to mount. Please click Reload.');
        }

        const docEditor = new window.DocsAPI.DocEditor(containerId, {
          ...res.config,
          width: '100%',
          height: '100%',
          events: {
            onDocumentReady: () => {
              if (!cancelled) setLoading(false);
            },
            onError: (event) => {
              if (!cancelled) {
                setLoading(false);
                setError(`ONLYOFFICE error (${event?.data?.errorCode || 'unknown'}): ${event?.data?.errorDescription || 'Failed to load document'}`);
              }
            },
          },
        });
        editorRef.current = docEditor;
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
          setLoading(false);
        }
      }
    }

    initEditor();

    return () => {
      cancelled = true;
      if (editorRef.current && typeof editorRef.current.destroyEditor === 'function') {
        try {
          editorRef.current.destroyEditor();
        } catch (_) {}
        editorRef.current = null;
      }
    };
  }, [file.id, retryCount, containerId]);

  // Automatically close or upgrade editor if permission changes in real time
  useEffect(() => {
    return subscribe(async (payload) => {
      if (!payload || (payload.action !== 'item_shared' && payload.action !== 'share_revoked')) return;
      const isDirectFile = payload.itemType === 'file' && payload.itemId === file.id;
      const isFolderShare = payload.itemType === 'folder';
      if (!isDirectFile && !isFolderShare) return;

      if (isDirectFile && payload.action === 'item_shared' && payload.permission === 'viewer' && modeRef.current === 'edit') {
        if (editorRef.current && typeof editorRef.current.destroyEditor === 'function') {
          try { editorRef.current.destroyEditor(); } catch (_) {}
          editorRef.current = null;
        }
        alert('Your permission for this file was changed to Viewer. The editor has been closed.');
        onClose();
        return;
      }

      try {
        const res = await apiRequest(`/onlyoffice/config/${file.id}`);
        if (modeRef.current === 'edit' && res.mode !== 'edit') {
          if (editorRef.current && typeof editorRef.current.destroyEditor === 'function') {
            try { editorRef.current.destroyEditor(); } catch (_) {}
            editorRef.current = null;
          }
          alert('Your permission for this file was changed to Viewer. The editor has been closed.');
          onClose();
        } else if (modeRef.current === 'view' && res.mode === 'edit') {
          if (editorRef.current && typeof editorRef.current.destroyEditor === 'function') {
            try { editorRef.current.destroyEditor(); } catch (_) {}
            editorRef.current = null;
          }
          alert('Your permission for this file was upgraded to Editor. Please reopen the file to edit.');
          onClose();
        }
      } catch {
        if (editorRef.current && typeof editorRef.current.destroyEditor === 'function') {
          try { editorRef.current.destroyEditor(); } catch (_) {}
          editorRef.current = null;
        }
        alert('Your access to this file was removed. The editor has been closed.');
        onClose();
      }
    });
  }, [file.id, subscribe, onClose]);

  return (
    <div className="fixed inset-0 !m-0 z-50 bg-slate-900/95 flex flex-col">
      <div className="h-12 bg-slate-900 text-white px-4 flex items-center justify-between shrink-0 border-b border-slate-700">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-medium text-sm truncate">{file.name}</span>
          <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
            mode === 'edit' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'
          }`}>
            {mode === 'edit' ? 'Collaborative Editing' : 'View Only'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setRetryCount((c) => c + 1)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
            title="Reload ONLYOFFICE editor"
          >
            <RefreshCw size={14} />
            <span>Reload</span>
          </button>
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
          >
            <X size={15} />
            <span>Close Editor</span>
          </button>
        </div>
      </div>

      <div className="flex-1 relative bg-slate-100">
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-white z-10 p-4 text-center">
            <Loader2 size={32} className="animate-spin text-brand-500 mb-3" />
            <p className="text-sm text-slate-700 font-medium">Opening {file.name}...</p>
          </div>
        )}

        {error ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white p-6">
            <div className="max-w-md text-center">
              <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-4">
                <AlertTriangle size={24} />
              </div>
              <h4 className="text-base font-semibold text-slate-900 mb-2">ONLYOFFICE Editor Error</h4>
              <p className="text-sm text-slate-600 mb-4">{error}</p>
              <div className="flex items-center justify-center gap-2">
                <button
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200"
                >
                  Retry
                </button>
                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-brand-500 text-white rounded-lg text-sm font-medium hover:bg-brand-600"
                >
                  Back to Files
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div key={containerId} id={containerId} className="w-full h-full" />
        )}
      </div>
    </div>
  );
}
