// Собирает страницу XIV конференции из блоков дизайн-системы AKT.
//
//   node elementor/build-conference-14.mjs
//
// Результат:
//   dist/akt-conference-14.json — шаблон для импорта в Elementor
//                                 («Шаблоны → Сохранённые шаблоны → Импорт»)
//   preview/index.html          — локальный макет с настоящими CSS Elementor/OceanWP
//                                 с сайта и нашим akt.css (для проверки вёрстки)
//
// Стили в шаблон не пишутся: только CSS-классы akt-* (см. wp-plugin/akt-design-system).

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- конструктор элементов ----------

let seq = 0;
const nextId = () => (0xa000000 + ++seq * 7919).toString(16).slice(-7);

// Названия блоков в Навигаторе Elementor и в библиотеке «Мои шаблоны»
const SECTION_NAMES = {
	top: 'Шапка конференции',
	sections: 'Секции конференции',
	about: 'О мероприятии, цели и задачи',
	participants: 'Участникам и документы',
	gallery: 'Фотолетопись и видео',
	publications: 'Публикации',
	archive: 'Архив конференций',
	contacts: 'Организаторы и контакты',
};

/** Внешняя секция страницы (boxed). */
const section = (cls, id, tag, ...elements) => ({
	id: nextId(), elType: 'container', isInner: false,
	settings: {
		content_width: 'boxed', css_classes: cls,
		...(SECTION_NAMES[id] && { _title: SECTION_NAMES[id] }),
		...(id && { _element_id: id }), ...(tag && { html_tag: tag }),
	},
	elements,
});
/** Подпись блока в Навигаторе Elementor. */
const named = (title, el) => {
	el.settings._title = title;
	return el;
};
/** Вложенный контейнер (full width). */
const box = (cls, ...elements) => ({
	id: nextId(), elType: 'container', isInner: true,
	settings: { content_width: 'full', css_classes: cls },
	elements,
});
const widget = (widgetType, settings, cls = '') => ({
	id: nextId(), elType: 'widget', widgetType,
	settings: { ...settings, ...(cls && { _css_classes: cls }) },
	elements: [],
});

const link = (url) => ({ url, is_external: /^https?:/.test(url) && !url.includes('akt.susu.ru') ? 'on' : '', nofollow: '', custom_attributes: '' });
const fa = (name) => ({ value: `fas fa-${name}`, library: 'fa-solid' });

const heading = (title, tag = 'h2', cls = '') => widget('heading', { title, header_size: tag }, cls);
const kicker = (title) => heading(title, 'div', 'akt-kicker');
const text = (html, cls = '') => widget('text-editor', { editor: html }, cls);
const button = (label, url, ghost = false) => widget('button', { text: label, link: link(url) }, ghost ? 'akt-btn akt-btn--ghost' : 'akt-btn');
const icon = (name) => widget('icon', { selected_icon: fa(name) }, 'akt-icon');
const shortcode = (code) => widget('shortcode', { shortcode: code });
const list = (variant, items, inline = false) => widget('icon-list', {
	view: inline ? 'inline' : 'traditional',
	icon_list: items.map(([iconName, label, url]) => ({
		_id: nextId(), text: label, selected_icon: fa(iconName), link: link(url || ''),
	})),
}, `akt-list akt-list--${variant}`);

const ul = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

// ---------- данные ----------

const REGISTER = 'https://forms.yandex.ru/u/6aeefd0fde8ec339bb856ce9';
const UP = 'https://akt.susu.ru/wp-content/uploads';
// Фото галереи: [ID вложения в медиатеке, имя файла]. Порядок как на текущей странице XIV.
// На сайте их меняют в Elementor (виджет «Базовая галерея» → «Добавить изображения»).
const GALLERY = [
	[2291, '29-16'], [2293, '29-11'], [2307, '28-21'], [2294, '29-08'], [2295, '29-05'], [2296, '29-02'], [2310, '28-13'],
	[2297, '28-59'], [2298, '28-56'], [2309, '28-16'], [2299, '28-53'], [2300, '28-49'], [2301, '28-43'], [2302, '28-37'],
	[2303, '28-33'], [2304, '28-30'], [2305, '28-27'], [2306, '28-24'], [2308, '28-18'], [2292, '29-13'], [2311, '27-52'],
].map(([id, time]) => ({ id, url: `${UP}/2025/11/photo_2025-11-05_09-${time}.jpg` }));

