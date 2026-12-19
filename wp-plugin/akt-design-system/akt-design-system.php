<?php
/**
 * Plugin Name: AKT Design System
 * Description: Общие стили (классы akt-*), блоки-шорткоды и безопасная выкладка страниц для сайта НОЦ АКТ. Стили подключаются только на страницах, собранных из блоков akt-*; остальные страницы не затрагиваются.
 * Version: 0.3.0
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * Author: НОЦ АКТ ЮУрГУ
 * Text Domain: akt-ds
 */

defined( 'ABSPATH' ) || exit;

define( 'AKT_DS_VERSION', '0.3.0' );
define( 'AKT_DS_FILE', __FILE__ );

require_once __DIR__ . '/includes/deploy.php';
require_once __DIR__ . '/includes/widgets.php';

/**
 * Страница собрана из блоков дизайн-системы: создана через выкладку
 * или содержит классы akt-* в данных Elementor.
 */
function akt_ds_is_akt_page( $post_id ) {
	if ( ! $post_id ) {
		return false;
	}
	if ( get_post_meta( $post_id, '_akt_managed', true ) ) {
		return true;
	}
	$data = get_post_meta( $post_id, '_elementor_data', true );
	return is_string( $data ) && false !== strpos( $data, 'akt-' );
}

/** Текущая страница — страница дизайн-системы. */
function akt_ds_is_current_akt_page() {
	return is_singular() && akt_ds_is_akt_page( get_queried_object_id() );
}

/**
 * Общий CSS — только на страницах дизайн-системы (на сайте и в предпросмотре
 * редактора Elementor). Подключается последним (PHP_INT_MAX + зависимость от
 * elementor-frontend): Elementor ставит свои стили позже обычного приоритета,
 * а наш CSS должен перебивать их дефолты при равной специфичности.
 *
 * Источник: CSS, выложенный через /akt/v1/css (опция akt_ds_css), иначе файл плагина.
 */
add_action(
	'wp_enqueue_scripts',
	static function () {
		if ( ! akt_ds_is_current_akt_page() ) {
			return;
		}
		$deps     = wp_style_is( 'elementor-frontend', 'registered' ) ? array( 'elementor-frontend' ) : array();
		$deployed = get_option( 'akt_ds_css', '' );
		if ( is_string( $deployed ) && '' !== $deployed ) {
			wp_register_style( 'akt-ds', false, $deps, AKT_DS_VERSION . '.' . substr( md5( $deployed ), 0, 8 ) );
			wp_enqueue_style( 'akt-ds' );
			wp_add_inline_style( 'akt-ds', $deployed );
		} else {
			$css = plugin_dir_path( __FILE__ ) . 'assets/akt.css';
			$ver = AKT_DS_VERSION . '.' . ( file_exists( $css ) ? filemtime( $css ) : '0' );
			wp_enqueue_style( 'akt-ds', plugins_url( 'assets/akt.css', __FILE__ ), $deps, $ver );
		}

		// Картинка шапки — «Изображение записи» страницы (в Elementor: шестерёнка → Изображение записи).
		// Без неё — астероид по умолчанию из akt.css.
		$hero = get_the_post_thumbnail_url( get_queried_object_id(), 'full' );
		if ( $hero ) {
			wp_add_inline_style( 'akt-ds', ':root{--akt-hero-image:url("' . esc_url( $hero ) . '")}' );
		}
	},
	PHP_INT_MAX
);

// Страницы дизайн-системы рисуют свою шапку: заголовок и «хлебные крошки» OceanWP не нужны.
add_filter(
	'ocean_display_page_header',
	static function ( $show ) {
		return akt_ds_is_current_akt_page() ? false : $show;
	}
);

/**
 * Римская запись номера конференции.
 */
function akt_ds_roman( $number ) {
	$map    = array( 1000 => 'M', 900 => 'CM', 500 => 'D', 400 => 'CD', 100 => 'C', 90 => 'XC', 50 => 'L', 40 => 'XL', 10 => 'X', 9 => 'IX', 5 => 'V', 4 => 'IV', 1 => 'I' );
	$result = '';
	foreach ( $map as $value => $roman ) {
		while ( $number >= $value ) {
			$result .= $roman;
			$number -= $value;
		}
	}
	return $result;
}

/**
 * [akt_archive exclude="14"] — то же, что виджет «AKT · Архив конференций» (оставлен для совместимости).
 */
add_shortcode(
	'akt_archive',
	static function ( $atts ) {
		$atts = shortcode_atts( array( 'exclude' => '' ), $atts, 'akt_archive' );
		return akt_ds_archive_html( array_filter( array_map( 'intval', explode( ',', $atts['exclude'] ) ) ) );
	}
);

/**
 * [akt_gallery ids="1,2,3"]
 * Сетка фотографий из медиатеки. Ссылки ведут на полный размер —
 * их открывает встроенный лайтбокс Elementor.
 */
add_shortcode(
	'akt_gallery',
	static function ( $atts ) {
		$atts = shortcode_atts( array( 'ids' => '', 'size' => 'medium_large' ), $atts, 'akt_gallery' );
		$ids  = array_filter( array_map( 'intval', explode( ',', $atts['ids'] ) ) );
		if ( ! $ids ) {
			return '';
		}

		$gallery_id = 'akt-gallery-' . wp_unique_id();
		$html       = '<div class="akt-gallery">';
		foreach ( $ids as $id ) {
			$full = wp_get_attachment_image_url( $id, 'full' );
			if ( ! $full ) {
				continue;
			}
			$html .= sprintf(
				'<a class="akt-gallery__item" href="%s" data-elementor-open-lightbox="yes" data-elementor-lightbox-slideshow="%s">%s</a>',
				esc_url( $full ),
				esc_attr( $gallery_id ),
				wp_get_attachment_image( $id, $atts['size'], false, array( 'loading' => 'lazy' ) )
			);
		}
		return $html . '</div>';
	}
);

/**
 * [akt_video rutube="ID"] или [akt_video youtube="ID"] — то же, что виджет «AKT · Видео»
 * (оставлен для совместимости). Принимается только ссылка/идентификатор ролика.
 */
add_shortcode(
	'akt_video',
	static function ( $atts ) {
		$atts = shortcode_atts( array( 'rutube' => '', 'youtube' => '', 'title' => 'Видео' ), $atts, 'akt_video' );
		return akt_ds_video_html( '' !== $atts['rutube'] ? $atts['rutube'] : $atts['youtube'], $atts['title'] );
	}
);
