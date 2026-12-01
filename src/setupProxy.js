const proxy = require('http-proxy-middleware');

module.exports = (app) => {
  const target =
    process.env.NETLIFY_DEV_PROXY_TARGET || 'http://localhost:8889';

  app.use(
    '/api',
    proxy({
      target,
      changeOrigin: true,
    })
  );
};
