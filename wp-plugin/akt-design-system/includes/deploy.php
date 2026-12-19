<?php
/**
 * Безопасная выкладка страниц через REST API: /wp-json/akt/v1/...
 *
 * Модель безопасности (все проверки на сервере, не в клиенте):
 *  - доступ только у роли «AKT Deployer» (capability akt_deploy); у роли нет прав
 *    редактировать обычные записи, ставить плагины, менять настройки и пользователей;
 *  - менять можно только страницы, созданные этим API (meta _akt_managed);
 *  - новые страницы — всегда черновики; публикация — отдельный явный параметр;
 *  - удалять страницы через API нельзя;
 *  - перед каждой записью прежняя версия уходит в историю (AKT_DS_HISTORY шт.), есть откат;
 *  - запись отклоняется (409), если страницу правили в админке после последнего чтения;
 *  - контент: только разрешённые виджеты, текст через wp_kses_post, ссылки через
 *    esc_url_raw, шорткоды только [akt_*]; виджет «HTML» и скрипты запрещены;
 *  - CSS дизайн-системы подключается только на страницах дизайн-системы.
 */

defined( 'ABSPATH' ) || exit;

const AKT_DS_CAP      = 'akt_deploy';
const AKT_DS_HISTORY  = 10;
const AKT_DS_MAX_BODY = 2097152;
const AKT_DS_WIDGETS  = array( 'heading', 'text-editor', 'button', 'icon', 'icon-list', 'shortcode', 'google_maps', 'image', 'image-gallery', 'spacer', 'divider', 'akt-video', 'akt-archive' );

// ---------- Роль ----------

add_action(
	'init',
	static function () {
		if ( ! get_role( 'akt_deployer' ) ) {
			add_role( 'akt_deployer', 'AKT Deployer', array( 'read' => true, AKT_DS_CAP => true ) );
		}
	}
);

// ---------- Аутентификация за nginx ----------

/**
 * Хостинг (nginx) не передаёт в PHP заголовок Authorization. Клиент выкладки дублирует
 * его в X-AKT-Authorization. Действует только для запросов к /akt/v1/.
 *
 * @return array{0:string,1:string}|null Логин и пароль приложения из X-AKT-Authorization.
 */
