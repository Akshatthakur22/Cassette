import { SITE_URL } from "@/app/lib/site";
import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const domain = SITE_URL;

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/shelf", "/create", "/t/", "/privacy", "/terms", "/developer", "/llms.txt", "/api/og-image"],
        disallow: ["/manage/", "/api/", "/admin/"],
      },
    ],
    sitemap: `${domain}/sitemap.xml`,
  };
}
