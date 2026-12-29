import React, { useState, useEffect } from 'react';
import { X, Download } from 'lucide-react';
import { getPreviewUrl, getDownloadUrl } from '../api/client';

export default function PreviewModal({ file, onClose }) {
  const [textContent, setTextContent] = useState('');
  const [loadingText, setLoadingText] = useState(false);

  const previewUrl = getPreviewUrl(file.id);
  const category = file.preview_type;

  useEffect(() => {
    if (category === 'text') {
      setLoadingText(true);
      fetch(previewUrl)
        .then((r) => r.text())
        .then((txt) => setTextContent(txt))
        .catch(() => setTextContent('Unable to load text preview.'))
        .finally(() => setLoadingText(false));
    }
  }, [category, previewUrl]);

  return (
    <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center bg-slate-900/75 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="font-medium text-slate-900 truncate pr-4">{file.name}</div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={getDownloadUrl(file.id)}
              className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium hover:bg-brand-600 flex items-center gap-1.5"
            >
              <Download size={14} />
              <span>Download</span>
            </a>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 flex items-center justify-center overflow-auto p-4">
          {category === 'image' && (
            <img src={previewUrl} alt={file.name} className="max-w-full max-h-full object-contain rounded-lg shadow" />
          )}
          {category === 'pdf' && (
            <iframe src={previewUrl} title={file.name} className="w-full h-full rounded-lg bg-white border border-slate-200" />
          )}
          {category === 'video' && (
            <video src={previewUrl} controls className="max-w-full max-h-full rounded-lg shadow bg-black" />
          )}
          {category === 'audio' && (
            <div className="bg-white p-8 rounded-2xl shadow border border-slate-200 w-full max-w-md text-center">
              <div className="text-sm font-medium text-slate-800 mb-4">{file.name}</div>
              <audio src={previewUrl} controls className="w-full" />
            </div>
          )}
          {category === 'text' && (
            <div className="w-full h-full bg-white rounded-lg border border-slate-200 p-4 overflow-auto">
              {loadingText ? (
                <div className="text-sm text-slate-500">Loading...</div>
              ) : (
                <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap">{textContent}</pre>
              )}
            </div>
          )}
          {!category && (
            <div className="text-center text-slate-500">
              <p className="text-sm mb-3">Preview is not available for this file type.</p>
              <a
                href={getDownloadUrl(file.id)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-brand-500 text-white rounded-lg text-sm font-medium hover:bg-brand-600"
              >
                <Download size={16} />
                <span>Download File</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
