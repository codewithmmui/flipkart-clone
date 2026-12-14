'use client';
import { BadgePercent, Bell, Image as ImageIcon, LayoutDashboard, LayoutTemplate, MessageSquare, Package, ScrollText, Settings, ShoppingBag, Store, Tags, Timer, Undo2, Users, Headphones, Layers, Gift } from 'lucide-react';
import { DashShell } from '@/components/dash';

const NAV = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { href: '/admin/refunds', label: 'Returns & Refunds', icon: Undo2 },
  { href: '/admin/products', label: 'Products & Inventory', icon: Package },
  { href: '/admin/merch/categories', label: 'Categories', icon: Layers },
  { href: '/admin/merch/brands', label: 'Brands', icon: Tags },
  { href: '/admin/merch/banners', label: 'Banners', icon: ImageIcon },
  { href: '/admin/merch/home-sections', label: 'Homepage Sections', icon: LayoutTemplate },
  { href: '/admin/merch/coupons', label: 'Coupons', icon: BadgePercent },
  { href: '/admin/merch/flash-sales', label: 'Flash Sales', icon: Timer },
  { href: '/admin/merch/offers', label: 'Offers', icon: Gift },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/sellers', label: 'Sellers', icon: Store },
  { href: '/admin/reviews', label: 'Review Moderation', icon: MessageSquare },
  { href: '/admin/tickets', label: 'Support Tickets', icon: Headphones },
  { href: '/admin/notifications', label: 'Notifications', icon: Bell },
  { href: '/admin/audit', label: 'Audit Logs', icon: ScrollText },
  { href: '/admin/settings', label: 'Settings', icon: Settings },
];
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <DashShell title="Admin Console" nav={NAV} role="ADMIN">{children}</DashShell>;
}
