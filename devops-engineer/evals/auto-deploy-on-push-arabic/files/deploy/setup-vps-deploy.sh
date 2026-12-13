#!/bin/bash
# Run on the server as root: bash setup-vps-deploy.sh myapp
NAME=$1
APP_DIR=/var/www/$NAME
REPO=/root/git/$NAME.git

mkdir -p $APP_DIR
mkdir -p /root/git
git init --bare $REPO

cat > $REPO/hooks/post-receive <<HOOK
#!/bin/bash
echo "Deploying $NAME..."
git --work-tree=$APP_DIR --git-dir=$REPO checkout -f main
cd $APP_DIR
npm install
npx prisma db push
npm run build
pm2 restart $NAME || echo "pm2 restart failed"
echo "Done"
HOOK

chmod +x $REPO/hooks/post-receive
echo "Add the remote on your computer: git remote add vps root@SERVER:$REPO"
