import { Routes, Route } from 'react-router-dom';
import NavBar from './components/NavBar';
import ReminderBanner from './components/ReminderBanner';
import CleaningAlertBanner from './components/CleaningAlertBanner';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import SeedAdmin from './pages/SeedAdmin';
import Dashboard from './pages/Dashboard';
import Meals from './pages/Meals';
import Expenses from './pages/Expenses';
import Cleaning from './pages/Cleaning';
import AdminMembers from './pages/AdminMembers';
import AdminCorrections from './pages/AdminCorrections';

export default function App() {
  return (
    <>
      <NavBar />
      {/* Persistent reminder shown on every page. Dismissable; survives
          route changes via localStorage. */}
      <ReminderBanner message="Remember to log your meals every day so the meal rate is fair for everyone." />
      {/* Cleaning-turn alert — also global, anchored above the page
          contents so it's visible on Dashboard / Meals / Expenses / etc.
          Polled by AuthContext every 15s. */}
      <CleaningAlertBanner />
      <Routes>
        {/* Bare auth entry points — no navbar chrome around them. */}
        <Route path="/login" element={<Login />} />
        <Route path="/setup" element={<SeedAdmin />} />

        {/* Everything else is open to guests. Each page has its own
            "submit as" member dropdown. Admin routes still require JWT. */}
        <Route path="/" element={<Dashboard />} />
        <Route path="/meals" element={<Meals />} />
        <Route path="/expenses" element={<Expenses />} />
        <Route path="/cleaning" element={<Cleaning />} />
        <Route path="/members" element={<ProtectedRoute adminOnly><AdminMembers /></ProtectedRoute>} />
        <Route path="/admin/members" element={<ProtectedRoute adminOnly><AdminMembers /></ProtectedRoute>} />
        <Route path="/admin/corrections" element={<ProtectedRoute adminOnly><AdminCorrections /></ProtectedRoute>} />
      </Routes>
    </>
  );
}
