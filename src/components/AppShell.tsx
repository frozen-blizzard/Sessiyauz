import React, { useState } from 'react';
import {
  BookOpen,
  FileUp,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCircle2,
  X,
} from 'lucide-react';
import { BRAND_LOGO_URL, t } from '../i18n';
import type { AppPage, UserProfile } from '../types/models';

interface AppShellProps {
  currentPage: AppPage;
  profile: UserProfile | null;
  isGuest: boolean;
  onNavigate: (page: AppPage) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function AppShell({
  currentPage,
  profile,
  isGuest,
  onNavigate,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const copy = t(profile?.language ?? 'uz');

  const navItems: Array<{ page: AppPage; label: string; icon: React.ReactNode }> = [
    { page: 'dashboard', label: copy.nav.dashboard, icon: <LayoutDashboard className="w-4 h-4" /> },
    { page: 'upload', label: copy.nav.upload, icon: <FileUp className="w-4 h-4" /> },
    { page: 'library', label: copy.nav.library, icon: <BookOpen className="w-4 h-4" /> },
    { page: 'profile', label: copy.nav.profile, icon: <UserCircle2 className="w-4 h-4" /> },
  ];

  const isNavActive = (page: AppPage) => {
    if (currentPage === page) return true;
    if (page === 'upload' && (currentPage === 'processing' || currentPage === 'verify' || currentPage === 'configure')) {
      return true;
    }
    if (page === 'library' && (currentPage === 'test' || currentPage === 'results')) {
      return true;
    }
    return false;
  };

  const handleNav = (page: AppPage) => {
    setMobileMenuOpen(false);
    onNavigate(page);
  };

  return (
    <div className="min-h-screen bg-[#FAF9FE] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-[#EAE3F7] sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-[#F1ECFA]">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <img
              src={BRAND_LOGO_URL}
              alt="Sessiya Uz logotipi"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover shrink-0 transition-transform duration-150 group-hover:scale-105"
            />
            <span className="font-display text-lg font-extrabold tracking-tight text-[#2E1259] whitespace-nowrap">
              {copy.brand}
            </span>
          </button>
        </div>

        <nav className="flex-1 px-4 py-5 space-y-1" aria-label="Asosiy menyu">
          {navItems.map((item) => {
            const active = isNavActive(item.page);
            return (
              <button
                key={item.page}
                type="button"
                onClick={() => handleNav(item.page)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#EDE8F8] text-[#3B1870] font-semibold'
                    : 'text-[#5A4C78] hover:bg-[#F6F3FC] hover:text-[#2E1259]'
                }`}
              >
                <span className={active ? 'text-[#4A1F91]' : 'text-[#8373A5]'}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#F1ECFA] space-y-3">
          {isGuest && (
            <div className="px-3 py-2.5 rounded-xl bg-[#FEF7E0] text-[#8A5A00] text-xs leading-relaxed">
              <p className="font-semibold">Sinov rejimi (mahalliy)</p>
              <p className="mt-0.5 text-[#9A6810]">Bulutga saqlash uchun Google bilan kiring.</p>
            </div>
          )}

          <div className="px-2">
            <p className="text-sm font-semibold text-[#210B42] truncate">
              {profile?.displayName || 'Talaba'}
            </p>
            <p className="text-xs text-[#736593] truncate tabular-nums">
              AI kvota: {profile?.aiUsedThisMonth ?? 0} / {profile?.aiMonthlyLimit ?? 50}
            </p>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-[#6B5D8A] hover:bg-[#FDF2F8] hover:text-[#BE185D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{isGuest ? 'Kirish sahifasiga' : copy.nav.logout}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header (compact, well under 15% viewport height) */}
      <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EAE3F7] px-4 py-3 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 cursor-pointer"
        >
          <img
            src={BRAND_LOGO_URL}
            alt="Sessiya Uz logotipi"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover shrink-0"
          />
          <span className="font-display text-base font-extrabold tracking-tight text-[#2E1259] whitespace-nowrap">
            {copy.brand}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label={mobileMenuOpen ? 'Menyuni yopish' : 'Menyuni ochish'}
          className="p-2 rounded-xl text-[#3B1870] hover:bg-[#EDE8F8] transition-colors cursor-pointer"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-[#210B42]/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[85vw] bg-white h-full flex flex-col p-5 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#F1ECFA]">
              <div className="flex items-center gap-2.5">
                <img
                  src={BRAND_LOGO_URL}
                  alt="Sessiya Uz logotipi"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-xl object-cover"
                />
                <span className="font-display font-extrabold text-[#2E1259]">{copy.brand}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Yopish"
                className="p-1.5 rounded-lg text-[#5A4C78] hover:bg-[#F1ECFA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-1">
              {navItems.map((item) => {
                const active = isNavActive(item.page);
                return (
                  <button
                    key={item.page}
                    type="button"
                    onClick={() => handleNav(item.page)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EDE8F8] text-[#3B1870] font-semibold'
                        : 'text-[#5A4C78] hover:bg-[#F6F3FC]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onLogout();
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-sm font-medium text-[#BE185D] bg-[#FDF2F8] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{isGuest ? 'Kirish sahifasiga' : copy.nav.logout}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8">
          {children}
        </div>
      </main>
    </div>
  );
}
