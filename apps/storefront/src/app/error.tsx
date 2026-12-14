'use client';
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="container-site py-6">
      <div className="card flex flex-col items-center px-6 py-16 text-center">
        <h1 className="text-xl font-medium">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted">Please check your connection and try again.</p>
        <button onClick={reset} className="btn-primary mt-6 px-10">Retry</button>
      </div>
    </div>
  );
}
