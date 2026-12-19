#!/usr/bin/env bash
# Настройка локального WordPress для проверки выкладки. Тестовые доступы пишутся в dev/.env.dev.
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
wp() { docker compose -f docker-compose.yml run --rm -T cli wp "$@"; }

until wp db check >/dev/null 2>&1; do sleep 3; done

if ! wp core is-installed 2>/dev/null; then
	admin_pass=$(node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))")
	wp core install --url=http://localhost:8088 --title="AKT local" --admin_user=admin \
		--admin_password="$admin_pass" --admin_email=admin@example.test --skip-email
	echo "# Локальный тестовый WordPress (http://localhost:8088/wp-admin)" > .env.dev
	echo "DEV_ADMIN_USER=admin" >> .env.dev
	echo "DEV_ADMIN_PASSWORD=$admin_pass" >> .env.dev
fi

wp plugin install elementor --activate
wp theme install oceanwp --activate
wp plugin activate akt-design-system
wp rewrite structure '/%postname%/' --hard

# Пользователь-выкладчик с минимальной ролью и пароль приложения
wp user get deployer >/dev/null 2>&1 || wp user create deployer deployer@example.test --role=akt_deployer
app_pass=$(wp user application-password create deployer claude-local --porcelain)
grep -v '^AKT_' .env.dev > .env.tmp || true
mv .env.tmp .env.dev
{
	echo "AKT_WP_URL=http://localhost:8088"
	echo "AKT_WP_USER=deployer"
	echo "AKT_WP_APP_PASSWORD=$app_pass"
} >> .env.dev

# «Чужая» страница — выкладка не должна иметь к ней доступа
wp post list --post_type=page --name=foreign-page --format=ids | grep -q . || \
	wp post create --post_type=page --post_status=publish --post_title="Чужая страница" --post_name=foreign-page --post_content="Не трогать"

echo "Готово: http://localhost:8088, доступы в dev/.env.dev"
