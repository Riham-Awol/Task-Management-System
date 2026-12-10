import { FullScreenLoader } from "@/components/app/loading-views";

// Full-screen loader only on pages that never call notFound(): a loading boundary
// starts streaming early, which would turn a real 404 into a 200 response.
export default function Loading() {
  return <FullScreenLoader />;
}
