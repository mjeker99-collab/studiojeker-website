#!/bin/sh
# Render sets PORT. Counters and simulated emails are mirrored to the service log.
port="${PORT:-10000}"
sed -i "s/^Listen 80$/Listen $port/" /etc/apache2/ports.conf
sed -i "s/\*:80>/*:$port>/" /etc/apache2/sites-available/000-default.conf
touch /var/preview/mail.log
chown www-data:www-data /var/preview/mail.log
tail -n 0 -F /var/preview/mail.log &
(
  previous=""
  while sleep 5; do
    current="$(tr -d ' \n' < /var/preview/statistik.json 2>/dev/null)"
    [ "$current" = "$previous" ] || echo "Statistik: $current"
    previous="$current"
  done
) &
exec apache2-foreground
