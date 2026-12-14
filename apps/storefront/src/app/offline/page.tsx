export const metadata = { title: 'You are offline' };
export default function Offline() {
  return (
    <div className="container-site py-10">
      <div className="card mx-auto max-w-lg rounded-sm p-10 text-center">
        <svg viewBox="0 0 64 64" className="mx-auto h-16 w-16" aria-hidden><path d="M8 24a34 34 0 0 1 48 0M16 32a22 22 0 0 1 32 0M24 40a10 10 0 0 1 16 0" fill="none" stroke="#2874f0" strokeWidth="4" strokeLinecap="round" /><circle cx="32" cy="48" r="4" fill="#2874f0" /><path d="M10 10l44 44" stroke="#ff6161" strokeWidth="4" strokeLinecap="round" /></svg>
        <h1 className="mt-4 text-xl font-medium">You&apos;re offline</h1>
        <p className="mt-2 text-sm text-muted">Check your internet connection. Pages you visited recently may still open.</p>
      </div>
    </div>
  );
}
