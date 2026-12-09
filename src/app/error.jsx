"use client";
export default function Error({ error, reset }) {
  return (
    <div className="grid min-h-[50vh] place-items-center p-8 text-center">
      <div>
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error?.digest ? `Error reference: ${error.digest}` : "An unexpected error occurred."}</p>
        <button onClick={() => reset()} className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white">Try again</button>
      </div>
    </div>
  );
}
