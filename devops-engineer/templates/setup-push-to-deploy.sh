#!/usr/bin/env bash
# setup-push-to-deploy.sh: one-time server setup for "git push to the server and it deploys".
# Part of the devops-engineer skill templates. Run ONCE on the server as root (sudo), from a folder
# that contains deploy.sh (filled in). Safe to run again: it doesn't overwrite existing secrets.
#
#   sudo bash setup-push-to-deploy.sh
#
# What it does:
#   1. creates a normal "deploy" user (the app and the deploys never run as root)
#   2. creates __APP_DIR__/{releases,shared} and installs deploy.sh + deploy.env there
#   3. creates a bare repo /home/deploy/repos/__APP_NAME__.git with a post-receive hook that runs
#      deploy.sh only for the configured branch (pushes to other branches are ignored)
#   4. allows the deploy user to restart only this app's service (narrow sudoers rule), if systemd is used
#   5. prints the git commands to run on YOUR computer so one `git push` updates GitHub AND the server
#
# If you deploy with GitHub Actions instead (recommended), you still need steps 1, 2 and 4; skip the
# bare repo (BARE_REPO=0) and set REPO_URL to the GitHub SSH URL with a read-only deploy key.

set -Eeuo pipefail

APP_NAME="${APP_NAME:-__APP_NAME__}"     # e.g. myapp
APP_DIR="${APP_DIR:-__APP_DIR__}"        # e.g. /srv/myapp
BRANCH="${BRANCH:-main}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
RESTART="${RESTART:-pm2}"                # pm2 | systemd | none
BARE_REPO="${BARE_REPO:-1}"              # 0 = GitHub Actions setup (no bare repo on the server)
SERVER="${SERVER:-__SERVER_IP_OR_HOST__}" # only used in the printed instructions

[ "$(id -u)" -eq 0 ] || { echo "run with sudo (it creates a user and folders)"; exit 1; }
case "$APP_NAME$APP_DIR" in *__*) echo "fill APP_NAME and APP_DIR first"; exit 1;; esac
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ -f "$HERE/deploy.sh" ] || { echo "deploy.sh must be next to this script"; exit 1; }
command -v git >/dev/null || { echo "install git first (apt install git)"; exit 1; }
command -v flock >/dev/null || { echo "install util-linux (flock) first"; exit 1; }

# 1. deploy user (no password; SSH key login only)
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  if command -v adduser >/dev/null && adduser --help 2>&1 | grep -q -- '--disabled-password'; then
    adduser --disabled-password --gecos "" "$DEPLOY_USER"
  else
    adduser -D "$DEPLOY_USER"          # Alpine/BusyBox
  fi
  echo "created user $DEPLOY_USER"
fi
HOME_DIR="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HOME_DIR/.ssh"
touch "$HOME_DIR/.ssh/authorized_keys"; chown "$DEPLOY_USER:$DEPLOY_USER" "$HOME_DIR/.ssh/authorized_keys"; chmod 600 "$HOME_DIR/.ssh/authorized_keys"

# 2. app folders, deploy.sh and its settings
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR" "$APP_DIR/releases" "$APP_DIR/shared" "$APP_DIR/shared/logs"
install -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HERE/deploy.sh" "$APP_DIR/deploy.sh"
REPO_PATH="$HOME_DIR/repos/$APP_NAME.git"
if [ ! -f "$APP_DIR/deploy.env" ]; then
  {
    echo "APP_NAME=$APP_NAME"
    echo "APP_DIR=$APP_DIR"
    echo "BRANCH=$BRANCH"
    echo "RESTART=$RESTART"
    if [ "$BARE_REPO" = 1 ]; then echo "REPO_URL=$REPO_PATH"; else echo "REPO_URL=__GITHUB_SSH_URL__   # git@github.com:OWNER/REPO.git"; fi
    echo "# PORT=3000  STACK=node  SHARED_DIRS=public/uploads  (see the top of deploy.sh for all settings)"
    echo "# HEALTH_URL must answer 200 or every deploy rolls back; no /health route yet? use http://127.0.0.1:3000/"
    echo "# HEALTH_URL=http://127.0.0.1:3000/health"
    echo "# node from nvm? hooks and SSH commands don't read .bashrc, so set PATH here:"
    echo "# PATH=/home/$DEPLOY_USER/.nvm/versions/node/vXX/bin:/usr/local/bin:/usr/bin:/bin"
  } > "$APP_DIR/deploy.env"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR/deploy.env"
