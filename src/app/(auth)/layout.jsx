import Link from "next/link";

export default function AuthLayout({ children }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" className="mb-8 flex items-center gap-2 font-semibold"><span className="grid size-8 place-items-center rounded-lg bg-primary text-white">T</span> TaskFlow</Link>
          {children}
        </div>
      </div>
      <div className="hidden bg-sidebar lg:flex lg:flex-col lg:justify-end lg:p-12">
        <blockquote className="max-w-md text-lg text-slate-200">“We finally know which projects make money, who owns what, and what needs attention — without opening every project.”</blockquote>
        <p className="mt-3 text-sm text-slate-400">Built for software teams that deliver for clients.</p>
      </div>
    </div>
  );
}
