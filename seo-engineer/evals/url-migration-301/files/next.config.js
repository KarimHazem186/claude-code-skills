/** @type {import('next').NextConfig} */
module.exports = {
  async redirects() {
    return [
      // old product links -> new products section
      { source: '/product', destination: '/products', permanent: false },
    ];
  },
};
