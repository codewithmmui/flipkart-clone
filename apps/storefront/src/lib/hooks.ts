'use client';
import { useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api';
import { useUI } from './store';
import type { Cart, User } from './types';

const noSubscribe = () => () => undefined;
/** false on the server and during hydration, true afterwards. */
export function useHydrated() {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

/**
 * Session data (who is signed in, what is in the cart) only exists in the browser. Until hydration
 * finishes, report it as still loading, exactly as the server rendered it. Otherwise a query that
 * resolves before a Suspense boundary hydrates makes the first client render differ from the HTML.
 */
function untilHydrated<T extends { data: unknown }>(q: T, hydrated: boolean): T {
  return hydrated ? q : ({ ...q, data: undefined, isLoading: true, isPending: true } as T);
}

export function useMe() {
  const q = useQuery({ queryKey: ['me'], queryFn: () => api<{ user: User | null }>('/auth/me').then((r) => r.user), staleTime: 60_000 });
  return untilHydrated(q, useHydrated());
}

export function useCart() {
  const q = useQuery({ queryKey: ['cart'], queryFn: () => api<Cart>('/cart'), staleTime: 15_000 });
  return untilHydrated(q, useHydrated());
}

export function useCartActions() {
  const qc = useQueryClient();
  const notify = useUI((s) => s.notify);
  const set = (c: Cart) => qc.setQueryData(['cart'], c);
  const onError = (e: Error) => notify(e.message, 'err');
  return {
    add: useMutation({ mutationFn: (v: { variantId: string; quantity?: number }) => api<Cart>('/cart/items', { method: 'POST', json: v }), onSuccess: set, onError }),
    update: useMutation({ mutationFn: (v: { id: string; quantity?: number; savedForLater?: boolean }) => api<Cart>(`/cart/items/${v.id}`, { method: 'PATCH', json: { quantity: v.quantity, savedForLater: v.savedForLater } }), onSuccess: set, onError }),
    remove: useMutation({ mutationFn: (id: string) => api<Cart>(`/cart/items/${id}`, { method: 'DELETE' }), onSuccess: (c) => { set(c); notify('Item removed from cart'); }, onError }),
    toWishlist: useMutation({ mutationFn: (id: string) => api<Cart>(`/cart/items/${id}/move-to-wishlist`, { method: 'POST' }), onSuccess: (c) => { set(c); qc.invalidateQueries({ queryKey: ['wishlist-ids'] }); notify('Moved to your Wishlist'); }, onError }),
    coupon: useMutation({ mutationFn: (code: string) => api<Cart>('/cart/coupon', { method: 'POST', json: { code } }), onSuccess: (c) => { set(c); notify(`Coupon ${c.coupon?.code} applied`); } }),
    removeCoupon: useMutation({ mutationFn: () => api<Cart>('/cart/coupon', { method: 'DELETE' }), onSuccess: set, onError }),
    address: useMutation({ mutationFn: (addressId: string) => api<Cart>('/cart/address', { method: 'PUT', json: { addressId } }), onSuccess: set, onError }),
  };
}

export function useWishlist() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const { notify, openLogin } = useUI();
  const ids = useQuery({ queryKey: ['wishlist-ids'], queryFn: () => api<string[]>('/wishlist/ids'), enabled: !!me, staleTime: 60_000 });
  const toggle = useMutation({
    mutationFn: async (productId: string) => {
      const has = ids.data?.includes(productId);
      await api(`/wishlist/${productId}`, { method: has ? 'DELETE' : 'POST' });
      return !has;
    },
    onSuccess: (added) => { qc.invalidateQueries({ queryKey: ['wishlist-ids'] }); qc.invalidateQueries({ queryKey: ['wishlist'] }); notify(added ? 'Added to your Wishlist' : 'Removed from your Wishlist'); },
    onError: (e: Error) => notify(e.message, 'err'),
  });
  return {
    has: (id: string) => !!ids.data?.includes(id),
    toggle: (id: string) => (me ? toggle.mutate(id) : openLogin()),
  };
}

export function useLogout() {
  const qc = useQueryClient();
  return async () => { await api('/auth/logout', { method: 'POST' }).catch(() => undefined); qc.clear(); window.location.href = '/'; };
}

export { ApiError };
