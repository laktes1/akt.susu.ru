// Выкладка страниц и CSS на akt.susu.ru через API плагина AKT Design System.
//
//   node tools/akt-deploy.mjs status
//   node tools/akt-deploy.mjs push dist/akt-conference-14.json --slug conference_meteor14_new [--title "..."] [--overwrite]
//        [--publish | --draft] [--noindex | --index] [--rename <новый-slug>]
//        --noindex: страница не попадает в поисковики, карту сайта и поиск по сайту (для тестовых версий)
//        Фото галерей при обновлении берутся с сайта (их правят в Elementor); --reset-gallery — взять из исходников
//   node tools/akt-deploy.mjs blocks [dir]         — библиотека блоков dist/blocks → «Мои шаблоны» Elementor
//   node tools/akt-deploy.mjs pull <slug>          — сохранить версию с сайта в backups/
//   node tools/akt-deploy.mjs preview <slug>       — подписанная ссылка на черновик (2 часа)
//   node tools/akt-deploy.mjs rollback <slug>      — вернуть предыдущую версию страницы
//   node tools/akt-deploy.mjs css push [file]      — выложить CSS (по умолчанию из плагина)
//   node tools/akt-deploy.mjs css rollback | css reset
//
// Доступ: .env.local (AKT_WP_URL, AKT_WP_USER, AKT_WP_APP_PASSWORD) — пользователь
// с ролью «AKT Deployer» и пароль приложения. Пароль никуда не выводится.
//
// Безопасность обеспечивает сервер (см. wp-plugin/akt-design-system/includes/deploy.php);
// клиент дополнительно делает резервную копию перед каждой записью.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// У каждого окружения своё состояние: deploy/state.json (боевой) или deploy/state.dev.json
const statePath = join(root, 'deploy', process.env.AKT_ENV_FILE ? 'state.dev.json' : 'state.json');

// ---------- конфигурация ----------

function loadEnv() {
	const env = { ...process.env };
	// AKT_ENV_FILE=dev/.env.dev — локальный тестовый WordPress вместо боевого сайта
	const file = join(root, process.env.AKT_ENV_FILE || '.env.local');
	if (existsSync(file)) {
		for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
			const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
			if (m && !line.trim().startsWith('#')) env[m[1]] ??= m[2].replace(/^(['"])(.*)\1$/, '$2');
		}
	}
	const url = (env.AKT_WP_URL || 'https://akt.susu.ru').replace(/\/+$/, '');
	if (!env.AKT_WP_USER || !env.AKT_WP_APP_PASSWORD) {
		fail('Нет доступа: заполните .env.local по образцу .env.local.example (AKT_WP_USER, AKT_WP_APP_PASSWORD).');
	}
	return { url, auth: 'Basic ' + Buffer.from(`${env.AKT_WP_USER}:${env.AKT_WP_APP_PASSWORD}`).toString('base64') };
}

// Ошибка для пользователя: печатается в конце без стека. Без process.exit —
// на Windows он роняет Node при открытых сетевых хэндлах fetch.
class Fail extends Error {}
function fail(message) {
	throw new Fail(message);
}

const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);
const writeJson = (path, data) => {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(data, null, '\t') + '\n');
};

// ---------- API ----------

