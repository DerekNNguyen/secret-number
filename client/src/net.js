import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const KEY = 'secret-number:session';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } };
const clear = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };

export function useGame() {
  const [view, setView] = useState(null);
  const [online, setOnline] = useState(false);
  const [resuming, setResuming] = useState(Boolean(load()));
  const [toast, setToast] = useState(null);
  const sock = useRef(null);
  const offset = useRef(0);
  const toastTimer = useRef(null);

  const flash = useCallback((text) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3800);
  }, []);

  useEffect(() => {
    const s = io({ transports: ['websocket', 'polling'] });
    sock.current = s;
    s.on('connect', () => {
      setOnline(true);
      const ses = load();
      if (!ses) return setResuming(false);
      s.emit('session:resume', ses, (r) => {
        if (!r?.ok) { clear(); setView(null); }
        setResuming(false);
      });
    });
    s.on('disconnect', () => setOnline(false));
    s.on('state', (v) => { offset.current = v.serverTime - Date.now(); setView(v); });
    s.on('session:replaced', () => { clear(); setView(null); flash('This session was opened in another tab.'); });
    return () => s.close();
  }, [flash]);

  const call = useCallback((event, payload) => new Promise((resolve) => {
    sock.current.timeout(8000).emit(event, payload, (err, r) => {
      const res = err ? { ok: false, error: 'No response from the server.' } : r;
      if (!res.ok) flash(res.error || 'Something went wrong.');
      resolve(res);
    });
  }), [flash]);

  const enter = useCallback(async (event, payload) => {
    const r = await call(event, payload);
    if (r.ok) save({ code: r.code, token: r.token });
    return r;
  }, [call]);

  const act = useCallback((type, payload = {}) => call('act', { type, ...payload }), [call]);
  const leave = useCallback(async () => { await act('leave'); clear(); setView(null); }, [act]);
  const now = useCallback(() => Date.now() + offset.current, []);

  return { view, online, resuming, toast, flash, act, leave, now,
    create: (name) => enter('room:create', { name }),
    join: (code, name) => enter('room:join', { code, name }) };
}

export function useNow(now, active = true) {
  const [t, setT] = useState(now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setT(now()), 250);
    return () => clearInterval(id);
  }, [now, active]);
  return t;
}

export function useMedia(query) {
  const [m, setM] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setM(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return m;
}
