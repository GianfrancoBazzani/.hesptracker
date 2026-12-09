"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

// A page gets new data when the window gets the focus, with no reload.
export function PageRefresh() {
  const router = useRouter();
  useEffect(() => {
    const onFocus = () => router.refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [router]);
  return null;
}