/** Галерея из медиатеки: стандартный виджет Elementor, вид — из класса akt-photos. */
const gallery = (images) => widget('image-gallery', {
	wp_gallery: images,
	thumbnail_size: 'medium_large',
	gallery_columns: '4',
	gallery_link: 'file',
	open_lightbox: 'yes',
	gallery_display_caption: 'none',
}, 'akt-photos');

// ---------- страница ----------

const content = [
	section('akt-hero', 'top', 'header',
		kicker('Южно-Уральский государственный университет'),
		named('Номер и название', box('akt-row akt-row--top',
			heading('XIV', 'div', 'akt-hero__num'),
			heading('Всероссийская<br>научно-техническая<br>конференция', 'div', 'akt-hero__sub'),
		)),
		heading('Астероидная<br>безопасность', 'h1', 'akt-hero__name'),
		list('meta', [
			['calendar-alt', '16–17 декабря 2026 г.'],
			['map-marker-alt', 'Челябинск, ЮУрГУ, УК «СИГМА»'],
		], true),
		box('akt-row',
			button('Зарегистрироваться →', REGISTER),
			button('О конференции', '#about', true),
		),
	),

	section('akt-section akt-section--strip', 'sections', 'section',
		kicker('Научные направления'),
		heading('Секции конференции'),
		text('<p>Шесть направлений — от конструкций авиационной и ракетно-космической техники до проектов школьников.</p>', 'akt-lead'),
		box('akt-grid akt-grid--6',
			...[
				['space-shuttle', 'Конструкции авиационной и ракетно-космической техники'],
				['rocket', 'Авиационные и ракетные двигатели'],
				['crosshairs', 'Системы управления авиационной и ракетно-космической техники'],
				['microchip', 'Информационные технологии в авиационной и ракетно-космической технике'],
				['solar-panel', 'Системы энергообеспечения авиационной и ракетно-космической техники'],
				['school', 'Школьная секция'],
			].map(([i, t], n) => named(`Секция ${n + 1}`, box('akt-card akt-card--center', icon(i), heading(`Секция ${n + 1}`, 'div', 'akt-card__num'), heading(t, 'h3')))),
		),
	),

	section('akt-section', 'about', 'section',
		box('akt-grid akt-grid--2',
			box('akt-panel',
				kicker('О мероприятии'),
				heading('Наука, инженерия и новые решения'),
				text('<p>Дважды в год на всероссийской конференции «Астероидная безопасность» проходит смотр достижений студентов в экспериментальной и проектной деятельности, презентуются новые научные разработки и технологии.</p>'
					+ '<p>Основные темы — конструкции и двигатели, системы управления, информационные технологии и энергообеспечение авиационной и ракетно-космической техники.</p>'),
			),
			box('akt-panel',
				kicker('Главное'),
				heading('Когда и где', 'h3'),
				list('facts', [
					['calendar-alt', '16–17 декабря 2026 года'],
					['map-marker-alt', 'Конференц-зал УК «СИГМА», 2 этаж, пр. Ленина, 78В, Челябинск'],
					['clock', 'Регистрация до 12 декабря 2026 г., 23:59 по местному времени'],
					['book', 'Сборник докладов в РИНЦ, публикация бесплатная'],
				]),
				button('Зарегистрироваться →', REGISTER),
			),
		),
		box('akt-grid akt-grid--3',
			...[
				['01 / Цель', 'Поддержка молодых исследователей', 'Выявление и поддержка творческого и интеллектуального потенциала студентов и школьников, конкурсный смотр достижений проектной и экспериментальной деятельности студентов, молодых учёных и сотрудников предприятий-партнёров.'],
				['02 / Цель', 'Презентация разработок', 'Презентация современных технологий, научных разработок и интеллектуальных решений.'],
				['03 / Цель', 'Развитие науки и образования', 'Развитие научно-исследовательской и инновационной деятельности молодых учёных, преподавателей, аспирантов, сотрудников профильных предприятий и студентов, совершенствование учебного процесса и повышение качества образования.'],
			].map(([n, h, t]) => named(n, box('akt-card', heading(n, 'div', 'akt-card__num'), heading(h, 'h3'), text(`<p>${t}</p>`)))),
		),
		box('akt-panel',
			heading('Задачи конференции', 'h3'),
			text(ul([
				'Развитие интеллектуального потенциала студентов, привлечение их к научно-исследовательским и проектно-конструкторским разработкам.',
				'Демонстрация и пропаганда лучших достижений студентов и сотрудников предприятий-партнёров в проектном обучении.',
				'Совершенствование научно-исследовательской и проектно-конструкторской ориентации, содействие в самоопределении с учётом потребностей рынка труда.',
				'Экспертно-аналитическая поддержка потенциала обучающихся.',
			])),
		),
	),

	section('akt-section akt-section--alt', 'participants', 'section',
		kicker('Участникам'),
		heading('Как принять участие'),
		box('akt-grid akt-grid--2',
			box('akt-panel',
				heading('К участию приглашаются', 'h3'),
				text('<p>Научные центры и коллективы, образовательные организации, федеральные и региональные министерства и ведомства, компании, производящие аэрокосмическую технику и учебные материалы, учёные и изобретатели, преподаватели, представители бизнеса, аспиранты, студенты и школьники.</p>'),
				text('<p><strong>Регистрация до 12 декабря 2026 г., 23:59 по местному времени.</strong><br>Зарегистрироваться нужно и докладчикам, и слушателям.</p>', 'akt-notice'),
				button('Перейти к регистрации →', REGISTER),
			),
			box('akt-panel',
				heading('Докладчикам с публикацией', 'h3'),
				text('<p>Помимо регистрации до 12 декабря 2026 г. пришлите статью и комплект документов на <a href="mailto:gortmv@susu.ru">gortmv@susu.ru</a> — Горт Максим Владимирович.</p>'
					+ '<p>Все материалы проверяются на плагиат. Организатор вправе отклонить материалы, не соответствующие тематике конференции или требованиям оформления.</p>'),
			),
		),
		named('Документы', box('akt-panel',
			heading('Необходимые документы', 'h3'),
			list('docs', [
				['file-word', 'Требования к оформлению', `${UP}/2026/04/requirements_2026.doc`],
				['file-word', 'Требования к публикации', `${UP}/2025/03/requirements_article_2025.docx`],
				['file-word', 'Шаблон статьи', `${UP}/2026/04/template_article2026.doc`],
				['file-word', 'Экспертное заключение', `${UP}/2026/04/expert_opinion_2026.docx`],
				['file-word', 'Лицензионный договор', `${UP}/2026/04/agreement_2026.doc`],
				['file-pdf', 'Согласие на обработку персональных данных', `${UP}/2026/04/consent_personal_data.pdf`],
				['file-powerpoint', 'Шаблон презентации для выступления', 'https://disk.yandex.ru/i/4GPZcqzQoUSsnw'],
			]),
		)),
	),

	section('akt-section', 'gallery', 'section',
		kicker('Фотолетопись'),
		heading('Как проходили предыдущие конференции'),
		text('<p>Выступления, работа экспертов, награждение и участники. Нажмите на снимок, чтобы открыть его крупнее.</p>', 'akt-lead'),
		gallery(GALLERY),
		box('akt-grid akt-grid--2',
			box('akt-panel',
				kicker('Видео'),
				heading('XII конференция «Астероидная безопасность»', 'h3'),
				text('<p>Ролик о XII конференции «Астероидная безопасность», декабрь 2025 года.</p>'),
				button('Зарегистрироваться на XIV →', REGISTER),
			),
			widget('akt-video', { url: 'https://rutube.ru/video/1d709018b7dd8db51b6f13244043d9b4/', title: 'XII конференция «Астероидная безопасность»' }),
		),
	),

	section('akt-section akt-section--alt', 'publications', 'section',
		kicker('Публикации'),
		heading('По итогам конференции'),
		box('akt-grid akt-grid--2',
			box('akt-panel',
				heading('Сборник докладов «Астероидная безопасность»', 'h3'),
				text(ul([
					'По результатам участия выпускается сборник докладов.',
					'Сборник входит в РИНЦ.',
					'Публикация статей бесплатная.',
					'Возможность представить результаты своей работы научному сообществу.',
				])),
				button('Сборник 10–11 конференции ↗', 'https://elibrary.ru/item.asp?id=82835557', true),
			),
			box('akt-panel',
				heading('Дополнительно — журнал «Вестник ЮУрГУ. Серия „Машиностроение“»', 'h3'),
				text('<p>Статья должна соответствовать научным направлениям и рубрикам журнала. В одном номере допускается одна статья автора.</p>'
					+ '<p>Экспертные заключения оформляют кураторы конференции, авторские документы согласуются с редакцией.</p>'
					+ '<p><strong>Публикация платная — 2 300 ₽ за статью</strong>, оплата по счёту или наличными от физлица.</p>'
					+ '<p>Вопросы публикации — в редакцию: Дмитрий Валерьевич Ардашев, <a href="mailto:ardashevdv@susu.ru">ardashevdv@susu.ru</a>.</p>'),
				// Ссылки взяты со страниц VII–XII (на XIII/XIV стояли битые article_template.docx и license_agreement.pdf)
				list('docs', [
					['file-word', 'Требования к рукописям статей', `${UP}/2023/04/req_for_manuscripts_vestnik.doc`],
					['file-word', 'Шаблон статьи', `${UP}/2023/04/article_template_vestnik.doc`],
					['file-word', 'Шаблон рецензии', `${UP}/2024/11/review_template_vestnik.doc`],
				]),
				button('Сайт журнала ↗', 'https://vestnik.susu.ru/engineering', true),
			),
		),
	),

	section('akt-section', 'archive', 'section',
		kicker('История'),
		heading('Предыдущие конференции'),
		widget('akt-archive', { exclude: '' }),
	),

	section('akt-section akt-section--dark', 'contacts', 'footer',
		kicker('Контакты'),
		heading('Организаторы и контакты'),
		box('akt-grid akt-grid--3',
			box('akt-stack',
				heading('Организатор', 'h3'),
				text('<p>ФГАОУ ВО «ЮУрГУ (НИУ)», Аэрокосмический факультет Политехнического института, молодёжное конструкторское бюро «Астероид».</p>'),
			),
			box('akt-stack',
				heading('Место проведения', 'h3'),
				text('<p>Конференц-зал УК «СИГМА», 2 этаж<br>г. Челябинск, пр. Ленина, 78В</p>'),
			),
			box('akt-stack',
				heading('Оргкомитет', 'h3'),
				text('<p><a href="mailto:melnikovaoa@susu.ru">melnikovaoa@susu.ru</a><br><a href="mailto:gortmv@susu.ru">gortmv@susu.ru</a></p><p>454080, г. Челябинск, пр. Ленина, 85</p>'),
			),
		),
		widget('google_maps', { address: 'Челябинск, проспект Ленина, 78В', zoom: { unit: 'px', size: 16, sizes: [] } }, 'akt-map'),
	),
];

