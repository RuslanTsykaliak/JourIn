"use client";

// US052: page visits only. A client component because beforeSend is a function,
// which the server-rendered root layout can't pass to a client component.
import { Analytics } from "@vercel/analytics/next";
import { stripUrlQueryAndHash } from "../utils/analyticsUrl";

export default function VisitorAnalytics() {
  return <Analytics beforeSend={stripUrlQueryAndHash} />;
}
