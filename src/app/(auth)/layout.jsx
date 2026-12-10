import Link from "next/link";

export default function AuthLayout({ children }) {
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-2">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" className="mb-8 flex items-center gap-2 font-semibold"><span className="grid size-8 place-items-center rounded-lg bg-primary text-white">T</span> TaskFlow</Link>
          {children}
        </div>
      </div>
      <div className="hidden p-4 lg:block">
        <div className="flex h-full flex-col justify-end rounded-3xl bg-linear-to-br from-primary to-navy p-12">
          <p className="max-w-md text-2xl font-semibold leading-snug text-white">Plan, prioritize and deliver client projects with ease.</p>
          <p className="mt-3 max-w-md text-sm text-white/70">Projects, tasks, milestones, time and finance in one workspace, with permissions checked on the server.</p>
        </div>
      </div>
    </div>
  );
}