const template = {
	content,
	page_settings: { template: 'elementor_header_footer', hide_title: 'yes' },
	version: '0.4',
	title: 'XIV Всероссийская научно-техническая конференция «Астероидная безопасность»',
	type: 'page',
};

// ---------- макет для локальной проверки ----------

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const ROMAN = ['V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII'];
const GALLERY_FILES = ['29-16-682x450', '29-11-800x450', '28-21-682x450', '29-08-800x450', '29-05-800x450', '29-02-800x450', '28-13-800x450', '28-59-800x450', '28-56-800x450', '28-16-800x450', '28-53-800x450', '28-49-800x450', '28-43-519x450', '28-37-800x450', '28-33-800x450', '28-30-800x450', '28-27-800x450', '28-24-800x450', '28-18-682x450', '29-13-768x450', '27-52-800x450'];

// Упрощённая имитация вывода шорткодов плагина
const mockShortcode = (code) => {
	if (code.startsWith('[akt_archive')) {
		return '<ul class="akt-archive">' + [...ROMAN].reverse().map((r, i) => `<li><a href="https://akt.susu.ru/conference_meteor${13 - i}/"><span class="akt-archive__num">${r}</span><span class="akt-archive__label">конференция</span></a></li>`).join('') + '</ul>';
	}
	if (code.startsWith('[akt_gallery')) {
		return '<div class="akt-gallery">' + GALLERY_FILES.map((f) => `<a class="akt-gallery__item" href="#"><img loading="lazy" src="${UP}/2025/11/photo_2025-11-05_09-${f}.jpg" alt=""></a>`).join('') + '</div>';
	}
	const video = code.match(/^\[akt_video rutube="([a-f0-9]{32})"/);
	if (video) {
		return `<div class="akt-video"><iframe src="https://rutube.ru/play/embed/${video[1]}/" title="Видео" allow="clipboard-write; autoplay; fullscreen" allowfullscreen loading="lazy"></iframe></div>`;
	}
	return esc(code);
};

// Разметка повторяет вывод Elementor 4.x (контейнеры + обёртка widget-container)
const render = (el) => {
	const s = el.settings;
	if (el.elType === 'container') {
		const tag = s.html_tag || 'div';
		const boxed = s.content_width === 'boxed';
		const cls = ['elementor-element', `elementor-element-${el.id}`, boxed ? 'e-con-boxed' : 'e-con-full', 'e-flex', 'e-con', el.isInner ? 'e-child' : 'e-parent', s.css_classes].filter(Boolean).join(' ');
		const inner = el.elements.map(render).join('\n');
		return `<${tag} class="${cls}"${s._element_id ? ` id="${s._element_id}"` : ''} data-element_type="container">${boxed ? `<div class="e-con-inner">${inner}</div>` : inner}</${tag}>`;
	}
	const extra = {
		'icon-list': `elementor-icon-list--layout-${s.view === 'inline' ? 'inline' : 'traditional'} elementor-list-item-link-full_width`,
		icon: 'elementor-view-default',
	}[el.widgetType] || '';
	let body = '';
	switch (el.widgetType) {
		case 'heading': body = `<${s.header_size} class="elementor-heading-title elementor-size-default">${s.title}</${s.header_size}>`; break;
		case 'text-editor': body = s.editor; break;
		case 'button': body = `<div class="elementor-button-wrapper"><a class="elementor-button elementor-button-link elementor-size-sm" href="${s.link.url}"><span class="elementor-button-content-wrapper"><span class="elementor-button-text">${s.text}</span></span></a></div>`; break;
		case 'icon': body = `<div class="elementor-icon-wrapper"><div class="elementor-icon"><i aria-hidden="true" class="${s.selected_icon.value}"></i></div></div>`; break;
		case 'icon-list': {
			const inline = s.view === 'inline';
			body = `<ul class="elementor-icon-list-items${inline ? ' elementor-inline-items' : ''}">` + s.icon_list.map((it) => {
				const inner = `<span class="elementor-icon-list-icon"><i aria-hidden="true" class="${it.selected_icon.value}"></i></span><span class="elementor-icon-list-text">${it.text}</span>`;
				return `<li class="elementor-icon-list-item${inline ? ' elementor-inline-item' : ''}">${it.link.url ? `<a href="${it.link.url}">${inner}</a>` : inner}</li>`;
			}).join('') + '</ul>';
			break;
		}
		case 'shortcode': body = `<div class="elementor-shortcode">${mockShortcode(s.shortcode)}</div>`; break;
		case 'html': body = s.html; break;
		case 'akt-archive': body = mockShortcode('[akt_archive]'); break;
		case 'akt-video': body = mockShortcode(`[akt_video rutube="${(s.url.match(/[a-f0-9]{32}/) || [''])[0]}"]`); break;
		// Как выводит WordPress [gallery] (html5) внутри виджета Elementor «Базовая галерея»
		case 'image-gallery': body = `<div class="elementor-image-gallery"><div id="gallery-1" class="gallery galleryid-99999 gallery-columns-${s.gallery_columns} gallery-size-${s.thumbnail_size}">`
			+ s.wp_gallery.map((img) => `<figure class="gallery-item"><div class="gallery-icon landscape"><a data-elementor-open-lightbox="yes" href="${img.url}"><img loading="lazy" src="${img.url}" alt=""></a></div></figure>`).join('')
			+ '</div></div>'; break;
		case 'google_maps': body = `<div class="elementor-custom-embed"><iframe loading="lazy" src="https://maps.google.com/maps?q=${encodeURIComponent(s.address)}&amp;t=m&amp;z=${s.zoom.size}&amp;output=embed&amp;iwloc=near" title="${esc(s.address)}" aria-label="${esc(s.address)}"></iframe></div>`; break;
		default: throw new Error(`Нет рендера для виджета ${el.widgetType}`);
	}
	const cls = ['elementor-element', `elementor-element-${el.id}`, s._css_classes, extra, 'elementor-widget', `elementor-widget-${el.widgetType}`].filter(Boolean).join(' ');
	return `<div class="${cls}" data-element_type="widget" data-widget_type="${el.widgetType}.default"><div class="elementor-widget-container">${body}</div></div>`;
};

const SITE = 'https://akt.susu.ru/wp-content';
const css = [
	`${SITE}/themes/oceanwp/assets/css/style.min.css`,
	// Font Awesome 5 — с CDN: шрифты с akt.susu.ru не отдаются на localhost (CORS)
	'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/5.15.4/css/all.min.css',
	`${SITE}/plugins/elementor/assets/css/frontend.min.css`,
	`${SITE}/uploads/elementor/css/post-77.css`,
	`${SITE}/plugins/elementor/assets/css/widget-heading.min.css`,
	`${SITE}/plugins/elementor/assets/css/widget-icon-list.min.css`,
	`${SITE}/plugins/elementor/assets/css/widget-google_maps.min.css`,
].map((href) => `<link rel="stylesheet" href="${href}">`).join('\n');

// Дефолтные «глобальные» стили виджетов, которые Elementor пишет в post-*.css
// каждой страницы (взяты с текущей страницы XIV) — наш CSS обязан их перебивать.
const elementorDefaults = `
.elementor-widget-button .elementor-button{background-color:var(--e-global-color-accent);font-family:var(--e-global-typography-accent-font-family),Sans-serif;font-weight:var(--e-global-typography-accent-font-weight)}
.elementor-widget-heading .elementor-heading-title{font-family:var(--e-global-typography-primary-font-family),Sans-serif;font-weight:var(--e-global-typography-primary-font-weight);color:var(--e-global-color-primary)}
.elementor-widget-icon-list .elementor-icon-list-icon i{color:var(--e-global-color-primary)}
.elementor-widget-icon-list .elementor-icon-list-item > .elementor-icon-list-text,.elementor-widget-icon-list .elementor-icon-list-item > a{font-family:var(--e-global-typography-text-font-family),Sans-serif;font-size:var(--e-global-typography-text-font-size);font-weight:var(--e-global-typography-text-font-weight)}
.elementor-widget-icon-list .elementor-icon-list-text{color:var(--e-global-color-secondary)}
.elementor-widget-icon.elementor-view-default .elementor-icon{color:var(--e-global-color-primary);border-color:var(--e-global-color-primary)}
/* Значения по умолчанию, которые Elementor пишет в post-*.css для КАЖДОГО контейнера.
   Специфичность (0,3,0) выше, чем у классов akt-*, поэтому akt.css задаёт реальные
   свойства (display, flex-direction), а не только переменные. */
.elementor-99999 .elementor-element.e-con{--display:flex;--flex-direction:column;--container-widget-width:100%;--container-widget-height:initial;--container-widget-flex-grow:0;--container-widget-align-self:initial;--flex-wrap-mobile:wrap}
`;

// Отчёт о раскладке для отладки макета (пишется в лог elementor/serve.mjs)
const layoutReport = `<script>
addEventListener('load', () => setTimeout(() => {
	const box = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { cls: [...e.classList].filter((x) => x.startsWith('akt')).join(' '), x: r.x | 0, y: (r.y + scrollY) | 0, w: r.width | 0, h: r.height | 0, display: c.display }; };
	const pick = (sel) => [...document.querySelectorAll(sel)].map((e) => ({ sel, ...box(e) }));
	const report = {
		viewport: innerWidth,
		overflow: document.documentElement.scrollWidth > innerWidth,
		sections: [...document.querySelectorAll('.e-parent')].map(box),
		details: [...pick('.akt-map iframe'), ...pick('.akt-video iframe'), ...pick('.akt-row > .elementor-widget'), ...pick('.akt-grid--6 > .e-con').slice(0, 2)],
	};
	fetch('/__log', { method: 'POST', body: JSON.stringify(report) }).catch(() => {});
}, 1500));
</script>`;

const preview = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Макет: XIV конференция</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Roboto:300,400,600,700&amp;subset=cyrillic&amp;display=swap">
${css}
<style>${elementorDefaults}</style>
<link rel="stylesheet" href="/wp-plugin/akt-design-system/assets/akt.css">
<style>
/* Заглушка вертикальной шапки OceanWP — только для макета */
.mock-header{position:fixed;inset:0 auto 0 0;width:260px;background:#fff;box-shadow:3px 0 20px rgba(0,0,0,.12);padding:40px 24px;font:14px/1.4 Roboto,Arial,sans-serif;color:#666;z-index:10}
.mock-header b{display:block;color:#0b3159;margin-bottom:24px;letter-spacing:.05em}
.mock-main{margin-left:260px}
@media(max-width:959px){.mock-header{position:static;width:auto;padding:14px 20px}.mock-header b{margin:0}.mock-main{margin-left:0}}
</style>
</head>
<body class="page elementor-default elementor-kit-77 elementor-page">
<aside class="mock-header"><b>НОЦ АКТ</b>(меню темы OceanWP)</aside>
<main class="mock-main"><div class="elementor elementor-99999" data-elementor-type="wp-page">
${content.map(render).join('\n')}
</div></main>
${layoutReport}
</body>
</html>
`;

const write = (rel, data) => {
	const path = join(root, rel);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, data);
	console.log(`✓ ${rel} (${Buffer.byteLength(data)} байт)`);
};

write('dist/akt-conference-14.json', JSON.stringify(template, null, '\t'));
write('preview/index.html', preview);

// Макет «как в редакторе Elementor»: там умолчания Kit вешаются на каждый элемент
// (.elementor-N .elementor-element.elementor-element-ID …) и подключаются после нашего CSS.
const P = (id) => `.elementor-99999 .elementor-element.elementor-element-${id}`;
const editorRules = [];
const collect = (el) => {
	const p = P(el.id);
	switch (el.widgetType) {
		case 'heading': editorRules.push(`${p} .elementor-heading-title{font-family:var(--e-global-typography-primary-font-family),Sans-serif;font-weight:var(--e-global-typography-primary-font-weight);color:var(--e-global-color-primary)}`); break;
		case 'text-editor': editorRules.push(`${p}{color:var(--e-global-color-text);font-family:var(--e-global-typography-text-font-family),Sans-serif;font-size:var(--e-global-typography-text-font-size);font-weight:var(--e-global-typography-text-font-weight)}`); break;
		case 'button': editorRules.push(`${p} .elementor-button{background-color:var(--e-global-color-accent);font-family:var(--e-global-typography-accent-font-family),Sans-serif;font-weight:var(--e-global-typography-accent-font-weight)}`); break;
		case 'icon': editorRules.push(`${p}.elementor-view-default .elementor-icon{color:var(--e-global-color-primary);border-color:var(--e-global-color-primary)}`); break;
		case 'icon-list': editorRules.push(`${p} .elementor-icon-list-icon i{color:var(--e-global-color-primary)}${p} .elementor-icon-list-text{color:var(--e-global-color-secondary)}${p} .elementor-icon-list-item > a,${p} .elementor-icon-list-item > .elementor-icon-list-text{font-family:var(--e-global-typography-text-font-family),Sans-serif;font-size:var(--e-global-typography-text-font-size);font-weight:var(--e-global-typography-text-font-weight)}`); break;
		default:
	}
	(el.elements || []).forEach(collect);
};
content.forEach(collect);
write('preview/editor.html', preview.replace('</head>', `<style id="elementor-editor-emulation">${editorRules.join('\n')}</style>\n</head>`).replace('<title>Макет:', '<title>Макет (как в редакторе):'));

// ---------- библиотека блоков для Elementor «Мои шаблоны» ----------
// Каждый раздел страницы — отдельный шаблон «AKT · …». Галереи в шаблонах пустые:
// фото выбираются в медиатеке после вставки блока (иначе импорт скопирует картинки).
const blockTemplate = (sec) => {
	const copy = structuredClone(sec);
	const clean = (el) => {
		if (el.widgetType === 'image-gallery') el.settings.wp_gallery = [];
		(el.elements || []).forEach(clean);
	};
	clean(copy);
	return { content: [copy], page_settings: [], version: '0.4', title: `AKT · ${copy.settings._title}`, type: 'container' };
};
content.forEach((sec, i) => {
	write(`dist/blocks/${String(i + 1).padStart(2, '0')}-${sec.settings._element_id}.json`, JSON.stringify(blockTemplate(sec), null, '\t'));
});
