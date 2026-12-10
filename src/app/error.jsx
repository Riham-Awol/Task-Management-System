"use client";
import { ErrorScreen } from "@/components/app/error-screen";

export default function Error({ error, retry }) {
  return <ErrorScreen error={error} retry={retry} />;
}