let config;
async function api(method, route, body) {
	config ??= loadEnv();
	// Уникальный параметр: nginx на хостинге кеширует GET-ответы /wp-json
	const bust = `${route.includes('?') ? '&' : '?'}_=${Date.now()}`;
	const res = await fetch(`${config.url}/wp-json/akt/v1${route}${bust}`, {
		method,
		// X-AKT-Authorization — дубль для хостинга, где nginx не передаёт Authorization в PHP
		headers: { Authorization: config.auth, 'X-AKT-Authorization': config.auth, 'Content-Type': 'application/json', Accept: 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await res.text();
	let data;
	try {
		data = JSON.parse(text);
	} catch {
		fail(`${method} ${route}: HTTP ${res.status}, ответ не JSON: ${text.slice(0, 200)}`);
	}
	if (!res.ok) {
		const err = new Error(data.message || `HTTP ${res.status}`);
		err.status = res.status;
		err.code = data.code;
		throw err;
	}
	return data;
}

// ---------- состояние и резервные копии ----------

const state = readJson(statePath, { pages: {} });
const saveState = () => writeJson(statePath, state);

function pageId(slug) {
	const entry = state.pages[slug];
	if (!entry) fail(`Страница «${slug}» ещё не выкладывалась (нет в deploy/state.json).`);
	return entry.id;
}

/** Все виджеты-галереи дерева в порядке обхода. */
function galleries(elements, out = []) {
	for (const el of elements || []) {
		if (el.widgetType === 'image-gallery') out.push(el);
		galleries(el.elements, out);
	}
	return out;
}

/** Переносит подборки фото с сайта в локальную версию. Возвращает число перенесённых галерей. */
function keepGalleries(remoteData, localData) {
	const remote = galleries(remoteData);
	const local = galleries(localData);
	let kept = 0;
	local.forEach((g, i) => {
		const photos = remote[i]?.settings?.wp_gallery;
		if (Array.isArray(photos) && photos.length) {
			g.settings.wp_gallery = photos;
			kept++;
		}
	});
	return kept;
}

function backup(slug, page) {
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const path = join(root, 'backups', process.env.AKT_ENV_FILE ? 'dev' : 'prod', slug, `${stamp}.json`);
	writeJson(path, page);
	return path.slice(root.length + 1);
}

// ---------- команды ----------

const commands = {
	async status() {
		const s = await api('GET', '/status');
		console.log(`Плагин ${s.plugin}, пользователь ${s.user}, CSS: ${s.css}`);
		for (const p of s.managed) console.log(`  #${p.id} ${(p.type === 'template' ? 'блок' : p.status).padEnd(7)} ${p.slug}  ${p.title}  (версий в истории: ${p.history})`);
		if (!s.managed.length) console.log('  Управляемых страниц пока нет.');
		if (s.log.length) {
			console.log('Последние действия:');
			for (const l of s.log.slice(-5)) console.log(`  ${l.time} ${l.user} ${l.action} #${l.post} ${l.note}`);
		}
	},

	async push(file, opts) {
		if (!file || !opts.slug) fail('Использование: push <template.json> --slug <slug> [--title "..."] [--publish] [--overwrite]');
		const template = readJson(join(root, file));
		if (!Array.isArray(template.content)) fail(`${file}: нет массива content — это не шаблон Elementor.`);
		const payload = {
			title: opts.title || template.title,
			data: template.content,
			settings: template.page_settings || {},
		};

		const entry = state.pages[opts.slug];
		if (!entry) {
			const page = await api('POST', '/pages', { ...payload, slug: opts.slug, ...(opts.template && { kind: 'template' }) });
			state.pages[opts.slug] = { id: page.id, modified_gmt: page.modified_gmt };
			saveState();
			if (page.type === 'template') {
				console.log(`✓ Блок #${page.id} «${page.title}» добавлен в «Мои шаблоны»`);
				return;
			}
			console.log(`✓ Создан черновик #${page.id} «${page.title}»`);
			if (opts.publish) console.log('  Новая страница всегда создаётся черновиком; для публикации повторите push с --publish.');
			return;
		}

		const remote = await api('GET', `/pages/${entry.id}`);
		console.log(`  Резервная копия: ${backup(opts.slug, remote)}`);

		// Фото галерей — зона редакторов: их меняют в Elementor на сайте. Переносим подборки
		// с сайта в выкладываемую версию (n-я галерея → n-я галерея), если не задан --reset-gallery.
		const kept = opts['reset-gallery'] ? 0 : keepGalleries(remote.data, payload.data);
		if (kept) console.log(`  Фото галерей взяты с сайта (${kept} шт.) — их правят в Elementor.`);

		let base = entry.modified_gmt;
		if (remote.modified_gmt !== base) {
			if (!opts.overwrite) {
				fail(`Страницу #${entry.id} изменили на сайте (${remote.modified_gmt}) после последней выкладки (${base}).\n` +
					'  Версия с сайта сохранена в backups/. Если менялись только фото — смело повторяйте с --overwrite:\n' +
					'  галереи с сайта сохранятся. Иные правки с сайта нужно перенести в исходники.');
			}
			base = remote.modified_gmt;
			console.log('  ⚠ Перезаписываю правки, сделанные на сайте (--overwrite); они сохранены в резервной копии.');
		}
		try {
			const page = await api('PUT', `/pages/${entry.id}`, {
				...payload,
				base_modified: base,
				...(opts.publish && { status: 'publish' }),
				...(opts.draft && { status: 'draft' }),
				...(typeof opts.rename === 'string' && { slug: opts.rename }),
				...(opts.noindex && { noindex: true }),
				...(opts.index && { noindex: false }),
			});
			if (page.slug !== opts.slug) delete state.pages[opts.slug];
			state.pages[page.slug] = { id: page.id, modified_gmt: page.modified_gmt };
			saveState();
			console.log(`✓ Обновлена страница #${page.id} (${page.status}${page.noindex ? ', скрыта от поисковиков' : ''}), версий в истории: ${page.history}`);
			if (page.status === 'publish') console.log(`  ${page.link}`);
		} catch (e) {
			fail(`${e.message}${e.status === 409 ? ' (конфликт)' : ''}`);
		}
	},

	/** Библиотека блоков: каждый dist/blocks/NN-name.json → шаблон «AKT · …» в «Мои шаблоны». */
	async blocks(dir = 'dist/blocks', opts = {}) {
		const files = readdirSync(join(root, dir)).filter((f) => f.endsWith('.json')).sort();
		if (!files.length) fail(`В ${dir} нет блоков — сначала node elementor/build-conference-14.mjs`);
		for (const f of files) {
			const slug = `akt-block-${f.replace(/^\d+-/, '').replace(/\.json$/, '')}`;
			console.log(`— ${f} → ${slug}`);
			await commands.push(join(dir, f), { ...opts, slug, template: true });
		}
	},

	async pull(slug) {
		const remote = await api('GET', `/pages/${pageId(slug)}`);
		console.log(`✓ Сохранено: ${backup(slug, remote)} (изменена ${remote.modified_gmt})`);
	},

	async preview(slug) {
		const p = await api('GET', `/pages/${pageId(slug)}/preview`);
		console.log(p.url);
		console.log(`(действует до ${p.expires})`);
	},

	async rollback(slug) {
		const id = pageId(slug);
		console.log(`  Резервная копия: ${backup(slug, await api('GET', `/pages/${id}`))}`);
		const page = await api('POST', `/pages/${id}/rollback`);
		state.pages[slug] = { id, modified_gmt: page.modified_gmt };
		saveState();
		console.log(`✓ Откат выполнен: #${id} (${page.status}), осталось версий: ${page.history}`);
	},

	async css(action, opts) {
		if (action === 'push') {
			const file = opts._[0] || 'wp-plugin/akt-design-system/assets/akt.css';
			const r = await api('PUT', '/css', { css: readFileSync(join(root, file), 'utf8') });
			console.log(`✓ CSS выложен (${file}), источник на сайте: ${r.source}`);
		} else if (action === 'rollback') {
			console.log(`✓ CSS откатан, источник: ${(await api('POST', '/css/rollback')).source}`);
		} else if (action === 'reset') {
			console.log(`✓ CSS сброшен к файлу плагина: ${(await api('DELETE', '/css')).source}`);
		} else {
			fail('Использование: css push [file] | css rollback | css reset');
		}
	},
};

// ---------- запуск ----------

const [cmd, ...rest] = process.argv.slice(2);
const opts = { _: [] };
for (let i = 0; i < rest.length; i++) {
	const a = rest[i];
	if (a.startsWith('--')) {
		const key = a.slice(2);
		opts[key] = rest[i + 1] && !rest[i + 1].startsWith('--') && ['slug', 'title', 'rename'].includes(key) ? rest[++i] : true;
	} else {
		opts._.push(a);
	}
}

try {
	if (!commands[cmd]) {
		console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 12).join('\n'));
		if (cmd) process.exitCode = 1;
	} else if (cmd === 'push') await commands.push(opts._[0], opts);
	else if (cmd === 'css') await commands.css(opts._[0], { _: opts._.slice(1) });
	else await commands[cmd](opts._[0], opts);
} catch (e) {
	const denied = e.status === 401 || e.status === 403;
	console.error(`✗ ${denied ? `Доступ запрещён (${e.status}): ` : ''}${e.message}`);
	if (!(e instanceof Fail) && !e.status) console.error(e.stack);
	process.exitCode = 1;
}
