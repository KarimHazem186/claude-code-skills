// ecosystem.config.js: PM2 config for production. Part of the devops-engineer skill templates.
// Fill the __PLACEHOLDERS__ from the real project. Commit it (no secrets in here) or keep it in
// __APP_DIR__/shared/. deploy.sh runs: pm2 startOrReload ecosystem.config.js --update-env
//
// After the first start, once, as the deploy user:
//   pm2 save                    remember the process list
//   pm2 startup                 prints a sudo command: run it so PM2 starts again after a reboot
//   pm2 install pm2-logrotate   so the log files don't fill the disk
module.exports = {
  apps: [
    {
      name: '__APP_NAME__',
      // Always the "current" symlink, never a releases/<id> folder: deploy.sh switches the symlink
      // and PM2 starts the new code from there on reload.
      cwd: '__APP_DIR__/current',

      // Run the start command DIRECTLY, not `script: 'npm', args: 'run start'`: through npm, PM2
      // signals (graceful reload/stop) reach npm instead of your app, and cluster mode can't work.
      //   Next.js:              script: 'node_modules/next/dist/bin/next', args: 'start'
      //   Next.js standalone:   script: '.next/standalone/server.js'   (copy .next/static and public next to it)
      //   NestJS / built TS:    script: 'dist/main.js'
      //   Express (plain JS):   script: 'server.js'
      script: '__START_SCRIPT__',
      args: '',

      // fork + 1 instance: simplest; a reload is a quick restart (a second or two of errors).
      // Zero-downtime: exec_mode 'cluster' with instances 2 (or 'max'); `pm2 reload` then replaces
      // workers one by one. Only if the app keeps no state in memory (sessions, websockets rooms).
      exec_mode: 'fork',
      instances: 1,

      // The app port. MUST be the same number as `proxy_pass http://127.0.0.1:__PORT__` in nginx;
      // a different number here and in nginx is the classic 502 Bad Gateway.
      env: {
        NODE_ENV: 'production',
        PORT: '__PORT__',
      },
      // Secrets stay in __APP_DIR__/shared/.env (chmod 600), symlinked into each release as .env.
      // The app loads it (dotenv, or Node 20+: node_args: '--env-file=.env'); never paste secrets here.
      // node_args: '--env-file=.env',

      max_memory_restart: '400M',   // restart if it leaks past this (size it under the server's RAM)
      kill_timeout: 10000,          // give in-flight requests time to finish on stop/reload
      listen_timeout: 15000,        // how long a new worker may take to start listening
      min_uptime: '20s',            // a crash sooner than this counts as a failed start
      max_restarts: 10,             // stop retrying a crash loop (the health check in deploy.sh rolls back)
      autorestart: true,

      // Absolute log paths (relative paths end up wherever PM2 was started from).
      out_file: '__APP_DIR__/shared/logs/out.log',
      error_file: '__APP_DIR__/shared/logs/error.log',
      merge_logs: true,
      time: true,                   // timestamp each line
    },
  ],
};
