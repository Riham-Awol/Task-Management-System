import Link from "next/link";
export default function NotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center p-8 text-center">
      <div>
        <p className="text-sm font-semibold text-primary">404</p>
        <h1 className="mt-1 text-2xl font-semibold">Not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">This page doesn&apos;t exist or you don&apos;t have access to it.</p>
        <Link href="/orgs" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">Go to your workspaces</Link>
      </div>
    </div>
  );
}
