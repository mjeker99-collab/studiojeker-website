#!/bin/sh
# Stands in for sendmail: discards the message and records only that one was due.
cat > /dev/null
echo "$(date -u +%FT%TZ) E-Mail wäre versendet worden" >> /var/preview/mail.log
