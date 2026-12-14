import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="container-site py-6">
      <div className="card flex flex-col items-center px-6 py-16 text-center">
        <div className="text-[64px] font-bold text-brand/20">404</div>
        <h1 className="text-xl font-medium">Unfortunately the page you are looking for has been moved or deleted</h1>
        <Link href="/" className="btn-primary mt-6 px-10">Go to homepage</Link>
      </div>
    </div>
  );
}
