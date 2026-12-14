'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UIState {
  pincode: string | null; city: string | null; setLocation: (pincode: string, city: string | null) => void;
  recent: string[]; pushRecent: (q: string) => void; removeRecent: (q: string) => void; clearRecent: () => void;
  compare: { id: string; title: string; image: string | null; category?: string }[]; toggleCompare: (p: { id: string; title: string; image: string | null }) => void; clearCompare: () => void;
  viewed: string[]; pushViewed: (id: string) => void;
  theme: 'light' | 'dark'; setTheme: (t: 'light' | 'dark') => void;
  login: { open: boolean; next?: string }; openLogin: (next?: string) => void; closeLogin: () => void;
  toast: { id: number; text: string; tone?: 'ok' | 'err' } | null; notify: (text: string, tone?: 'ok' | 'err') => void;
}

export const useUI = create<UIState>()(persist((set, get) => ({
  pincode: null, city: null, setLocation: (pincode, city) => set({ pincode, city }),
  recent: [], pushRecent: (q) => set({ recent: [q, ...get().recent.filter((x) => x !== q)].slice(0, 8) }),
  removeRecent: (q) => set({ recent: get().recent.filter((x) => x !== q) }), clearRecent: () => set({ recent: [] }),
  compare: [],
  toggleCompare: (p) => {
    const c = get().compare;
    if (c.some((x) => x.id === p.id)) return set({ compare: c.filter((x) => x.id !== p.id) });
    if (c.length >= 4) return get().notify('You can compare up to 4 products', 'err');
    set({ compare: [...c, p] });
  },
  clearCompare: () => set({ compare: [] }),
  viewed: [], pushViewed: (id) => set({ viewed: [id, ...get().viewed.filter((x) => x !== id)].slice(0, 12) }),
  theme: 'light', setTheme: (theme) => { set({ theme }); document.documentElement.classList.toggle('dark', theme === 'dark'); },
  login: { open: false }, openLogin: (next) => set({ login: { open: true, next } }), closeLogin: () => set({ login: { open: false } }),
  toast: null, notify: (text, tone = 'ok') => { const id = Date.now(); set({ toast: { id, text, tone } }); setTimeout(() => { if (get().toast?.id === id) set({ toast: null }); }, 3000); },
}), { name: 'kz-ui', partialize: (s) => ({ pincode: s.pincode, city: s.city, recent: s.recent, compare: s.compare, viewed: s.viewed, theme: s.theme }) }));
