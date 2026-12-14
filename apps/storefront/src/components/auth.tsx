'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useUI } from '@/lib/store';
import type { User } from '@/lib/types';
import { Modal } from './ui';

type Step = 'id' | 'otp' | 'password' | 'register';

/** Login / signup panel styled after the marketplace's two-column dialog. Used in a modal and on /login. */
export function AuthPanel({ next, onDone }: { next?: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const notify = useUI((s) => s.notify);
  const [step, setStep] = useState<Step>('id');
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [demoOtp, setDemoOtp] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const providers = useQuery({ queryKey: ['auth-providers'], queryFn: () => api<{ google: boolean }>('/auth/providers'), staleTime: Infinity });

  const finish = async (user: User) => {
    qc.setQueryData(['me'], user);
    await qc.invalidateQueries();
    notify(`Welcome, ${user.name.split(' ')[0]}!`);
    onDone?.();
    if (next) router.push(next); else router.refresh();
  };
  const run = async (fn: () => Promise<void>) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };

  const requestOtp = (e?: FormEvent) => { e?.preventDefault(); run(async () => {
    const r = await api<{ isNewUser: boolean; demoOtp?: string }>('/auth/otp/request', { method: 'POST', json: { identifier } });
    setIsNew(r.isNewUser); setDemoOtp(r.demoOtp ?? null); setStep('otp');
  }); };
  const verifyOtp = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api<{ user: User }>('/auth/otp/verify', { method: 'POST', json: { identifier, code: otp, ...(isNew && name ? { name } : {}) } });
    await finish(r.user);
  }); };
  const loginPassword = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api<{ user: User }>('/auth/login', { method: 'POST', json: { identifier, password } });
    await finish(r.user);
  }); };
  const register = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api<{ user: User }>('/auth/register', { method: 'POST', json: { name, email, password, ...(phone ? { phone } : {}) } });
    await finish(r.user);
  }); };

  const side = {
    id: ['Login', 'Get access to your Orders, Wishlist and Recommendations'],
    otp: ['Verify', 'Enter the code to continue'],
    password: ['Login', 'Sign in with your password'],
    register: ["Looks like you're new here!", 'Sign up with your email to get started'],
  }[step];

  return (
    <div className="flex min-h-[528px] w-full flex-col sm:w-[750px] sm:flex-row">
      <div className="flex flex-col justify-between bg-brand px-8 py-8 text-white sm:w-[40%] sm:py-10">
        <div>
          <h2 className="text-[28px] font-medium">{side[0]}</h2>
          <p className="mt-4 text-lg leading-snug text-[#dbdbdb]">{side[1]}</p>
        </div>
        <svg viewBox="0 0 200 120" className="mx-auto mt-6 hidden w-48 sm:block" aria-hidden>
          <ellipse cx="100" cy="112" rx="90" ry="6" fill="#ffffff22" />
          <rect x="45" y="30" width="110" height="70" rx="6" fill="#fff" /><rect x="53" y="38" width="94" height="54" rx="3" fill="#e7f0ff" />
          <circle cx="100" cy="58" r="10" fill="#2874f0" /><rect x="84" y="72" width="32" height="12" rx="6" fill="#2874f0" />
          <rect x="15" y="62" width="34" height="38" rx="4" fill="#ffe500" /><rect x="152" y="54" width="34" height="46" rx="4" fill="#ff6161" />
        </svg>
      </div>
      <div className="flex flex-1 flex-col px-8 py-8 sm:py-10">
        {step === 'id' && (
          <form onSubmit={requestOtp} className="flex flex-1 flex-col">
            <label className="label" htmlFor="ident">Enter Email / Mobile number</label>
            <input id="ident" autoFocus value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="h-10 border-b border-line bg-transparent text-base outline-none focus:border-brand" autoComplete="username" required />
            <p className="mt-6 text-xs text-muted">By continuing, you agree to Kartzy&apos;s <Link className="link" href="/pages/terms">Terms of Use</Link> and <Link className="link" href="/pages/privacy">Privacy Policy</Link>. Kartzy is a demo: never enter credentials from any other website.</p>
            {err && <p className="mt-3 text-sm text-[#d32f2f]" role="alert">{err}</p>}
            <button disabled={busy || !identifier.trim()} className="btn mt-5 h-12 bg-buy text-white shadow-card">Request OTP</button>
            <button type="button" disabled={!identifier.trim()} onClick={() => { setErr(''); setStep('password'); }} className="mt-3 h-11 text-sm font-medium text-brand">Login with password</button>
            {providers.data?.google && <a href="/api/auth/google" className="btn-outline mt-2 h-11">Continue with Google</a>}
            <button type="button" onClick={() => { setErr(''); setEmail(identifier.includes('@') ? identifier : ''); setStep('register'); }} className="mt-auto pt-6 text-sm font-medium text-brand">New to Kartzy? Create an account</button>
          </form>
        )}
        {step === 'otp' && (
          <form onSubmit={verifyOtp} className="flex flex-1 flex-col">
            <p className="text-sm">Please enter the OTP sent to <b>{identifier}</b> <button type="button" onClick={() => setStep('id')} className="ml-1 text-brand">Change</button></p>
            {demoOtp && <p className="mt-3 rounded-sm bg-kyellow/40 px-3 py-2 text-xs">Demo mode: no SMS/email is sent. Your OTP is <b className="tracking-widest">{demoOtp}</b></p>}
            <input autoFocus inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} className="mt-5 h-12 border-b border-line bg-transparent text-center text-2xl tracking-[0.5em] outline-none focus:border-brand" aria-label="OTP" autoComplete="one-time-code" />
            {isNew && <><label className="label mt-5" htmlFor="nm">Your name</label><input id="nm" value={name} onChange={(e) => setName(e.target.value)} className="h-10 border-b border-line bg-transparent outline-none focus:border-brand" required minLength={2} /></>}
            {err && <p className="mt-3 text-sm text-[#d32f2f]" role="alert">{err}</p>}
            <button disabled={busy || otp.length !== 6} className="btn mt-6 h-12 bg-buy text-white shadow-card">{isNew ? 'Signup' : 'Verify'}</button>
            <button type="button" disabled={busy} onClick={() => requestOtp()} className="mt-3 text-sm text-brand">Resend code</button>
          </form>
        )}
        {step === 'password' && (
          <form onSubmit={loginPassword} className="flex flex-1 flex-col">
            <label className="label" htmlFor="ident2">Email / Mobile number</label>
            <input id="ident2" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="h-10 border-b border-line bg-transparent outline-none focus:border-brand" autoComplete="username" required />
            <label className="label mt-5" htmlFor="pw">Password</label>
            <input id="pw" type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} className="h-10 border-b border-line bg-transparent outline-none focus:border-brand" autoComplete="current-password" required />
            <Link href="/forgot-password" onClick={onDone} className="mt-2 self-end text-xs text-brand">Forgot?</Link>
            {err && <p className="mt-3 text-sm text-[#d32f2f]" role="alert">{err}</p>}
            <button disabled={busy} className="btn mt-6 h-12 bg-buy text-white shadow-card">Login</button>
            <button type="button" onClick={() => setStep('id')} className="mt-3 text-sm text-brand">Login with OTP instead</button>
          </form>
        )}
        {step === 'register' && (
          <form onSubmit={register} className="flex flex-1 flex-col gap-4">
            <div><label className="label" htmlFor="rn">Full name</label><input id="rn" autoFocus value={name} onChange={(e) => setName(e.target.value)} className="input" required minLength={2} /></div>
            <div><label className="label" htmlFor="re">Email</label><input id="re" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" required autoComplete="email" /></div>
            <div><label className="label" htmlFor="rp">Mobile number (optional)</label><input id="rp" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} className="input" autoComplete="tel" /></div>
            <div><label className="label" htmlFor="rpw">Password</label><input id="rpw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="input" required minLength={8} autoComplete="new-password" /><p className="mt-1 text-2xs text-muted">At least 8 characters with a letter and a number.</p></div>
            {err && <p className="text-sm text-[#d32f2f]" role="alert">{err}</p>}
            <button disabled={busy} className="btn h-12 bg-buy text-white shadow-card">Continue</button>
            <button type="button" onClick={() => setStep('id')} className="text-sm font-medium text-brand">Existing user? Log in</button>
          </form>
        )}
      </div>
    </div>
  );
}

export function LoginDialog() {
  const { login, closeLogin } = useUI();
  useEffect(() => { if (login.open) window.scrollTo({ top: window.scrollY }); }, [login.open]);
  return (
    <Modal open={login.open} onClose={closeLogin} label="Login" className="sm:w-auto">
      <AuthPanel next={login.next} onDone={closeLogin} />
    </Modal>
  );
}
