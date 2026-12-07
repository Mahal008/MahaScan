import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  Camera,
  FilePlus,
  RefreshCw,
  Edit3,
  Grid,
  Minimize2,
  ShieldCheck,
  LayoutGrid,
  Home,
  ScanText,
} from 'lucide-react';

const NAV_ITEMS = [
  { label: 'Home', path: '/', icon: Home },
  { label: 'Scan', path: '/scan', icon: Camera },
  { label: 'Create PDF', path: '/create-pdf', icon: FilePlus },
  { label: 'Convert', path: '/convert', icon: RefreshCw },
  { label: 'Edit PDF', path: '/edit-pdf', icon: Edit3 },
  { label: 'Organize PDF', path: '/organize-pdf', icon: Grid },
  { label: 'Compress PDF', path: '/compress-pdf', icon: Minimize2 },
  { label: 'Protect & Sign', path: '/protect-sign', icon: ShieldCheck },
  { label: 'All Tools', path: '/tools', icon: LayoutGrid },
];

export const Navbar: React.FC = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onCloseOverlay = (e: Event) => {
      if (mobileOpen) {
        e.preventDefault();
        setMobileOpen(false);
      }
    };
    window.addEventListener('mahal-close-overlay', onCloseOverlay);
    return () => window.removeEventListener('mahal-close-overlay', onCloseOverlay);
  }, [mobileOpen]);

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-sm no-print pt-[env(safe-area-inset-top)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Official Brand Logo + Mahal Scan Name */}
          <Link
            to="/"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 group focus:outline-none"
          >
            <img
              src="/assets/mahal-scan-logo.png"
              alt="Mahal Scan Official Emblem"
              className="h-10 w-auto object-contain select-none transition-transform duration-200 group-hover:scale-105"
            />
            <div className="flex flex-col">
              <span className="text-xl font-extrabold tracking-tight text-navy-900 leading-none">
                Mahal <span className="text-royal-600">Scan</span>
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 mt-0.5 hidden sm:inline">
                Document Platform
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden xl:flex items-center gap-1" aria-label="Primary Navigation">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.path);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-royal-50 text-royal-700 font-semibold'
                      : 'text-slate-700 hover:text-navy-900 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Desktop Right Quick Actions */}
          <div className="hidden md:flex items-center gap-2.5">
            <Link
              to="/ocr"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                location.pathname.startsWith('/ocr')
                  ? 'border-brandCyan-500 bg-brandCyan-50 text-brandCyan-700'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ScanText className="w-3.5 h-3.5 text-brandCyan-600" />
              <span>OCR</span>
            </Link>
            <Link
              to="/scan"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-royal-600 hover:bg-royal-700 text-white shadow-sm transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Scan Now</span>
            </Link>
          </div>

          {/* Mobile Menu Button */}
          <div className="flex xl:hidden items-center gap-2">
            <Link
              to="/scan"
              onClick={() => setMobileOpen(false)}
              className="md:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-royal-600 text-white"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Scan</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="p-2 rounded-lg text-slate-700 hover:bg-slate-100 focus:outline-none"
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="xl:hidden border-t border-slate-200 bg-white px-4 pt-3 pb-6 space-y-2 shadow-lg">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.path);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-royal-50 text-royal-700 font-semibold border border-royal-200'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-royal-600' : 'text-slate-500'}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <Link
              to="/ocr"
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                location.pathname.startsWith('/ocr')
                  ? 'bg-brandCyan-50 text-brandCyan-700 font-semibold border border-brandCyan-200'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ScanText className="w-4 h-4 text-brandCyan-600" />
              <span>OCR Text Extraction</span>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};
