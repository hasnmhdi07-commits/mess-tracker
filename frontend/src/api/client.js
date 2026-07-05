import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : 'https://mess-tracker-or8e.onrender.com/api')
});

// Attach identity headers on every request:
//   * Admin path     → Authorization: Bearer <jwt> from /auth/login
//   * Guest path     → X-Actor-Id from the per-page "Submit for"
//                       dropdown (persisted to localStorage as
//                       `pickedMemberId` so it survives navigation)
//
// The backend's requireAuth middleware accepts either header, so
// signed-out users can still post meals/expenses/deposits as the
// member they picked.
api.interceptors.request.use((config) => {
  config.headers = config.headers || {};

  const token = localStorage.getItem('adminToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const actorId = localStorage.getItem('pickedMemberId');
  if (actorId) {
    config.headers['X-Actor-Id'] = actorId;
  }

  return config;
});

export default api;
