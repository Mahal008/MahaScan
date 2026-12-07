import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, Cpu, Mail } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-navy-900 text-slate-300 border-t border-navy-800 no-print">
      {/* Privacy & Architecture Trust Banner */}
      <div className="border-b border-navy-800 bg-navy-950/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-royal-900/60 text-brandCyan-400 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-white">Local Browser Processing</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Documents are scanned, converted, edited, and encrypted locally on your device without mandatory cloud uploads.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-royal-900/60 text-brandGold-400 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-white">Zero Registration Barriers</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Full document productivity immediately—no account creation, subscription paywalls, or tracking cookies.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-royal-900/60 text-emerald-400 shrink-0">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-white">Genuine Open-Standards Output</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Generates ISO-compliant PDFs, OpenXML Word/Excel/PowerPoint files, and multi-language OCR searchable documents.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8">
          {/* Brand Column */}
          <div className="lg:col-span-2 space-y-4">
            <Link to="/" className="inline-flex items-center gap-3">
              <img
                src="/assets/mahal-scan-logo.png"
                alt="Mahal Scan Emblem"
                className="h-11 w-auto object-contain"
              />
              <div>
                <span className="text-xl font-extrabold tracking-tight text-white">
                  Mahal <span className="text-brandCyan-400">Scan</span>
                </span>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-brandGold-400">
                  Your Documents. Your Control. One Platform.
                </p>
              </div>
            </Link>
            <p className="text-sm text-slate-400 max-w-md leading-relaxed">
              Mahal Scan is a comprehensive document scanning, PDF creation, file conversion, editing, compression, security, and OCR platform engineered for reliability, privacy, and everyday productivity.
            </p>
          </div>

          {/* Scan & Create */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white mb-3">
              Scan &amp; Create
            </h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li><Link to="/scan" className="hover:text-white transition-colors">Document Scanner</Link></li>
              <li><Link to="/create-pdf" className="hover:text-white transition-colors">Create PDF from Images</Link></li>
              <li><Link to="/ocr" className="hover:text-white transition-colors">OCR Text Recognition</Link></li>
              <li><Link to="/tools?tool=batch" className="hover:text-white transition-colors">Batch Processor</Link></li>
            </ul>
          </div>

          {/* Convert & Organize */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white mb-3">
              Convert &amp; Organize
            </h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li><Link to="/convert?mode=pdf-to-word" className="hover:text-white transition-colors">PDF to Word (.docx)</Link></li>
              <li><Link to="/convert?mode=pdf-to-excel" className="hover:text-white transition-colors">PDF to Excel (.xlsx)</Link></li>
              <li><Link to="/convert?mode=pdf-to-jpg" className="hover:text-white transition-colors">PDF to JPG / PNG</Link></li>
              <li><Link to="/organize-pdf?mode=merge" className="hover:text-white transition-colors">Merge &amp; Split PDF</Link></li>
              <li><Link to="/organize-pdf?mode=organize" className="hover:text-white transition-colors">Rearrange &amp; Rotate Pages</Link></li>
            </ul>
          </div>

          {/* Edit & Security */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-white mb-3">
              Edit &amp; Security
            </h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li><Link to="/edit-pdf" className="hover:text-white transition-colors">Edit &amp; Annotate PDF</Link></li>
              <li><Link to="/edit-pdf?tab=watermark" className="hover:text-white transition-colors">Watermark Management</Link></li>
              <li><Link to="/compress-pdf" className="hover:text-white transition-colors">Compress PDF</Link></li>
              <li><Link to="/protect-sign?tab=protect" className="hover:text-white transition-colors">Password Protect PDF</Link></li>
              <li><Link to="/protect-sign?tab=sign" className="hover:text-white transition-colors">Electronic Signature</Link></li>
              <li><Link to="/tools" className="hover:text-brandCyan-400 font-medium transition-colors">Explore All Tools →</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-navy-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>© {new Date().getFullYear()} Mahal Scan. All rights reserved. Built with open-standards client-side document processing.</p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a
              href="mailto:mahalscan@gmail.com"
              className="inline-flex items-center gap-1.5 text-slate-200 hover:text-brandCyan-400 font-medium transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-brandGold-400" />
              <span>For inquiries: <strong className="text-white">mahalscan@gmail.com</strong></span>
            </a>
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              100% Client-Side Privacy Mode Active
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};
