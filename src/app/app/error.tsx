"use client"; // Error boundaries must be Client Components.

import { ErrorPanel } from "@/components/app-shell/error-panel";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="px-4 py-12">
      <ErrorPanel error={error} retry={retry} />
    </div>
  );
}
