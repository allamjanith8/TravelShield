import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, Shield } from 'lucide-react';
import { BackgroundGlow } from '@/components/ui/BackgroundGlow';
import { authApi } from '@/api/client';
import { useAuthStore } from '@/store/authStore';

export default function LoginPage() {
  const [email, setEmail] = useState('alex@travelshield.ai');
  const [password, setPassword] = useState('User@123456');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setAuth } = useAuthStore();
  const navigate = useNavigate();

  const wakeUpServer = async () => {
    try {
      const apiUrl = import.meta.env.VITE_API_URL || '/api';
      const baseUrl = apiUrl.replace('/api', '');
      await fetch(`${baseUrl}/health`, { method: 'GET' });
    } catch {
      // ignore - just waking up the server
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // Wake up Render server first (free tier sleeps after 15 min)
    await wakeUpServer();

    const tryLogin = async (attempt: number): Promise<void> => {
      try {
        const { data } = await authApi.login(email, password);
        setAuth(data.data.user, data.data.accessToken, data.data.refreshToken);
        navigate(data.data.user.role === 'ADMIN' ? '/admin' : '/dashboard');
      } catch (err: unknown) {
        const axiosErr = err as { response?: { data?: { message?: string } }; message?: string; code?: string };
        const msg = axiosErr?.response?.data?.message;
        if (!axiosErr?.response && attempt < 3) {
          // Server might be cold starting, wait and retry
          setError(`Connecting to server... (attempt ${attempt}/3)`);
          await new Promise(resolve => setTimeout(resolve, 5000));
          return tryLogin(attempt + 1);
        } else if (!axiosErr?.response) {
          setError('Server is unavailable. Please check your internet connection and try again.');
        } else {
          setError(msg || 'Login failed. Please check your credentials.');
        }
      }
    };

    await tryLogin(1);
    setLoading(false);
  };

  return (
    <BackgroundGlow>
      <div className="flex flex-col min-h-[calc(100vh-32px)] px-6 pt-16 pb-8">
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-navy-card border border-cyan/30 flex items-center justify-center mb-6 shadow-glow">
            <Shield className="w-8 h-8 text-cyan" />
          </div>
          <h1 className="font-grotesk font-bold text-2xl text-white">Welcome Back</h1>
          <p className="text-white/60 text-sm mt-2">Access your smart travel dashboard</p>
        </div>

        <form onSubmit={handleSubmit} className="glass-card p-4 space-y-4 mb-6">
          {error && <p className="text-danger text-sm text-center">{error}</p>}
          <div className="relative">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              className="glass-input w-full h-[50px] pl-12 pr-4"
              required
            />
          </div>
          <div className="relative">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="glass-input w-full h-[50px] pl-12 pr-4"
              required
            />
          </div>
          <div className="text-right">
            <Link to="/forgot-password" className="text-cyan text-xs font-medium hover:underline">
              Forgot Password?
            </Link>
          </div>
        </form>

        <div className="space-y-4">
          <button type="submit" onClick={handleSubmit} disabled={loading} className="btn-primary w-full h-12 disabled:opacity-50">
            {loading ? 'Signing in...' : 'Login to Dashboard'}
          </button>
        </div>

        <p className="text-center mt-8 text-sm">
          <span className="text-white/50">New tourist? </span>
          <Link to="/register" className="text-cyan font-medium hover:underline">Create Account</Link>
        </p>
      </div>
    </BackgroundGlow>
  );
}
