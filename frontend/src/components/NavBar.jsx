import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

export default function NavBar() {
  const { admin, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [pendingReviews, setPendingReviews] = useState(0);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let cancelled = false;
    async function load() {
      try {
        const res = await api.get('/cleaning/pending-review');
        if (!cancelled) setPendingReviews(Array.isArray(res.data) ? res.data.length : 0);
      } catch {
        if (!cancelled) setPendingReviews(0);
      }
    }
    load();
    const id = setInterval(load, 15000);
    return () => { cancelled = true; clearInterval(id); };
  }, [isAdmin]);

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <nav className="navbar">
      <div className="navbar-inner">
        <div className="navbar-brand">Mess Tracker</div>
        <div className="navbar-links">
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/meals">Meals</NavLink>
          <NavLink to="/expenses">Expenses</NavLink>
          <NavLink to="/cleaning">
            Cleaning{isAdmin && pendingReviews > 0 && (
              <span className="nav-badge" aria-label={`${pendingReviews} pending approval`}>{pendingReviews}</span>
            )}
          </NavLink>
          {isAdmin && <NavLink to="/members">Members</NavLink>}
          {isAdmin && <NavLink to="/admin/corrections">Corrections</NavLink>}
        </div>
        <div className="navbar-user">
          {isAdmin ? (
            <>
              <span>{admin.name}</span>
              <button onClick={handleLogout} className="btn-ghost">Log out</button>
            </>
          ) : (
            <NavLink to="/login" className="btn-ghost navbar-login">System settings</NavLink>
          )}
        </div>
      </div>
    </nav>
  );
}
