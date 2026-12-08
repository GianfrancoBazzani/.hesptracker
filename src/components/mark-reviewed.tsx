"use client";
import { useEffect } from "react";
import { markReviewedAction } from "@/app/actions/activity";
import { attempt } from "./display";

// The open of the page marks the item as reviewed. An effect, so that a prefetch of a link marks nothing.
// A failure shows nothing: the next open of the page marks the item.
export function MarkReviewed({ activityId }: { activityId: string }) {
  useEffect(() => {
    attempt(() => markReviewedAction(activityId));
  }, [activityId]);
  return null;
}
