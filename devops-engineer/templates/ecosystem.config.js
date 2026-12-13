// ecosystem.config.js: PM2 config for production. Part of the devops-engineer skill templates.
// Fill the __PLACEHOLDERS__ from the real project. Commit it (no secrets in here) or keep it in
// __APP_DIR__/shared/. deploy.sh starts and stops the apps below by name.
//
// SWITCH_MODE comes from deploy.sh (deploy.env), so PM2 and the script always agree (modes explained at the top of deploy.sh):
//   'bluegreen'  two apps, __APP_NAME__-blue on BLUE_PORT and __APP_NAME__-green on GREEN_PORT. deploy.sh starts
//                the new release on the idle one, checks it, points nginx at it, then stops the old one.
//                Users never wait and never see a broken release. Needs the nginx upstream include.
//   'reload'     one app in cluster mode (2 workers): `pm2 reload` swaps workers one by one. The app must
//                keep no state in memory (sessions, websocket rooms), and a broken release still gets
//                traffic until the health check rolls it back.
//   'restart'    one app in fork mode: simplest, a few seconds of errors on every deploy.
//
// After the first deploy, once, as the deploy user:
//   pm2 save                    remember the process list
//   pm2 startup                 prints a sudo command: run it so PM2 starts again after a reboot
//   pm2 install pm2-logrotate   so the log files don't fill the disk
const SWITCH_MODE = process.env.SWITCH_MODE || 'bluegreen';   // deploy.sh exports the mode it uses
const APP = '__APP_NAME__';
const DIR = '__APP_DIR__';
const BLUE_PORT = 3001;               // the same numbers as BLUE_PORT / GREEN_PORT in deploy.env
const GREEN_PORT = 3002;
const PORT = '__PORT__';              // reload/restart: the SAME number as nginx's upstream line

const common = {
  // Run the start command DIRECTLY, not `script: 'npm', args: 'run start'`: through npm, PM2
  // signals (graceful reload/stop) reach npm instead of your app, and cluster mode can't work.
  //   Next.js:              script: 'node_modules/next/dist/bin/next', args: 'start'
  //   Next.js standalone:   script: 'server.js' (artifact built in CI) or '.next/standalone/server.js'
  //   NestJS / built TS:    script: 'dist/main.js'
  //   Express (plain JS):   script: 'server.js'
  // Don't put a port in args (-p 3000): the port comes from env.PORT below.
  script: '__START_SCRIPT__',
  args: '',
  // Secrets stay in __APP_DIR__/shared/.env (chmod 600), symlinked into each release as .env.
  // The app loads it (dotenv, or Node 20+: node_args: '--env-file=.env'); never paste secrets here.
  // node_args: '--env-file=.env',

  max_memory_restart: '400M',   // restart if it leaks past this (size it under the server's RAM)
  kill_timeout: 10000,          // SIGINT first, then this long for in-flight requests/jobs before SIGKILL
  listen_timeout: 30000,        // reload: how long a new worker may take to listen. PM2 kills the OLD worker
                                // when this expires even if the new one crashed: keep it above the real start time.
  // wait_ready: true,          // reload: wait for process.send('ready') instead of the listen event
                                // (send it once the DB connection is up)
  min_uptime: '20s',            // a crash sooner than this counts as a failed start
  max_restarts: 10,             // stop retrying a crash loop (deploy.sh's health check catches it)
  autorestart: true,

  // Absolute log paths (relative paths end up wherever PM2 was started from).
  out_file: `${DIR}/shared/logs/out.log`,
  error_file: `${DIR}/shared/logs/error.log`,
  merge_logs: true,
  // ISO 8601 timestamps with the offset written out (Z): sortable, 24-hour, and they line up with the
  // database, nginx and backup times. On a server kept in UTC (the default) the offset is +00:00.
  log_date_format: 'YYYY-MM-DDTHH:mm:ss.SSSZ',
};

const env = (port, extra = {}) => ({ NODE_ENV: 'production', PORT: String(port), ...extra });

const web = {
  // Each slot runs from its OWN symlink (__APP_DIR__/blue or /green -> releases/<id>), never from
  // "current": a running Next.js server reads files lazily, so it must not see the next release's files.
  bluegreen: [
    { ...common, name: `${APP}-blue`, cwd: `${DIR}/blue`, exec_mode: 'fork', instances: 1, env: env(BLUE_PORT, { RUN_JOBS: '0' }) },
    { ...common, name: `${APP}-green`, cwd: `${DIR}/green`, exec_mode: 'fork', instances: 1, env: env(GREEN_PORT, { RUN_JOBS: '0' }) },
  ],
  reload: [{ ...common, name: APP, cwd: `${DIR}/current`, exec_mode: 'cluster', instances: 2, env: env(PORT, { RUN_JOBS: '0' }) }],
  restart: [{ ...common, name: APP, cwd: `${DIR}/current`, exec_mode: 'fork', instances: 1, env: env(PORT) }],
}[SWITCH_MODE];

// Background jobs (notification sender, queue consumer, cron inside the app): during a blue/green switch
// or a cluster reload two copies of the app run for a moment, so jobs inside the web app can run twice.
// Run them in ONE separate process instead: the web apps get RUN_JOBS=0, this worker RUN_JOBS=1 (the app
// starts its job loop only when RUN_JOBS is '1'), and deploy.sh restarts it once after each switch with
// WORKER_RESTART="pm2 reload __APP_NAME__-worker" (SIGINT, then kill_timeout to finish the current job).
// const worker = { ...common, name: `${APP}-worker`, cwd: `${DIR}/current`, script: 'dist/worker.js',
//   exec_mode: 'fork', instances: 1, kill_timeout: 30000, env: { NODE_ENV: 'production', RUN_JOBS: '1' },
//   out_file: `${DIR}/shared/logs/worker.log`, error_file: `${DIR}/shared/logs/worker-error.log` };

module.exports = { apps: [...web /* , worker */] };
