module.exports = {
  apps: [{ name: 'followathon', cwd: __dirname, script: './node_modules/tsx/dist/cli.mjs', args: 'server/index.ts',
    instances: 1, exec_mode: 'fork', autorestart: true, max_memory_restart: '500M',
    kill_timeout: 10000, time: true, env: { NODE_ENV: 'production' } }]
};
