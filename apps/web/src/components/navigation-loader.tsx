"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { PageLoader } from "@/components/page-loader";

const LOADER_SAFETY_TIMEOUT_MS = 15_000;

export function NavigationLoader() {
  const pathname = usePathname();
  const [pendingLabel, setPendingLabel] = useState<string | null>(null);

  useEffect(() => {
    setPendingLabel(null);
  }, [pathname]);

  useEffect(() => {
    function beginNavigation(label: string) {
      setPendingLabel(label);
    }

    function handleClick(event: MouseEvent) {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;

      if (!(target instanceof Element)) {
        return;
      }

      const anchor = target.closest("a");

      if (!anchor || anchor.hasAttribute("download") || anchor.target === "_blank") {
        return;
      }

      const destination = new URL(anchor.href, window.location.href);
      const current = new URL(window.location.href);

      if (
        destination.origin !== current.origin ||
        destination.pathname === current.pathname
      ) {
        return;
      }

      beginNavigation(
        destination.pathname.endsWith("/dashboard") || destination.pathname === "/dashboard"
          ? "OPENING_DASHBOARD"
          : "LOADING_INTERFACE",
      );
    }

    function handleHistoryNavigation() {
      if (window.location.pathname !== pathname) {
        beginNavigation("LOADING_INTERFACE");
      }
    }

    document.addEventListener("click", handleClick, true);
    window.addEventListener("popstate", handleHistoryNavigation);

    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("popstate", handleHistoryNavigation);
    };
  }, [pathname]);

  useEffect(() => {
    if (!pendingLabel) {
      return;
    }

    const timeout = window.setTimeout(() => {
      setPendingLabel(null);
    }, LOADER_SAFETY_TIMEOUT_MS);

    return () => window.clearTimeout(timeout);
  }, [pendingLabel]);

  return pendingLabel ? <PageLoader label={pendingLabel} /> : null;
}
