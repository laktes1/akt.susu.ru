<?php
/**
 * Виджеты Elementor дизайн-системы AKT (категория «AKT — дизайн-система» в панели Elementor).
 *
 *  - «AKT · Видео»               — ролик Rutube/YouTube по обычной ссылке;
 *  - «AKT · Архив конференций»   — список прошлых конференций, собирается сам.
 *
 * Оформление — из assets/akt.css, вкладка «Стиль» у виджетов не нужна.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Адрес встраивания по ссылке на ролик (или ID). Пустая строка — ссылка не распознана.
 */
function akt_ds_video_src( $url ) {
	$url = trim( (string) $url );
	if ( preg_match( '~(?:rutube\.ru/(?:video|play/embed|shorts)/)?([a-f0-9]{32})~i', $url, $m ) ) {
		return 'https://rutube.ru/play/embed/' . strtolower( $m[1] ) . '/';
	}
	if ( preg_match( '~(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/|live/))([A-Za-z0-9_-]{11})~', $url, $m )
		|| preg_match( '~^([A-Za-z0-9_-]{11})$~', $url, $m ) ) {
		return 'https://www.youtube-nocookie.com/embed/' . $m[1];
	}
	return '';
}

function akt_ds_video_html( $url, $title ) {
	$src = akt_ds_video_src( $url );
	if ( '' === $src ) {
		return '';
	}
	return sprintf(
		'<div class="akt-video"><iframe src="%s" title="%s" allow="clipboard-write; autoplay; fullscreen" allowfullscreen loading="lazy"></iframe></div>',
		esc_url( $src ),
		esc_attr( '' !== trim( (string) $title ) ? $title : 'Видео' )
	);
}

/**
 * Номер конференции по адресу страницы: conference_meteor14, conference_meteor14_test → 14.
 */
function akt_ds_conference_number( $post_id ) {
	$post = get_post( $post_id );
	return ( $post && preg_match( '/^conference_meteor(\d+)/', $post->post_name, $m ) ) ? (int) $m[1] : 0;
}

/**
 * Список прошлых конференций: опубликованные страницы conference_meteorN по убыванию номера.
 *
 * @param int[] $exclude Номера, которые не показывать.
 */
function akt_ds_archive_html( array $exclude ) {
	$items = array();
	foreach ( get_pages( array( 'post_status' => 'publish' ) ) as $page ) {
		if ( preg_match( '/^conference_meteor(\d+)$/', $page->post_name, $m ) && ! in_array( (int) $m[1], $exclude, true ) ) {
			$items[ (int) $m[1] ] = get_permalink( $page );
		}
	}
	if ( ! $items ) {
		return '';
	}
	krsort( $items );

	$html = '<ul class="akt-archive">';
	foreach ( $items as $number => $url ) {
		$html .= sprintf(
			'<li><a href="%s"><span class="akt-archive__num">%s</span><span class="akt-archive__label">конференция</span></a></li>',
			esc_url( $url ),
			esc_html( akt_ds_roman( $number ) )
		);
	}
	return $html . '</ul>';
}

function akt_ds_is_elementor_edit_mode() {
	return class_exists( '\Elementor\Plugin' ) && \Elementor\Plugin::$instance->editor && \Elementor\Plugin::$instance->editor->is_edit_mode();
}

function akt_ds_editor_hint( $text ) {
	return akt_ds_is_elementor_edit_mode() ? '<div class="akt-editor-hint">' . esc_html( $text ) . '</div>' : '';
}

// ---------- Регистрация в Elementor ----------

add_action(
	'elementor/elements/categories_registered',
	static function ( $manager ) {
		$manager->add_category( 'akt', array( 'title' => 'AKT — дизайн-система', 'icon' => 'eicon-star' ) );
	}
);

add_action(
	'elementor/widgets/register',
	static function ( $widgets_manager ) {
		require_once __DIR__ . '/widget-classes.php';
		$widgets_manager->register( new AKT_DS_Video_Widget() );
		$widgets_manager->register( new AKT_DS_Archive_Widget() );
	}
);
