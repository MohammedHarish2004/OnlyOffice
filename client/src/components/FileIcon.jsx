import React from 'react';
import {
  Folder,
  FileText,
  FileSpreadsheet,
  Presentation,
  FileImage,
  FileVideo,
  FileAudio,
  FileArchive,
  FileCode,
  File,
} from 'lucide-react';

export function FileIcon({ item, size = 20, className = '' }) {
  if (item.item_type === 'folder') {
    return <Folder size={size} className={`text-amber-500 fill-amber-400/30 ${className}`} />;
  }

  const ext = (item.extension || '').toLowerCase();

  if (['.doc', '.docx', '.odt', '.rtf'].includes(ext)) {
    return <FileText size={size} className={`text-blue-600 ${className}`} />;
  }
  if (['.xls', '.xlsx', '.ods', '.csv'].includes(ext)) {
    return <FileSpreadsheet size={size} className={`text-emerald-600 ${className}`} />;
  }
  if (['.ppt', '.pptx', '.odp'].includes(ext)) {
    return <Presentation size={size} className={`text-orange-600 ${className}`} />;
  }
  if (ext === '.pdf') {
    return <FileText size={size} className={`text-rose-600 ${className}`} />;
  }
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'].includes(ext)) {
    return <FileImage size={size} className={`text-purple-600 ${className}`} />;
  }
  if (['.mp4', '.webm', '.avi', '.mov'].includes(ext)) {
    return <FileVideo size={size} className={`text-pink-600 ${className}`} />;
  }
  if (['.mp3', '.wav', '.ogg'].includes(ext)) {
    return <FileAudio size={size} className={`text-indigo-600 ${className}`} />;
  }
  if (['.zip', '.rar', '.7z', '.tar', '.gz'].includes(ext)) {
    return <FileArchive size={size} className={`text-yellow-700 ${className}`} />;
  }
  if (['.txt', '.md', '.json', '.xml', '.js', '.ts', '.html', '.css', '.log'].includes(ext)) {
    return <FileCode size={size} className={`text-slate-600 ${className}`} />;
  }

  return <File size={size} className={`text-slate-500 ${className}`} />;
}
