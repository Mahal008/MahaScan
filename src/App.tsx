import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NativeToast } from './components/NativeToast';
import { HomePage } from './pages/HomePage';
import { ScanPage } from './pages/ScanPage';
import { CreatePdfPage } from './pages/CreatePdfPage';
import { ConvertPage } from './pages/ConvertPage';
import { EditPdfPage } from './pages/EditPdfPage';
import { OrganizePdfPage } from './pages/OrganizePdfPage';
import { CompressPdfPage } from './pages/CompressPdfPage';
import { ProtectSignPage } from './pages/ProtectSignPage';
import { OcrPage } from './pages/OcrPage';
import { AllToolsPage } from './pages/AllToolsPage';
import { initializeNativeShell, setupAndroidBackButton } from './services/nativeBridge';

const ScrollToTop: React.FC = () => {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [pathname, search]);
  return null;
};

const NativeShellController: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    initializeNativeShell();
  }, []);

  useEffect(() => {
    const cleanup = setupAndroidBackButton(
      () => navigate(-1),
      () => location.pathname === '/'
    );
    return cleanup;
  }, [navigate, location.pathname]);

  return null;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <NativeShellController />
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-clip">
        <Navbar />
        <main className="flex-1">
          <ErrorBoundary>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/scan" element={<ScanPage />} />
              <Route path="/create-pdf" element={<CreatePdfPage />} />
              <Route path="/convert" element={<ConvertPage />} />
              <Route path="/edit-pdf" element={<EditPdfPage />} />
              <Route path="/organize-pdf" element={<OrganizePdfPage />} />
              <Route path="/compress-pdf" element={<CompressPdfPage />} />
              <Route path="/protect-sign" element={<ProtectSignPage />} />
              <Route path="/ocr" element={<OcrPage />} />
              <Route path="/tools" element={<AllToolsPage />} />
              <Route path="*" element={<HomePage />} />
            </Routes>
          </ErrorBoundary>
        </main>
        <Footer />
        <NativeToast />
      </div>
    </BrowserRouter>
  );
};

export default App;
