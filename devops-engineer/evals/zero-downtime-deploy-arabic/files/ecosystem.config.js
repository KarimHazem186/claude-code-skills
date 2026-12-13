module.exports = {
  apps: [
    {
      name: 'myapp',
      cwd: '/srv/myapp/current',
      script: 'node_modules/next/dist/bin/next',
      args: 'start',
      exec_mode: 'fork',
      instances: 1,
      env: { NODE_ENV: 'production', PORT: '3000' },
      out_file: '/srv/myapp/shared/logs/out.log',
      error_file: '/srv/myapp/shared/logs/error.log',
      max_memory_restart: '600M',
    },
  ],
};
