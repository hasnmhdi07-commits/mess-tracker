import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, adminOnly = false }) {
  // AuthContext exposes `admin` (signed-in admin) and `pickedMemberId`
  // (the guest's chosen member). Either counts as "signed in" — the
  // /api routes accept both Authorization: Bearer and X-Actor-Id.
  // Reading `user` here would silently break the gate (the field
  // doesn't exist), so guard against it explicitly.
  const { admin, isAdmin, pickedMemberId } = useAuth();
  const signedIn = !!admin || !!pickedMemberId;

  if (adminOnly && !isAdmin) return <Navigate to="/" replace />;
  if (!signedIn) return <Navigate to="/login" replace />;

  return children;
}
