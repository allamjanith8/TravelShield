import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, ArrowLeft, Lock } from 'lucide-react';
import { BackgroundGlow } from '@/components/ui/BackgroundGlow';
import { authApi } from '@/api/client';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const navigate = useNavigate();

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await authApi.forceResetPassword(email, password);
      setSuccessMsg('Password reset successfully!');
      setTimeout(() => navigate('/login'), 2000);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <BackgroundGlow showMenu={false}>
      <div className="px-6 pt-8">
        <Link to="/login" className="inline-flex items-center gap-2 text-white/60 text-sm mb-8 hover:text-cyan">
          <ArrowLeft className="w-4 h-4" /> Back to login
        </Link>
        <h1 className="font-grotesk font-bold text-2xl text-white mb-2">Change Password</h1>
        <p className="text-white/60 text-sm mb-6">
          Enter your email and a new password to reset it.
        </p>

        {error && <p className="text-danger text-sm mb-4">{error}</p>}
        {successMsg && <p className="text-safe text-sm mb-4">{successMsg}</p>}

        <form onSubmit={handleResetPassword} className="space-y-4">
          <div className="relative">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Address" className="glass-input w-full h-12 pl-12 pr-4" required />
          </div>
          <div className="relative">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New Password" className="glass-input w-full h-12 pl-12 pr-4" required minLength={8} />
          </div>
          <div className="relative">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40" />
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm Password" className="glass-input w-full h-12 pl-12 pr-4" required minLength={8} />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full h-12">
            {loading ? 'Updating...' : 'Change Password'}
          </button>
        </form>
      </div>
    </BackgroundGlow>
  );
}
