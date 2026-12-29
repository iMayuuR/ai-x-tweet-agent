/** @type {import('next').NextConfig} */
const nextConfig = {
  // Files the card route reads from disk
  outputFileTracingIncludes: { "/api/card": ["./src/assets/**/*"] },
};

export default nextConfig;
