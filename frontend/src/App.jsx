import React, { useCallback, useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from './api/client';
import { Sidebar } from './components/Sidebar';
import { MobileNav } from './components/MobileNav';
import { TopBar } from './components/TopBar';
import { ThresholdModal } from './components/ThresholdModal';

import HomeDashboard from './pages/HomeDashboard';
import EventExplorer from './pages/EventExplorer';
import EventDetails from './pages/EventDetails';
import CrowdPrediction from './pages/CrowdPrediction';
import KarnatakaMap from './pages/KarnatakaMap';
import HistoricalAnalytics from './pages/HistoricalAnalytics';
import PeakHourAnalysis from './pages/PeakHourAnalysis';
import DatasetManagement from './pages/DatasetManagement';
import AboutProject from './pages/AboutProject';

export default function App() {
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [thresholdModalOpen, setThresholdModalOpen] = useState(false);
  const [backendOnline, setBackendOnline] = useState(true);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await api.getHealth();
      setBackendOnline(res?.status === 'ok' || Boolean(res));
    } catch {
      setBackendOnline(false);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return (
    <div className="min-h-screen flex bg-navy-950 text-slate-100">
      <Sidebar
        onOpenThresholds={() => setThresholdModalOpen(true)}
        backendOnline={backendOnline}
        checkingHealth={checkingHealth}
        onCheckHealth={checkHealth}
      />

      <MobileNav
        isOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        onOpenThresholds={() => setThresholdModalOpen(true)}
        backendOnline={backendOnline}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <TopBar
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenThresholds={() => setThresholdModalOpen(true)}
          backendOnline={backendOnline}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1600px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <Routes location={location}>
                <Route path="/" element={<HomeDashboard />} />
                <Route path="/events" element={<EventExplorer />} />
                <Route path="/events/:id" element={<EventDetails />} />
                <Route path="/predict" element={<CrowdPrediction />} />
                <Route path="/map" element={<KarnatakaMap />} />
                <Route path="/analytics" element={<HistoricalAnalytics />} />
                <Route path="/peak-hours" element={<PeakHourAnalysis />} />
                <Route path="/dataset" element={<DatasetManagement />} />
                <Route path="/about" element={<AboutProject />} />
                <Route path="*" element={<HomeDashboard />} />
              </Routes>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <ThresholdModal
        isOpen={thresholdModalOpen}
        onClose={() => setThresholdModalOpen(false)}
      />
    </div>
  );
}