function akt_ds_header_credentials() {
	// phpcs:disable WordPress.Security.ValidatedSanitizedInput -- значения только передаются в проверку ядра.
	if ( empty( $_SERVER['HTTP_X_AKT_AUTHORIZATION'] ) ) {
		return null;
	}
	$uri = isset( $_SERVER['REQUEST_URI'] ) ? rawurldecode( wp_unslash( $_SERVER['REQUEST_URI'] ) ) : '';
	if ( false === strpos( $uri, '/akt/v1/' ) ) {
		return null;
	}
	$header = wp_unslash( $_SERVER['HTTP_X_AKT_AUTHORIZATION'] );
	// phpcs:enable
	if ( 0 !== stripos( $header, 'basic ' ) ) {
		return null;
	}
	$decoded = base64_decode( substr( $header, 6 ), true ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions
	if ( false === $decoded || false === strpos( $decoded, ':' ) ) {
		return null;
	}
	return explode( ':', $decoded, 2 );
}

// 1) Сразу при загрузке плагина: отдаём данные штатной проверке ядра
//    (wp_validate_application_password читает PHP_AUTH_USER/PW).
if ( empty( $_SERVER['PHP_AUTH_USER'] ) && akt_ds_header_credentials() ) {
	list( $_SERVER['PHP_AUTH_USER'], $_SERVER['PHP_AUTH_PW'] ) = akt_ds_header_credentials();
}

// 2) Запасной путь, если текущего пользователя определили раньше загрузки плагина
//    (ранний код хостинга или другого плагина): та же функция ядра, но явно.
add_filter(
	'rest_authentication_errors',
	static function ( $result ) {
		if ( null !== $result || is_user_logged_in() ) {
			return $result;
		}
		$credentials = akt_ds_header_credentials();
		if ( ! $credentials ) {
			return $result;
		}
		$user = wp_authenticate_application_password( null, $credentials[0], $credentials[1] );
		if ( $user instanceof WP_User ) {
			wp_set_current_user( $user->ID );
			return true;
		}
		return is_wp_error( $user ) ? new WP_Error( $user->get_error_code(), $user->get_error_message(), array( 'status' => 401 ) ) : $result;
	},
	95
);

// Ответы API выкладки не должны попадать в кеш nginx/прокси (на хостинге GET /wp-json кешируется).
add_filter(
	'rest_post_dispatch',
	static function ( $response, $server, $request ) {
		if ( 0 === strpos( $request->get_route(), '/akt/v1' ) && $response instanceof WP_REST_Response ) {
			$response->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0' );
		}
		return $response;
	},
	10,
	3
);

/** Публичная диагностика без данных: версия и какие заголовки доходят до PHP. */
function akt_ds_rest_ping() {
	return array(
		'plugin'               => AKT_DS_VERSION,
		'authorization_header' => ! empty( $_SERVER['HTTP_AUTHORIZATION'] ) || ! empty( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ),
		'akt_header'           => ! empty( $_SERVER['HTTP_X_AKT_AUTHORIZATION'] ),
		'php_auth_user'        => ! empty( $_SERVER['PHP_AUTH_USER'] ),
		'logged_in'            => is_user_logged_in(),
	);
}

// ---------- Вспомогательные функции ----------

function akt_ds_error( $code, $message, $status ) {
	return new WP_Error( $code, $message, array( 'status' => $status ) );
}

/** Управляемые объекты: страницы и блоки библиотеки Elementor («Мои шаблоны»). */
const AKT_DS_TYPES = array( 'page', 'elementor_library' );

function akt_ds_managed_page( $id ) {
	$post = get_post( (int) $id );
	if ( ! $post || ! in_array( $post->post_type, AKT_DS_TYPES, true ) || 'trash' === $post->post_status || ! get_post_meta( $post->ID, '_akt_managed', true ) ) {
		return akt_ds_error( 'akt_forbidden', 'Объект не управляется выкладкой AKT — менять его через API нельзя.', 403 );
	}
	return $post;
}

function akt_ds_is_template( WP_Post $post ) {
	return 'elementor_library' === $post->post_type;
}

function akt_ds_log( $action, $post_id = 0, $note = '' ) {
	$log   = get_option( 'akt_ds_log', array() );
	$log   = is_array( $log ) ? $log : array();
	$log[] = array(
		'time'   => gmdate( 'c' ),
		'user'   => wp_get_current_user()->user_login,
		'action' => $action,
		'post'   => (int) $post_id,
		'note'   => (string) $note,
	);
	update_option( 'akt_ds_log', array_slice( $log, -50 ), false );
}

/**
 * Проверка и очистка дерева элементов Elementor.
 *
 * @return array|WP_Error
 */
function akt_ds_sanitize_elements( $elements, $depth = 0 ) {
	if ( ! is_array( $elements ) || $depth > 12 ) {
		return akt_ds_error( 'akt_invalid', 'Неверная структура элементов.', 400 );
	}
	$clean = array();
	foreach ( $elements as $el ) {
		if ( ! is_array( $el ) || ! isset( $el['id'] ) || ! preg_match( '/^[a-z0-9]{1,12}$/i', (string) $el['id'] ) ) {
			return akt_ds_error( 'akt_invalid', 'У элемента нет корректного id.', 400 );
		}
		$type = isset( $el['elType'] ) ? $el['elType'] : '';
		$item = array( 'id' => (string) $el['id'], 'elType' => $type );

		if ( 'container' === $type ) {
			$item['isInner'] = ! empty( $el['isInner'] );
		} elseif ( 'widget' === $type ) {
			$widget = isset( $el['widgetType'] ) ? (string) $el['widgetType'] : '';
			if ( ! in_array( $widget, AKT_DS_WIDGETS, true ) ) {
				return akt_ds_error( 'akt_widget', sprintf( 'Виджет «%s» запрещён для выкладки.', $widget ), 400 );
			}
			$item['widgetType'] = $widget;
		} else {
			return akt_ds_error( 'akt_invalid', sprintf( 'Недопустимый тип элемента «%s».', $type ), 400 );
		}

		$settings = ( isset( $el['settings'] ) && is_array( $el['settings'] ) ) ? $el['settings'] : array();
		array_walk_recursive(
			$settings,
			static function ( &$value, $key ) {
				if ( is_string( $value ) ) {
					$value = ( 'url' === $key ) ? esc_url_raw( $value, array( 'http', 'https', 'mailto', 'tel' ) ) : wp_kses_post( $value );
				}
			}
		);
		if ( 'widget' === $type && 'shortcode' === $item['widgetType'] ) {
			$code = isset( $settings['shortcode'] ) ? trim( (string) $settings['shortcode'] ) : '';
			if ( ! preg_match( '/^\[akt_[a-z_]+(\s[^\[\]<>]*)?\]$/', $code ) ) {
				return akt_ds_error( 'akt_shortcode', 'Разрешены только шорткоды [akt_*].', 400 );
			}
		}
		$item['settings'] = $settings;

		$children = isset( $el['elements'] ) ? $el['elements'] : array();
		if ( 'widget' === $type && ! empty( $children ) ) {
			return akt_ds_error( 'akt_invalid', 'У виджета не может быть вложенных элементов.', 400 );
		}
		$children = akt_ds_sanitize_elements( $children, $depth + 1 );
		if ( is_wp_error( $children ) ) {
			return $children;
		}
		$item['elements'] = $children;
		$clean[]          = $item;
	}
	return $clean;
}

function akt_ds_sanitize_page_settings( $settings ) {
	$settings = is_array( $settings ) ? $settings : array();
	$out      = array( 'template' => 'elementor_header_footer' );
	if ( isset( $settings['template'] ) && in_array( $settings['template'], array( 'default', 'elementor_header_footer', 'elementor_canvas' ), true ) ) {
		$out['template'] = $settings['template'];
	}
	if ( isset( $settings['hide_title'] ) && 'yes' === $settings['hide_title'] ) {
		$out['hide_title'] = 'yes';
	}
	return $out;
}

function akt_ds_flush_elementor_cache( $post_id ) {
	// Без этих мета Elementor пересоберёт CSS и кеш элементов при следующем показе.
	delete_post_meta( $post_id, '_elementor_css' );
	delete_post_meta( $post_id, '_elementor_element_cache' );
	delete_post_meta( $post_id, '_elementor_page_assets' );
	clean_post_cache( $post_id );
}

function akt_ds_write_page( $post_id, $elements_json, $settings ) {
	$is_template = 'elementor_library' === get_post_type( $post_id );
	// wp_slash обязателен: update_post_meta снимает слэши и испортил бы JSON.
	update_post_meta( $post_id, '_elementor_data', wp_slash( $elements_json ) );
	update_post_meta( $post_id, '_elementor_edit_mode', 'builder' );
	update_post_meta( $post_id, '_elementor_template_type', $is_template ? 'container' : 'wp-page' );
	if ( defined( 'ELEMENTOR_VERSION' ) ) {
		update_post_meta( $post_id, '_elementor_version', ELEMENTOR_VERSION );
	}
	if ( $is_template ) {
		// Elementor фильтрует библиотеку по этой таксономии («Блоки» в «Мои шаблоны»).
		wp_set_object_terms( $post_id, 'container', 'elementor_library_type' );
	} else {
		update_post_meta( $post_id, '_elementor_page_settings', $settings );
		update_post_meta( $post_id, '_wp_page_template', $settings['template'] );
	}
	akt_ds_flush_elementor_cache( $post_id );
}

function akt_ds_push_history( WP_Post $post ) {
	$history   = get_post_meta( $post->ID, '_akt_history', true );
	$history   = is_array( $history ) ? $history : array();
	$history[] = array(
		'time'     => gmdate( 'c' ),
		'title'    => $post->post_title,
		'status'   => $post->post_status,
		'data'     => (string) get_post_meta( $post->ID, '_elementor_data', true ),
		'settings' => get_post_meta( $post->ID, '_elementor_page_settings', true ),
	);
	update_post_meta( $post->ID, '_akt_history', wp_slash( array_slice( $history, -AKT_DS_HISTORY ) ) );
}

function akt_ds_page_response( WP_Post $post, $with_data = false ) {
	$history = get_post_meta( $post->ID, '_akt_history', true );
	$out     = array(
		'id'            => $post->ID,
		'type'          => akt_ds_is_template( $post ) ? 'template' : 'page',
		'title'         => $post->post_title,
		'slug'          => $post->post_name,
		'status'        => $post->post_status,
		'link'          => get_permalink( $post ),
		'modified_gmt'  => $post->post_modified_gmt,
		'history'       => is_array( $history ) ? count( $history ) : 0,
		'noindex'       => (bool) get_post_meta( $post->ID, '_akt_noindex', true ),
		'edit_elementor' => admin_url( 'post.php?post=' . $post->ID . '&action=elementor' ),
	);
	if ( $with_data ) {
		$out['data']     = json_decode( (string) get_post_meta( $post->ID, '_elementor_data', true ), true );
		$out['settings'] = get_post_meta( $post->ID, '_elementor_page_settings', true );
	}
	return $out;
}

function akt_ds_check_body( WP_REST_Request $req ) {
	return strlen( $req->get_body() ) > AKT_DS_MAX_BODY ? akt_ds_error( 'akt_too_large', 'Слишком большой запрос.', 413 ) : true;
}

// ---------- REST: страницы ----------

function akt_ds_rest_status() {
	$pages = get_posts(
		array(
			'post_type'   => AKT_DS_TYPES,
			'post_status' => array( 'draft', 'publish', 'private', 'pending' ),
			'meta_key'    => '_akt_managed',
			'numberposts' => 200,
		)
	);
	$log = get_option( 'akt_ds_log', array() );
	return array(
		'plugin'  => AKT_DS_VERSION,
		'user'    => wp_get_current_user()->user_login,
		'css'     => '' !== (string) get_option( 'akt_ds_css', '' ) ? 'deployed' : 'plugin-file',
		'managed' => array_map( 'akt_ds_page_response', $pages ),
		'log'     => is_array( $log ) ? array_slice( $log, -15 ) : array(),
	);
}

function akt_ds_rest_create( WP_REST_Request $req ) {
	$check = akt_ds_check_body( $req );
	if ( is_wp_error( $check ) ) {
		return $check;
	}
	$slug        = sanitize_title( (string) $req->get_param( 'slug' ) );
	$title       = sanitize_text_field( (string) $req->get_param( 'title' ) );
	$is_template = 'template' === $req->get_param( 'kind' );
	$post_type   = $is_template ? 'elementor_library' : 'page';
	if ( '' === $slug || '' === $title ) {
		return akt_ds_error( 'akt_invalid', 'Нужны slug и title.', 400 );
	}
	$existing = get_page_by_path( $slug, OBJECT, $post_type );
	if ( $existing ) {
		return akt_ds_error( 'akt_slug_taken', sprintf( 'Адрес «%s» уже занят (#%d).', $slug, $existing->ID ), 409 );
	}
	$elements = akt_ds_sanitize_elements( $req->get_param( 'data' ) );
	if ( is_wp_error( $elements ) ) {
		return $elements;
	}
	$settings = akt_ds_sanitize_page_settings( $req->get_param( 'settings' ) );

	$post_id = wp_insert_post(
		array(
			'post_type'    => $post_type,
			// Страница — всегда черновик. Блок библиотеки публикуется сразу: иначе его нет
			// в «Мои шаблоны»; посетителям сайта Elementor шаблоны не показывает.
			'post_status'  => $is_template ? 'publish' : 'draft',
			'post_title'   => $title,
			'post_name'    => $slug,
			'post_content' => '',
			'post_author'  => get_current_user_id(),
		),
		true
	);
	if ( is_wp_error( $post_id ) ) {
		return $post_id;
	}
	update_post_meta( $post_id, '_akt_managed', 1 );
	akt_ds_write_page( $post_id, wp_json_encode( $elements ), $settings );
	akt_ds_log( 'create', $post_id, $slug );

	return new WP_REST_Response( akt_ds_page_response( get_post( $post_id ) ), 201 );
}

function akt_ds_rest_get( WP_REST_Request $req ) {
	$post = akt_ds_managed_page( $req['id'] );
	return is_wp_error( $post ) ? $post : akt_ds_page_response( $post, true );
}

function akt_ds_rest_update( WP_REST_Request $req ) {
	$check = akt_ds_check_body( $req );
	if ( is_wp_error( $check ) ) {
		return $check;
	}
	$post = akt_ds_managed_page( $req['id'] );
	if ( is_wp_error( $post ) ) {
		return $post;
	}
	if ( (string) $req->get_param( 'base_modified' ) !== $post->post_modified_gmt ) {
		return akt_ds_error( 'akt_conflict', 'Страницу изменили на сайте после последнего чтения. Сначала заберите текущую версию (pull) и перенесите правки.', 409 );
	}
	$is_template = akt_ds_is_template( $post );
	$status      = $req->get_param( 'status' );
	if ( null !== $status && ( $is_template || ! in_array( $status, array( 'draft', 'publish' ), true ) ) ) {
		return akt_ds_error( 'akt_invalid', 'status: только draft или publish и только для страниц.', 400 );
	}
	$elements = akt_ds_sanitize_elements( $req->get_param( 'data' ) );
	if ( is_wp_error( $elements ) ) {
		return $elements;
	}
	$settings = akt_ds_sanitize_page_settings( $req->get_param( 'settings' ) );

	// Все проверки — до записи: при ошибке страница остаётся нетронутой.
	$update = array( 'ID' => $post->ID );
	$slug   = $req->get_param( 'slug' );
	if ( is_string( $slug ) && '' !== $slug ) {
		$slug  = sanitize_title( $slug );
		$taken = get_page_by_path( $slug, OBJECT, $post->post_type );
		if ( '' === $slug || ( $taken && (int) $taken->ID !== $post->ID ) ) {
			return akt_ds_error( 'akt_slug_taken', sprintf( 'Адрес «%s» недоступен.', $slug ), 409 );
		}
		$update['post_name'] = $slug;
	}

	akt_ds_push_history( $post );
	akt_ds_write_page( $post->ID, wp_json_encode( $elements ), $settings );

	$noindex = $is_template ? null : $req->get_param( 'noindex' );
	if ( null !== $noindex ) {
		if ( rest_sanitize_boolean( $noindex ) ) {
			update_post_meta( $post->ID, '_akt_noindex', 1 );
		} else {
			delete_post_meta( $post->ID, '_akt_noindex' );
		}
	}
	$title = $req->get_param( 'title' );
	if ( is_string( $title ) && '' !== trim( $title ) ) {
		$update['post_title'] = sanitize_text_field( $title );
	}
	if ( $status ) {
		$update['post_status'] = $status;
	}
	// wp_update_post обновляет post_modified — следующая выкладка увидит новую базу.
	$result = wp_update_post( $update, true );
	if ( is_wp_error( $result ) ) {
		return $result;
	}
	akt_ds_log( 'update', $post->ID, $status ? $status : '' );
	return akt_ds_page_response( get_post( $post->ID ) );
}

function akt_ds_rest_rollback( WP_REST_Request $req ) {
	$post = akt_ds_managed_page( $req['id'] );
	if ( is_wp_error( $post ) ) {
		return $post;
	}
	$history = get_post_meta( $post->ID, '_akt_history', true );
	if ( ! is_array( $history ) || ! $history ) {
		return akt_ds_error( 'akt_no_history', 'Нет сохранённых версий для отката.', 404 );
	}
	$snap = array_pop( $history );
	update_post_meta( $post->ID, '_akt_history', wp_slash( $history ) );

	$settings = akt_ds_sanitize_page_settings( isset( $snap['settings'] ) ? $snap['settings'] : array() );
	akt_ds_write_page( $post->ID, (string) $snap['data'], $settings );
	$status = in_array( $snap['status'], array( 'draft', 'publish' ), true ) ? $snap['status'] : 'draft';
	$result = wp_update_post(
		array(
			'ID'          => $post->ID,
			'post_title'  => $snap['title'],
			'post_status' => $status,
		),
		true
	);
	if ( is_wp_error( $result ) ) {
		return $result;
	}
	akt_ds_log( 'rollback', $post->ID, $snap['time'] );
	return akt_ds_page_response( get_post( $post->ID ) );
}

// ---------- Предпросмотр черновиков по подписанной ссылке ----------

function akt_ds_preview_sig( $id, $exp ) {
	return hash_hmac( 'sha256', $id . '|' . $exp, wp_salt( 'nonce' ) );
}

function akt_ds_rest_preview( WP_REST_Request $req ) {
	$post = akt_ds_managed_page( $req['id'] );
	if ( is_wp_error( $post ) ) {
		return $post;
	}
	if ( akt_ds_is_template( $post ) ) {
		return akt_ds_error( 'akt_invalid', 'Предпросмотр есть только у страниц; блок смотрят в «Мои шаблоны».', 400 );
	}
	$exp = time() + 2 * HOUR_IN_SECONDS;
	return array(
		'url'     => add_query_arg(
			array(
				'page_id'     => $post->ID,
				'akt_exp'     => $exp,
				'akt_preview' => akt_ds_preview_sig( $post->ID, $exp ),
			),
			home_url( '/' )
		),
		'expires' => gmdate( 'c', $exp ),
	);
}

/** ID управляемой страницы, если в запросе валидная ссылка предпросмотра, иначе 0. */
function akt_ds_preview_id() {
	static $id = null;
	if ( null !== $id ) {
		return $id;
	}
	$id = 0;
	// phpcs:disable WordPress.Security.NonceVerification.Recommended -- доступ проверяется HMAC-подписью.
	if ( isset( $_GET['akt_preview'], $_GET['akt_exp'], $_GET['page_id'] ) ) {
		$pid = absint( $_GET['page_id'] );
		$exp = absint( $_GET['akt_exp'] );
		$sig = sanitize_text_field( wp_unslash( $_GET['akt_preview'] ) );
		if ( $pid && $exp >= time() && $exp <= time() + 3 * HOUR_IN_SECONDS
			&& hash_equals( akt_ds_preview_sig( $pid, $exp ), $sig )
			&& get_post_meta( $pid, '_akt_managed', true ) ) {
			$id = $pid;
		}
	}
	// phpcs:enable
	return $id;
}

// Черновик по подписанной ссылке считается опубликованным только в рамках этого запроса.
add_filter(
	'get_post_status',
	static function ( $status, $post ) {
		return ( 'draft' === $status && $post && (int) $post->ID === akt_ds_preview_id() ) ? 'publish' : $status;
	},
	10,
	2
);
add_filter(
	'redirect_canonical',
	static function ( $redirect ) {
		return akt_ds_preview_id() ? false : $redirect;
	}
);
// ---------- Тестовые страницы: опубликованы, но закрыты от поисковиков ----------

function akt_ds_noindex_ids() {
	return get_posts(
		array(
			'post_type'   => 'page',
			'post_status' => 'any',
			'meta_key'    => '_akt_noindex',
			'fields'      => 'ids',
			'numberposts' => 200,
		)
	);
}

// Исключаем из карты сайта WordPress (wp-sitemap.xml).
add_filter(
	'wp_sitemaps_posts_query_args',
	static function ( $args, $post_type ) {
		if ( 'page' === $post_type ) {
			$ids = akt_ds_noindex_ids();
			if ( $ids ) {
				$args['post__not_in'] = array_merge( isset( $args['post__not_in'] ) ? (array) $args['post__not_in'] : array(), $ids );
			}
		}
		return $args;
	},
	10,
	2
);

// Исключаем из поиска по сайту.
add_action(
	'pre_get_posts',
	static function ( $query ) {
		if ( ! is_admin() && $query->is_main_query() && $query->is_search() ) {
			$ids = akt_ds_noindex_ids();
			if ( $ids ) {
				$query->set( 'post__not_in', array_merge( (array) $query->get( 'post__not_in' ), $ids ) );
			}
		}
	}
);

add_filter(
	'wp_robots',
	static function ( $robots ) {
		if ( is_singular() && get_post_meta( get_queried_object_id(), '_akt_noindex', true ) ) {
			$robots['noindex']  = true;
			$robots['nofollow'] = true;
			unset( $robots['max-image-preview'] );
		}
		return $robots;
	}
);

add_filter(
	'wp_robots',
	static function ( $robots ) {
		if ( akt_ds_preview_id() ) {
			$robots['noindex']  = true;
			$robots['nofollow'] = true;
		}
		return $robots;
	}
);
add_action(
	'send_headers',
	static function () {
		if ( akt_ds_preview_id() ) {
			nocache_headers();
		}
	}
);

// ---------- REST: CSS ----------

function akt_ds_rest_css_get() {
	$deployed = (string) get_option( 'akt_ds_css', '' );
	return array(
		'source'       => '' !== $deployed ? 'deployed' : 'plugin-file',
		'css'          => '' !== $deployed ? $deployed : (string) file_get_contents( plugin_dir_path( AKT_DS_FILE ) . 'assets/akt.css' ), // phpcs:ignore WordPress.WP.AlternativeFunctions
		'has_previous' => '' !== (string) get_option( 'akt_ds_css_prev', '' ),
	);
}

function akt_ds_rest_css_put( WP_REST_Request $req ) {
	$css = (string) $req->get_param( 'css' );
	if ( '' === trim( $css ) || strlen( $css ) > 300000 ) {
		return akt_ds_error( 'akt_invalid', 'Пустой или слишком большой CSS.', 400 );
	}
	if ( preg_match( '#</|<script|@import|expression\s*\(|javascript:|behavior\s*:#i', $css ) ) {
		return akt_ds_error( 'akt_invalid', 'Недопустимое содержимое CSS.', 400 );
	}
	update_option( 'akt_ds_css_prev', (string) get_option( 'akt_ds_css', '' ), false );
	update_option( 'akt_ds_css', $css, false );
	akt_ds_log( 'css', 0, substr( md5( $css ), 0, 8 ) );
	return akt_ds_rest_css_get();
}

function akt_ds_rest_css_reset() {
	update_option( 'akt_ds_css_prev', (string) get_option( 'akt_ds_css', '' ), false );
	delete_option( 'akt_ds_css' );
	akt_ds_log( 'css-reset' );
	return akt_ds_rest_css_get();
}

function akt_ds_rest_css_rollback() {
	$prev = (string) get_option( 'akt_ds_css_prev', '' );
	update_option( 'akt_ds_css_prev', (string) get_option( 'akt_ds_css', '' ), false );
	if ( '' === $prev ) {
		delete_option( 'akt_ds_css' );
	} else {
		update_option( 'akt_ds_css', $prev, false );
	}
	akt_ds_log( 'css-rollback' );
	return akt_ds_rest_css_get();
}

// ---------- Маршруты ----------

add_action(
	'rest_api_init',
	static function () {
		$ns   = 'akt/v1';
		$perm = static function () {
			return current_user_can( AKT_DS_CAP );
		};
		$routes = array(
			'/status'                         => array( array( WP_REST_Server::READABLE, 'akt_ds_rest_status' ) ),
			'/pages'                          => array( array( WP_REST_Server::CREATABLE, 'akt_ds_rest_create' ) ),
			'/pages/(?P<id>\d+)'              => array(
				array( WP_REST_Server::READABLE, 'akt_ds_rest_get' ),
				array( WP_REST_Server::EDITABLE, 'akt_ds_rest_update' ),
			),
			'/pages/(?P<id>\d+)/rollback'     => array( array( WP_REST_Server::CREATABLE, 'akt_ds_rest_rollback' ) ),
			'/pages/(?P<id>\d+)/preview'      => array( array( WP_REST_Server::READABLE, 'akt_ds_rest_preview' ) ),
			'/css'                            => array(
				array( WP_REST_Server::READABLE, 'akt_ds_rest_css_get' ),
				array( WP_REST_Server::EDITABLE, 'akt_ds_rest_css_put' ),
				array( WP_REST_Server::DELETABLE, 'akt_ds_rest_css_reset' ),
			),
			'/css/rollback'                   => array( array( WP_REST_Server::CREATABLE, 'akt_ds_rest_css_rollback' ) ),
		);
		foreach ( $routes as $route => $endpoints ) {
			$args = array();
			foreach ( $endpoints as $endpoint ) {
				$args[] = array(
					'methods'             => $endpoint[0],
					'callback'            => $endpoint[1],
					'permission_callback' => $perm,
				);
			}
			register_rest_route( $ns, $route, $args );
		}
		register_rest_route(
			$ns,
			'/ping',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => 'akt_ds_rest_ping',
				'permission_callback' => '__return_true',
			)
		);
	}
);

// ---------- Подсказка в админке ----------

add_action(
	'admin_notices',
	static function () {
		$screen = get_current_screen();
		if ( ! $screen || 'page' !== $screen->id || empty( $_GET['post'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return;
		}
		if ( get_post_meta( absint( $_GET['post'] ), '_akt_managed', true ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			echo '<div class="notice notice-info"><p>Эта страница выкладывается из репозитория (AKT Design System). Править её можно и здесь: следующая выкладка не затрёт ваши изменения молча, а остановится с конфликтом.</p></div>';
		}
	}
);
