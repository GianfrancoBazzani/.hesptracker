"use client";
import { useEffect } from "react";
import { initTimeZoneAction } from "@/app/actions/settings";

// The layout renders this only if the time zone of the user is null. The core sets it only if it is still null.
export function TimeZoneInit() {
  useEffect(() => {
    initTimeZoneAction(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);
  return null;
}
