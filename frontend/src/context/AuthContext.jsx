import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

const LS_ADMIN_TOKEN = 'adminToken';
const LS_ADMIN_USER = 'adminUser';
const LS_PICKED_ID = 'pickedMemberId';

export function AuthProvider({ children }) {
  // Admin identity (only populated when /auth/login is used).
  const [admin, setAdmin] = useState(() => {
    const raw = localStorage.getItem(LS_ADMIN_USER);
    return raw ? JSON.parse(raw) : null;
  });

  // The currently "active" member — whose meals/expenses/deposits the
  // user is submitting. Survives navigation via localStorage so the
  // X-Actor-Id header gets the same value on every page.
  const [pickedMemberId, setPickedMemberId] = useState(
    () => localStorage.getItem(LS_PICKED_ID) || ''
  );

  // Roster of active members — used by Meals/Expenses/Cleaning
  // to populate their per-page "submit as" dropdown.
  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState('');

  // Latest cleaning-status payload — populated by a single poller
  // inside the provider and consumed by the global <CleaningAlertBanner/>
  // so the alert is visible on every page (Dashboard, Meals, Expenses,
  // Cleaning, …).
  const [cleaning, setCleaning] = useState(null);

  const refreshMembers = useCallback(async () => {
    setMembersLoading(true);
    setMembersError('');
    try {
      const res = await api.get('/users');
      setMembers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setMembersError(err.response?.data?.error || 'Could not load members');
    } finally {
      setMembersLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMembers();
  }, [refreshMembers]);

  useEffect(() => {
    if (!admin && !pickedMemberId && members.length > 0 && !membersLoading) {
      const firstMemberId = members[0]?._id;
      if (firstMemberId) {
        localStorage.setItem(LS_PICKED_ID, firstMemberId);
        setPickedMemberId(firstMemberId);
      }
    }
  }, [admin, members, membersLoading, pickedMemberId]);

  // Global cleaning-status poll. Mirrors the Dashboard's previous
  // behaviour but lives in the provider so the alert can be rendered
  // anywhere in the tree (Dashboard, Meals, Expenses, …).
  useEffect(() => {
    let cancelled = false;
    async function tick() {
      const qs = admin ? 'asAdmin=1' : '';
      try {
        const res = await api.get(`/cleaning-status${qs ? `?${qs}` : ''}`);
        if (!cancelled) setCleaning(res.data);
      } catch {
        if (!cancelled) setCleaning(null);
      }
    }
    tick();
    const id = setInterval(tick, 15000);
    return () => { cancelled = true; clearInterval(id); };
  }, [admin]);

  async function login(email, password) {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem(LS_ADMIN_TOKEN, data.token);
    localStorage.setItem(LS_ADMIN_USER, JSON.stringify(data.user));
    setAdmin(data.user);
    return data.user;
  }

  function logout() {
    localStorage.removeItem(LS_ADMIN_TOKEN);
    localStorage.removeItem(LS_ADMIN_USER);
    setAdmin(null);
  }

  function pickMemberId(id) {
    if (id) localStorage.setItem(LS_PICKED_ID, id);
    else localStorage.removeItem(LS_PICKED_ID);
    setPickedMemberId(id || '');
  }

  const isAdmin = !!admin && admin.role === 'admin';

  const value = {
    // Admin path
    admin,
    isAdmin,
    login,
    logout,
    // Picked member (persisted across navigations → feeds X-Actor-Id)
    pickedMemberId,
    pickMemberId,
    // Roster (used by meals/expenses/cleaning "submit as" dropdowns)
    members,
    membersLoading,
    membersError,
    refreshMembers,
    // Global cleaning alert (consumed by <CleaningAlertBanner/>)
    cleaning,
    setCleaning
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
