# Preview of the website with working PHP endpoints. Never sends email.
FROM node:22-slim AS build
WORKDIR /site
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Cloudflare's public test key: the captcha always passes.
ENV NEXT_PUBLIC_SITE_URL=https://www.studiojeker.ch \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
RUN npm run build

FROM php:8.3-apache
RUN a2enmod rewrite headers
COPY --from=build /site/out/ /var/www/html/
COPY preview/turnstile.config.php /var/www/html/api/turnstile.config.php
COPY preview/apache.conf /etc/apache2/conf-enabled/preview.conf
COPY preview/php.ini /usr/local/etc/php/conf.d/preview.ini
COPY preview/fake-sendmail.sh preview/start.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/fake-sendmail.sh /usr/local/bin/start.sh \
    && install -d -o www-data -g www-data /var/preview
CMD ["start.sh"]
