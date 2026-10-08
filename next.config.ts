import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fonts and logo of the offer/order PDF are read from disk at runtime
  outputFileTracingIncludes: {
    "/api/orders/**": ["./src/lib/pdf/assets/**/*"],
  },
};

export default nextConfig;
