<?php
/**
 * Классы виджетов Elementor. Подключается только из хука elementor/widgets/register,
 * когда Elementor уже загружен.
 */

defined( 'ABSPATH' ) || exit;

use Elementor\Controls_Manager;
use Elementor\Widget_Base;

class AKT_DS_Video_Widget extends Widget_Base {

	public function get_name() {
		return 'akt-video';
	}

	public function get_title() {
		return 'AKT · Видео';
	}

	public function get_icon() {
		return 'eicon-youtube';
	}

	public function get_categories() {
		return array( 'akt' );
	}

	public function get_keywords() {
		return array( 'видео', 'rutube', 'youtube', 'video', 'akt' );
	}

	protected function register_controls() {
		$this->start_controls_section( 'akt_video', array( 'label' => 'Видео' ) );
		$this->add_control(
			'url',
			array(
				'label'       => 'Ссылка на ролик',
				'type'        => Controls_Manager::TEXT,
				'label_block' => true,
				'placeholder' => 'https://rutube.ru/video/…',
				'description' => 'Ссылка на Rutube или YouTube — как из адресной строки браузера.',
			)
		);
		$this->add_control(
			'title',
			array(
				'label'   => 'Название ролика',
				'type'    => Controls_Manager::TEXT,
				'default' => 'Видео',
			)
		);
		$this->end_controls_section();
	}

	protected function render() {
		$s    = $this->get_settings_for_display();
		$html = akt_ds_video_html( $s['url'], $s['title'] );
		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- собрано с экранированием в akt_ds_video_html.
		echo '' !== $html ? $html : akt_ds_editor_hint( 'Вставьте ссылку на ролик Rutube или YouTube.' );
	}
}

class AKT_DS_Archive_Widget extends Widget_Base {

	public function get_name() {
		return 'akt-archive';
	}

	public function get_title() {
		return 'AKT · Архив конференций';
	}

	public function get_icon() {
		return 'eicon-archive';
	}

	public function get_categories() {
		return array( 'akt' );
	}

	public function get_keywords() {
		return array( 'архив', 'конференции', 'archive', 'akt' );
	}

	protected function register_controls() {
		$this->start_controls_section( 'akt_archive', array( 'label' => 'Архив' ) );
		$this->add_control(
			'exclude',
			array(
				'label'       => 'Не показывать (номера через запятую)',
				'type'        => Controls_Manager::TEXT,
				'placeholder' => 'например: 14',
				'description' => 'Список собирается сам из страниц conference_meteorN. Если пусто — скрывается конференция этой страницы.',
			)
		);
		$this->end_controls_section();
	}

	protected function render() {
		$s       = $this->get_settings_for_display();
		$exclude = array_filter( array_map( 'intval', explode( ',', (string) $s['exclude'] ) ) );
		if ( ! $exclude ) {
			$exclude = array( akt_ds_conference_number( get_the_ID() ) );
		}
		$html = akt_ds_archive_html( $exclude );
		// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- собрано с экранированием в akt_ds_archive_html.
		echo '' !== $html ? $html : akt_ds_editor_hint( 'Опубликованных страниц конференций (conference_meteorN) не найдено.' );
	}
}
