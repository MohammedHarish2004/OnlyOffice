import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { Bell, X } from 'lucide-react';
import { useAuth } from './AuthContext';
import { getToken } from '../api/client';

const SocketContext = createContext({ connected: false, lastUpdate: null, subscribe: () => () => {} });

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [toast, setToast] = useState(null);
  const listenersRef = useRef(new Set());
  const socketRef = useRef(null);

  useEffect(() => {
    const token = getToken();
    if (!user || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnected(false);
      return;
    }

    const socket = io({
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('drive:update', (payload) => {
      setLastUpdate(payload);
      listenersRef.current.forEach((cb) => {
        try { cb(payload); } catch (_) {}
      });
    });

    socket.on('share:notification', (payload) => {
      if (payload.action === 'item_shared') {
        setToast({
          title: `${payload.actorName || 'A colleague'} shared "${payload.targetName}"`,
          subtitle: `Permission: ${payload.permission}`,
        });
      } else if (payload.action === 'share_revoked') {
        setToast({
          title: `Access removed for "${payload.targetName}"`,
          subtitle: 'Updated by owner',
        });
      }
      setTimeout(() => setToast(null), 5000);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user?.id]);

  const subscribe = useCallback((cb) => {
    listenersRef.current.add(cb);
    return () => listenersRef.current.delete(cb);
  }, []);

  return (
    <SocketContext.Provider value={{ connected, lastUpdate, subscribe }}>
      {children}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-slate-700 flex items-start gap-3 max-w-sm">
          <Bell size={18} className="text-brand-400 shrink-0 mt-0.5" />
          <div className="text-xs flex-1">
            <div className="font-semibold">{toast.title}</div>
            <div className="text-slate-300 mt-0.5 capitalize">{toast.subtitle}</div>
          </div>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
