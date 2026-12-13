require('dotenv').config();

module.exports = {
  apps: [
    {
      name: 'myapp',
      script: 'npm',
      args: 'run start',
      cwd: '/var/www/myapp',
      env: {
        NODE_ENV: 'production',
        PORT: 3002,
      },
      error_file: './logs/err.log',
      out_file: './logs/out.log',
    },
  ],
};
