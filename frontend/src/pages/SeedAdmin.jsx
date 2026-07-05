import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';

export default function SeedAdmin() {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [alreadySetup, setAlreadySetup] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get('/setup/status')
      .then((res) => setAlreadySetup(res.data.setupComplete))
      .catch(() => setError('Could not reach the server.'))
      .finally(() => setChecking(false));
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post('/setup/seed-admin', { name, email, password, setupKey });
      setSuccess('Admin account created. Redirecting to login...');
      setTimeout(() => navigate('/login'), 1800);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not create admin account.');
    } finally {
      setSubmitting(false);
    }
  }

  if (checking) return <div className="page-loading">Checking setup status...</div>;

  if (alreadySetup) {
    return (
      <div className="auth-page">
        <div className="auth-form">
          <h1>Setup already complete</h1>
          <p className="text-muted" style={{ textAlign: 'center' }}>
            An admin account already exists. Ask them to add you from the Members page,
            or go to <a href="/login">login</a>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <form onSubmit={handleSubmit} className="auth-form">
        <h1>Create the first admin</h1>
        <p className="text-muted" style={{ textAlign: 'center', marginTop: -4 }}>
          One-time setup. This form disables itself permanently once this account is created.
        </p>

        <label>Name
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
        </label>
        <label>Setup key
          <input type="password" value={setupKey} onChange={(e) => setSetupKey(e.target.value)} required />
        </label>
        <p className="text-muted" style={{ fontSize: 12, marginTop: -6 }}>
          The value of SETUP_KEY in the server's .env file — not your password.
        </p>

        {error && <p className="error-text">{error}</p>}
        {success && <p className="success-text">{success}</p>}
        <button type="submit" disabled={submitting}>{submitting ? 'Creating...' : 'Create admin account'}</button>
      </form>
    </div>
  );
}
