module.exports = {
  apps: [
    {
      name: 'myshop',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      cwd: '/srv/myshop',
      env: { NODE_ENV: 'production' }, // secrets live in /srv/myshop/.env.production on the server (read by next start)
    },
  ],
};
