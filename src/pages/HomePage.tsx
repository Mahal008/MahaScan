import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Camera,
  FilePlus,
  RefreshCw,
  LayoutGrid,
  ArrowRight,
  ShieldCheck,
  Clock,
  Sparkles,
  CheckCircle2,
  Upload,
  Smartphone,
  FileText,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  TOOLS_CATALOG,
  CATEGORY_LABELS,
  getRecentTools,
  recordRecentTool,
} from '../data/toolsCatalog';
import { ToolCategory, ToolDefinition } from '../types';
import { ToolIcon } from '../components/ToolIcon';

const CATEGORY_META: Record<
  ToolCategory,
  { iconName: string; summary: string; accentBg: string; accentText: string }
> = {
  'scan-create': {
    iconName: 'Camera',
    summary: 'Scan physical documents, build custom PDFs & run batch jobs.',
    accentBg: 'bg-royal-50',
    accentText: 'text-royal-600',
  },
  'convert-from-pdf': {
    iconName: 'FileOutput',
    summary: 'Convert PDFs into Word, Excel, PowerPoint, JPG, PNG & Text.',
    accentBg: 'bg-brandCyan-50',
    accentText: 'text-brandCyan-700',
  },
  'convert-to-pdf': {
    iconName: 'FileUp',
    summary: 'Convert JPG, PNG, Word, Excel & PowerPoint files into PDFs.',
    accentBg: 'bg-indigo-50',
    accentText: 'text-indigo-600',
  },
  'edit-annotate': {
    iconName: 'Edit3',
    summary: 'Annotate pages, manage watermarks, page numbers & headers.',
    accentBg: 'bg-brandGold-50',
    accentText: 'text-brandGold-700',
  },
  'organize': {
    iconName: 'Grid',
    summary: 'Merge, split, extract, reorder, rotate & delete PDF pages.',
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-700',
  },
  'optimize-security': {
    iconName: 'Lock',
    summary: 'Compress size, password-encrypt, unlock, sign & redact PDFs.',
    accentBg: 'bg-rose-50',
    accentText: 'text-rose-600',
  },
  'ocr-advanced': {
    iconName: 'ScanText',
    summary: 'OCR text recognition, PDF reader, compare, images & metadata.',
    accentBg: 'bg-slate-100',
    accentText: 'text-navy-800',
  },
};

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const [recentTools, setRecentTools] = useState<ToolDefinition[]>([]);
  const [expandedCategory, setExpandedCategory] = useState<ToolCategory | null>(null);

  useEffect(() => {
    setRecentTools(getRecentTools());
  }, []);

  const popularTools = TOOLS_CATALOG.filter((t) => t.popular);
  const categories = Object.keys(CATEGORY_LABELS) as ToolCategory[];

  const handleToolClick = (tool: ToolDefinition) => {
    recordRecentTool(tool.id);
    navigate(tool.route);
  };

  return (
    <div className="space-y-16 pb-16">
      {/* Hero Section */}
      <section className="relative bg-navy-900 text-white border-b border-navy-800 overflow-hidden">
        {/* Subtle geometric accent */}
        <div className="absolute inset-0 pointer-events-none opacity-15">
          <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-brandCyan-500 blur-3xl" />
          <div className="absolute bottom-0 left-10 w-80 h-80 rounded-full bg-royal-600 blur-3xl" />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-navy-800/90 border border-navy-700 text-xs font-semibold tracking-wider uppercase text-brandGold-400">
                <ShieldCheck className="w-4 h-4 text-brandCyan-400" />
                <span>Your Documents. Your Control. One Platform.</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.15]">
                Everything You Need to{' '}
                <span className="text-brandCyan-400">Work with Documents.</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
                Scan, create, convert, edit, compress and manage your documents effortlessly with Mahal Scan. Engineered for instant browser-side privacy on mobile and desktop.
              </p>

              {/* Primary Actions */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/scan"
                  onClick={() => recordRecentTool('scan-document')}
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-royal-600 hover:bg-royal-500 text-white font-semibold text-sm shadow-md transition-all"
                >
                  <Camera className="w-4 h-4" />
                  <span>Scan Document</span>
                </Link>

                <Link
                  to="/create-pdf"
                  onClick={() => recordRecentTool('create-pdf')}
                  className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-xl bg-brandCyan-600 hover:bg-brandCyan-500 text-white font-semibold text-sm shadow-md transition-all"
                >
                  <FilePlus className="w-4 h-4" />
                  <span>Create PDF</span>
                </Link>

                <Link
                  to="/convert"
                  onClick={() => recordRecentTool('pdf-to-word')}
                  className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-xl bg-navy-800 hover:bg-navy-700 border border-navy-600 text-white font-semibold text-sm transition-all"
                >
                  <RefreshCw className="w-4 h-4 text-brandGold-400" />
                  <span>Convert PDF</span>
                </Link>

                <Link
                  to="/tools"
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl text-slate-200 hover:text-white hover:bg-navy-800/70 font-semibold text-sm transition-all"
                >
                  <LayoutGrid className="w-4 h-4 text-brandCyan-400" />
                  <span>Explore All Tools</span>
                </Link>
              </div>

              {/* Key Trust Points */}
              <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  100% Free &amp; Open Standards
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Processed Locally in Browser
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  No Account Required
                </span>
              </div>
            </div>

            {/* Right Quick Action Card */}
            <div className="lg:col-span-5">
              <div className="bg-navy-800/90 border border-navy-700 rounded-2xl p-4 sm:p-6 shadow-xl space-y-3.5 sm:space-y-5">
                <div className="flex items-center gap-3 sm:gap-3.5 pb-3 sm:pb-4 border-b border-navy-700">
                  <img
                    src="/assets/mahal-scan-logo.png"
                    alt="Mahal Scan Emblem"
                    className="h-9 sm:h-12 w-auto object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-white leading-tight">
                      Quick Workspace Launcher
                    </h2>
                    <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                      Jump directly into a dedicated document studio
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <Link
                    to="/scan"
                    className="group p-3 sm:p-4 rounded-xl bg-navy-900/80 hover:bg-royal-900/50 border border-navy-700 hover:border-brandCyan-500/60 transition-all"
                  >
                    <div className="flex items-center justify-between mb-1.5 sm:mb-2">
                      <div className="p-1.5 sm:p-2 rounded-lg bg-royal-600/20 text-brandCyan-400">
                        <Smartphone className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 group-hover:text-brandCyan-400 transition-colors shrink-0" />
                    </div>
                    <div className="font-semibold text-xs sm:text-sm text-white leading-snug">
                      Camera &amp; Photo Scan
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 line-clamp-2">
                      12 filters, perspective crop, multi-page PDF
                    </div>
                  </Link>

                  <Link
                    to="/create-pdf"
                    className="group p-3 sm:p-4 rounded-xl bg-navy-900/80 hover:bg-royal-900/50 border border-navy-700 hover:border-brandCyan-500/60 transition-all"
                  >
                    <div className="flex items-center justify-between mb-1.5 sm:mb-2">
                      <div className="p-1.5 sm:p-2 rounded-lg bg-brandCyan-500/20 text-brandCyan-400">
                        <Upload className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 group-hover:text-brandCyan-400 transition-colors shrink-0" />
                    </div>
                    <div className="font-semibold text-xs sm:text-sm text-white leading-snug">
                      Images &amp; Docs to PDF
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 line-clamp-2">
                      Combine JPG, PNG, Word, Excel or text
                    </div>
                  </Link>

                  <Link
                    to="/edit-pdf"
                    className="group p-3 sm:p-4 rounded-xl bg-navy-900/80 hover:bg-royal-900/50 border border-navy-700 hover:border-brandCyan-500/60 transition-all"
                  >
                    <div className="flex items-center justify-between mb-1.5 sm:mb-2">
                      <div className="p-1.5 sm:p-2 rounded-lg bg-brandGold-500/20 text-brandGold-400">
                        <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 group-hover:text-brandGold-400 transition-colors shrink-0" />
                    </div>
                    <div className="font-semibold text-xs sm:text-sm text-white leading-snug">
                      Annotate &amp; Watermark
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 line-clamp-2">
                      Text, ink, shapes, stamps &amp; signatures
                    </div>
                  </Link>

                  <Link
                    to="/ocr"
                    className="group p-3 sm:p-4 rounded-xl bg-navy-900/80 hover:bg-royal-900/50 border border-navy-700 hover:border-brandCyan-500/60 transition-all"
                  >
                    <div className="flex items-center justify-between mb-1.5 sm:mb-2">
                      <div className="p-1.5 sm:p-2 rounded-lg bg-emerald-500/20 text-emerald-400">
                        <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 group-hover:text-emerald-400 transition-colors shrink-0" />
                    </div>
                    <div className="font-semibold text-xs sm:text-sm text-white leading-snug">
                      OCR Text Extraction
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 line-clamp-2">
                      Convert scans to editable text &amp; searchable PDF
                    </div>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Recently Used Tools (if any) */}
      {recentTools.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-royal-600" />
              <h2 className="text-sm sm:text-base font-bold text-navy-900">Recently Used Tools</h2>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
            {recentTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => handleToolClick(tool)}
                className="flex items-center gap-2.5 sm:gap-3.5 p-2.5 sm:p-4 rounded-xl bg-white border border-slate-200 hover:border-royal-500 shadow-sm hover:shadow transition-all text-left group"
              >
                <div className="p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-royal-50 text-royal-600 group-hover:bg-royal-600 group-hover:text-white transition-colors shrink-0">
                  <ToolIcon name={tool.iconName} className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-xs sm:text-sm text-navy-900 truncate">
                    {tool.name}
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-500 truncate">
                    {tool.categoryLabel}
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 group-hover:text-royal-600 shrink-0 hidden sm:block" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Frequently Used Tools */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-4 mb-4 sm:mb-6">
          <div>
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-royal-600">
              Essential Workflows
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-navy-900 mt-0.5 sm:mt-1">
              Frequently Used Document Tools
            </h2>
          </div>
          <Link
            to="/tools"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-royal-600 hover:text-royal-700"
          >
            <span>View All {TOOLS_CATALOG.length} Tools</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {popularTools.map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => handleToolClick(tool)}
              className="flex flex-col justify-between p-3 sm:p-5 rounded-xl sm:rounded-2xl bg-white border border-slate-200/90 hover:border-royal-500 shadow-sm hover:shadow-md transition-all text-left group"
            >
              <div>
                <div className="flex items-center justify-between mb-2 sm:mb-4 gap-1.5">
                  <div className="p-2 sm:p-3 rounded-lg sm:rounded-xl bg-royal-50 text-royal-600 group-hover:bg-royal-600 group-hover:text-white transition-colors shrink-0">
                    <ToolIcon name={tool.iconName} className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  {tool.badge && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-brandGold-100 text-brandGold-700 shrink-0">
                      {tool.badge}
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-xs sm:text-base text-navy-900 group-hover:text-royal-600 transition-colors leading-snug">
                  {tool.name}
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-600 mt-1 sm:mt-1.5 leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-3">
                  {tool.description}
                </p>
              </div>
              <div className="mt-2.5 sm:mt-4 pt-2 sm:pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs font-semibold text-royal-600">
                <span>Open</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Categorized Document-Processing Tools — Clean Expandable Category Cards */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-slate-100/80 border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4 sm:space-y-6">
          <div>
            <h2 className="text-lg sm:text-2xl font-extrabold text-navy-900">
              Complete Document Productivity Suite
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Click any category below to view and launch the specialized tools inside it.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
            {categories.map((cat) => {
              const catTools = TOOLS_CATALOG.filter((t) => t.category === cat);
              const meta = CATEGORY_META[cat];
              const isOpen = expandedCategory === cat;

              return (
                <div
                  key={cat}
                  className={`rounded-xl sm:rounded-2xl border transition-all overflow-hidden bg-white ${
                    isOpen
                      ? 'sm:col-span-2 lg:col-span-3 border-royal-600 shadow-md ring-2 ring-royal-100'
                      : 'border-slate-200/90 hover:border-royal-400 shadow-sm hover:shadow'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedCategory(isOpen ? null : cat)}
                    className="w-full p-3.5 sm:p-5 flex items-center justify-between gap-3 sm:gap-4 text-left group focus:outline-none"
                  >
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                      <div
                        className={`p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl shrink-0 transition-colors ${
                          isOpen
                            ? 'bg-royal-600 text-white'
                            : `${meta.accentBg} ${meta.accentText} group-hover:bg-royal-600 group-hover:text-white`
                        }`}
                      >
                        <ToolIcon name={meta.iconName} className="w-5 h-5 sm:w-6 sm:h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-extrabold text-sm sm:text-base text-navy-900 group-hover:text-royal-600 transition-colors leading-snug">
                            {CATEGORY_LABELS[cat]}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-600">
                            {catTools.length} Tools
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-snug sm:leading-relaxed line-clamp-2">
                          {meta.summary}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl shrink-0 transition-colors ${
                        isOpen
                          ? 'bg-royal-50 text-royal-600'
                          : 'bg-slate-50 text-slate-400 group-hover:text-royal-600'
                      }`}
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 sm:w-5 sm:h-5" />
                      ) : (
                        <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-3 pb-3.5 pt-2.5 sm:px-5 sm:pb-5 sm:pt-3 border-t border-slate-100 bg-slate-50/70">
                      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3.5">
                        {catTools.map((tool) => (
                          <button
                            key={tool.id}
                            type="button"
                            onClick={() => handleToolClick(tool)}
                            className="flex flex-col sm:flex-row items-start gap-2 sm:gap-3.5 p-2.5 sm:p-4 rounded-xl bg-white border border-slate-200/90 hover:border-royal-500 shadow-sm hover:shadow transition-all text-left group"
                          >
                            <div className="p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-royal-50 text-royal-600 group-hover:bg-royal-600 group-hover:text-white transition-colors shrink-0 sm:mt-0.5">
                              <ToolIcon name={tool.iconName} className="w-4 h-4 sm:w-5 sm:h-5" />
                            </div>
                            <div className="min-w-0 flex-1 w-full">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="font-bold text-xs sm:text-sm text-navy-900 group-hover:text-royal-600 transition-colors leading-snug">
                                  {tool.name}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-royal-600 shrink-0 hidden sm:block" />
                              </div>
                              <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 line-clamp-2 leading-snug sm:leading-relaxed">
                                {tool.description}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
