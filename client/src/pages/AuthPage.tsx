import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Headphones, Loader2, Lock, Mail, User } from 'lucide-react';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

interface LocationState {
  from?: { pathname: string; search?: string };
}

export function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, register, isLoading } = useAuthStore();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [emailOrLogin, setEmailOrLogin] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const state = location.state as LocationState | null;
  const redirectTarget = state?.from
    ? `${state.from.pathname}${state.from.search ?? ''}`
    : '/';

  const handleModeChange = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    try {
      if (mode === 'login') {
        await login({ login: emailOrLogin.trim(), password });
      } else {
        await register({
          email: emailOrLogin.trim(),
          username: username.trim(),
          password,
        });
      }
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err));
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background p-4 overflow-hidden">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 right-1/4 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-md space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-muted hover:text-text-primary transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại Sảnh chờ
        </Link>

        <Card className="border-border-strong">
          <CardHeader className="text-center space-y-2 pb-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/20 border border-primary/40 text-primary-hover shadow-glow-primary">
              <Headphones className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl font-bold">
              {mode === 'login' ? 'Chào mừng trở lại VibeRoom' : 'Tạo tài khoản VibeRoom'}
            </CardTitle>
            <CardDescription>
              Nghe nhạc đồng bộ thời gian thực &amp; thư giãn cùng bạn bè
            </CardDescription>

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-background/70 p-1 border border-border mt-2">
              <button
                type="button"
                onClick={() => handleModeChange('login')}
                className={cn(
                  'rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  mode === 'login'
                    ? 'bg-surface-elevated text-text-primary shadow-sm'
                    : 'text-text-muted hover:text-text-primary',
                )}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('register')}
                className={cn(
                  'rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  mode === 'register'
                    ? 'bg-surface-elevated text-text-primary shadow-sm'
                    : 'text-text-muted hover:text-text-primary',
                )}
              >
                Đăng ký
              </button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div className="space-y-1.5">
                  <label htmlFor="username" className="block text-xs font-medium text-text-secondary">
                    Tên người dùng (Username)
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle" />
                    <Input
                      id="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      minLength={3}
                      maxLength={30}
                      placeholder="minh_chill"
                      className="pl-9"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-xs font-medium text-text-secondary">
                  {mode === 'login' ? 'Email hoặc Username' : 'Email'}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle" />
                  <Input
                    id="email"
                    type={mode === 'register' ? 'email' : 'text'}
                    value={emailOrLogin}
                    onChange={(e) => setEmailOrLogin(e.target.value)}
                    required
                    placeholder={mode === 'login' ? 'you@example.com hoặc minh_chill' : 'you@example.com'}
                    className="pl-9"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="password" className="block text-xs font-medium text-text-secondary">
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle" />
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    placeholder="Tối thiểu 8 ký tự (chữ hoa, thường, số)"
                    className="pl-9"
                  />
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" disabled={isLoading} className="w-full">
                {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
              </Button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-border" />
              <span className="mx-3 shrink text-[11px] uppercase tracking-wider text-text-subtle">
                hoặc
              </span>
              <div className="flex-grow border-t border-border" />
            </div>

            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled
              title="Cần cấu hình Google Client ID trên môi trường thật"
              className="w-full"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
                />
              </svg>
              Tiếp tục với Google
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default AuthPage;