fi
if [ ! -f "$APP_DIR/shared/.env" ]; then
  install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /dev/null "$APP_DIR/shared/.env"
  echo "created an empty $APP_DIR/shared/.env (chmod 600): put the production values there yourself"
fi

# 3. bare repo + post-receive hook
if [ "$BARE_REPO" = 1 ]; then
  install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$HOME_DIR/repos"
  [ -d "$REPO_PATH" ] || sudo -u "$DEPLOY_USER" git init --quiet --bare "$REPO_PATH"
  cat > "$REPO_PATH/hooks/post-receive" <<HOOK
#!/usr/bin/env bash
# Deploys only $BRANCH. Builds in a new release folder (never in the live folder); see $APP_DIR/deploy.sh.
set -euo pipefail
unset GIT_DIR GIT_WORK_TREE            # git sets these inside hooks; deploy.sh uses its own repo paths
while read -r old new ref; do
  if [ "\$ref" = "refs/heads/$BRANCH" ] && [ "\$new" != "0000000000000000000000000000000000000000" ]; then
    "$APP_DIR/deploy.sh" deploy "\$new"
  else
    echo "push to \$ref received; only $BRANCH deploys"
  fi
done
HOOK
  chown "$DEPLOY_USER:$DEPLOY_USER" "$REPO_PATH/hooks/post-receive"
  chmod 755 "$REPO_PATH/hooks/post-receive"
fi

# 4. let the deploy user restart only this service (no general sudo)
if [ "$RESTART" = systemd ] && [ -d /etc/sudoers.d ]; then
  SYSTEMCTL="$(command -v systemctl || echo /usr/bin/systemctl)"
  echo "$DEPLOY_USER ALL=(root) NOPASSWD: $SYSTEMCTL restart $APP_NAME, $SYSTEMCTL reload $APP_NAME, $SYSTEMCTL status $APP_NAME" > "/etc/sudoers.d/$APP_NAME-deploy"
  chmod 440 "/etc/sudoers.d/$APP_NAME-deploy"
  if command -v visudo >/dev/null; then visudo -cf "/etc/sudoers.d/$APP_NAME-deploy" >/dev/null || { rm -f "/etc/sudoers.d/$APP_NAME-deploy"; echo "sudoers rule invalid, removed"; exit 1; }; fi
fi

cat <<EOF

Done. Next steps (one-time):

  a) Add the SSH PUBLIC key(s) allowed to deploy to $HOME_DIR/.ssh/authorized_keys
     (your laptop's key for git push, and/or a deploy-only key whose private half goes into GitHub Secrets).
  b) Put the production values in $APP_DIR/shared/.env (chmod 600). Never commit them.
  c) Set PORT/STACK in $APP_DIR/deploy.env; the same PORT must be in nginx proxy_pass and in PM2/systemd.
EOF
if [ "$RESTART" = pm2 ]; then cat <<EOF
  d) Install PM2 once: sudo npm i -g pm2   (with nvm: as $DEPLOY_USER, without sudo, and set PATH in deploy.env)
     If the app ran before as ROOT under PM2, stop it first or the port stays taken (every deploy would roll back):
       sudo pm2 delete <old name> && sudo pm2 save && sudo pm2 unstartup
     Copy the old .env and uploads into $APP_DIR/shared/ (chown $DEPLOY_USER). Then, as $DEPLOY_USER, after the first deploy:
       pm2 save && pm2 startup   (run the line it prints, with sudo, so the app comes back after a reboot)
       pm2 install pm2-logrotate
EOF
fi
if [ "$BARE_REPO" = 1 ]; then cat <<EOF

  On YOUR computer, inside the project, make one 'git push' go to GitHub AND the server.
  The first --add --push REPLACES the default push URL, so GitHub must be added too:

     git remote set-url --add --push origin \$(git remote get-url origin)
     git remote set-url --add --push origin $DEPLOY_USER@$SERVER:$REPO_PATH
     git remote -v        # origin should show one fetch URL and two push URLs

  From now on: git push origin $BRANCH  -> GitHub is updated and the server deploys.
  (Pushes from GitHub's web editor or merged pull requests do NOT reach the server this way;
   GitHub Actions on push to $BRANCH covers those.)
EOF
fi
