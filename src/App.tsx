import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import Home from './pages/Home';
import NewEvent from './pages/NewEvent';
import EventPage from './pages/EventPage';
import History from './pages/History';
import Players from './pages/Players';
import { ToastProvider } from './ui/common';

export default function App() {
  return (
    <HashRouter>
      <ToastProvider>
        <div className="app">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/new" element={<NewEvent />} />
            <Route path="/event/:id" element={<EventPage />} />
            <Route path="/history" element={<History />} />
            <Route path="/players" element={<Players />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </ToastProvider>
    </HashRouter>
  );
}
