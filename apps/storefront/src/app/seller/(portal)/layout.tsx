'use client';
import { BarChart3, LayoutDashboard, MessageSquare, Package, RotateCcw, ShoppingBag } from 'lucide-react';
import { DashShell } from '@/components/dash';

const NAV = [
  { href: '/seller', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/seller/products', label: 'Listings & Inventory', icon: Package },
  { href: '/seller/orders', label: 'Orders', icon: ShoppingBag },
  { href: '/seller/returns', label: 'Returns', icon: RotateCcw },
  { href: '/seller/reviews', label: 'Reviews', icon: MessageSquare },
  { href: '/seller/reports', label: 'Payments & Reports', icon: BarChart3 },
];
export default function SellerLayout({ children }: { children: React.ReactNode }) {
  return <DashShell title="Seller Hub" nav={NAV} role="SELLER">{children}</DashShell>;
}
