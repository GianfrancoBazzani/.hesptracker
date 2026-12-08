"use client";
import { useEffect } from "react";
import { markReviewedAction } from "@/app/actions/activity";

// The open of the page marks the item as reviewed. An effect, so that a prefetch of a link marks nothing.
export function MarkReviewed({ activityId }: { activityId: string }) {
  useEffect(() => {
    markReviewedAction(activityId);
  }, [activityId]);
  return null;
}
