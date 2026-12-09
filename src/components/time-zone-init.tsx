"use client";
import { useEffect } from "react";
import { initTimeZoneAction } from "@/app/actions/settings";
import { attempt } from "./display";

// The layout renders this only if the time zone of the user is null. The core sets it only if it is still null.
// A failure shows nothing: the next load tries again.
export function TimeZoneInit() {
  useEffect(() => {
    attempt(() => initTimeZoneAction(Intl.DateTimeFormat().resolvedOptions().timeZone));
  }, []);
  return null;
}
