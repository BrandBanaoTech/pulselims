import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/docs", "/blog"],
      disallow: [
        "/dashboard",
        "/history",
        "/intakes",
        "/reports",
        "/settings",
        "/patient-portal",
        "/shared-report",
        "/accept-invitation",
        "/login",
        "/register",
        "/forgot-password",
      ],
    },
  };
}
