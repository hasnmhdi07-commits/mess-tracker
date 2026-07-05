import { useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function AdminMembers() {
  const { refreshMembers } = useAuth();
  const [members, setMembers] = useState([]);
  // Members are added with just a name now — admin can optionally
  // attach an email/phone/password if they want to give that person
  // a direct login later.
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('member');
  const [showLoginFields, setShowLoginFields] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  function loadMembers() {
    api.get('/users').then((res) => setMembers(res.data)).catch(() => {});
  }

  useEffect(loadMembers, []);

  async function addMember(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Name is required.');
      return;
    }
    const trimmedPhone = phone.trim().replace(/[\s()-]/g, '');
    const body = {
      name: trimmedName,
      role,
    };
    if (showLoginFields) {
      if (email.trim()) body.email = email.trim().toLowerCase();
      if (trimmedPhone) body.phone = trimmedPhone;
      if (password) body.password = password;
    }
    try {
      await api.post('/users', body);
      setMessage(`${trimmedName} added to the house.`);
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setRole('member');
      setShowLoginFields(false);
      loadMembers();
      refreshMembers();
    } catch (err) {
      const detail = err.response?.data?.error || err.response?.data?.message;
      setError(detail ? `${detail} (status ${err.response?.status || '?'})` : `Could not add member: ${err.message}`);
    }
  }

  async function removeMember(id, memberName) {
    if (!window.confirm(`Remove ${memberName} from the house? Their history is kept, but they'll be pulled out of future meals and the cleaning rotation.`)) return;
    setError('');
    try {
      await api.delete(`/users/${id}`);
      loadMembers();
      refreshMembers();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not remove member');
    }
  }

  return (
    <div className="page">
      <h1>House members</h1>

      <form onSubmit={addMember} className="form-card">
        <h2>Add a member</h2>
        <label>Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mehedi Shihab" required />
        </label>
        <label>Role
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={showLoginFields}
            onChange={(e) => setShowLoginFields(e.target.checked)}
          />
          Give this member their own login (optional)
        </label>

        {showLoginFields && (
          <div className="optional-block">
            <label>Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="optional" />
            </label>
            <label>Phone (for cleaning reminders)
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+8801XXXXXXXXX" />
            </label>
            <label>Temporary password
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="optional" />
            </label>
          </div>
        )}

        {message && <p className="success-text">{message}</p>}
        {error && <p className="error-text">{error}</p>}
        <button type="submit">Add member</button>
      </form>

      <div className="section narrow">
        <h2>Current members</h2>
        <table className="data-table">
          <thead><tr><th>Name</th><th>Role</th><th>Joined</th><th></th></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m._id}>
                <td>{m.name}</td>
                <td>{m.role}</td>
                <td>{new Date(m.joinedAt).toLocaleDateString()}</td>
                <td><button onClick={() => removeMember(m._id, m.name)} className="btn-small btn-danger">Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
