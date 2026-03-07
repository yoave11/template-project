const { composePlugins, withNx } = require('@nx/next');

/** @type {import('next').NextConfig} */
const nextConfig = {
  nx: { svgr: false },
  transpilePackages: ['@bismarck/database'],
  serverExternalPackages: ['sequelize', 'pg', 'pg-hstore'],
};

const plugins = [withNx];

module.exports = composePlugins(...plugins)(nextConfig);
