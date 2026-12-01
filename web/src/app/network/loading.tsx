import { PageFrame } from "@/components/page-frame";

export default function NetworkLoading() {
  return (
    <PageFrame>
      <div className="h-8 w-40 animate-pulse rounded-md bg-surface-hover" />
      <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded-md bg-surface-hover" />
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="h-20 animate-pulse rounded-lg bg-surface-hover" />
        <div className="h-20 animate-pulse rounded-lg bg-surface-hover" />
        <div className="h-20 animate-pulse rounded-lg bg-surface-hover" />
      </div>
      <div className="mt-6 h-64 animate-pulse rounded-lg bg-surface-hover" />
    </PageFrame>
  );
}
