/************************************************
 * DmMarkdown 1.0 - Работа с markdown разметкой *
 * Редактор DOM                                 *
 ************************************************/
(function (global, factory)
{
	typeof exports === 'object' && typeof module !== 'undefined' ? module.exports = factory()
	: typeof define === 'function' && define.amd				 ? define(factory)
	: (global = typeof globalThis !== 'undefined'				 ? globalThis 
	: global || self, (global.DmMD || (global.DmMD = {})).editorCmd = factory());
})(this, function ()
{
	'use strict';

	/**
	 * Команда изменения блока: H1..3, P
	 */
	class BlockTypeCmd
	{
		#tag;

		constructor(id, text, tag, startMarker)
		{
			this.id				= id;
			this.text			= text;
			this.#tag			= tag;
			this.startMarker	= startMarker;
			this.block			= true;
			if (tag[0]==='H') this.hotKey = 'Ctrl+Digit'+tag[1];
		}

		tryExec(ctx)
		{
			const block			= ctx.block;
			if (!block) return false;
			if (block.tagName===this.#tag)
				return this.#tag==='P' ? false : document.execCommand('formatBlock', false, 'P');
			else
				return document.execCommand('formatBlock', false, this.#tag);
		}
	}

	/**
	 * Команда изменения текста: B/I/U/MARK etc
	 */
	class TextCmd
	{
		#tag;

		constructor(id, text, tag, hotKey)
		{
			this.id				= id;
			this.text			= text;
			this.#tag			= tag;
			this.inline			= true;
			this.hotKey			= hotKey;
		}

		tryExec(ctx, ev)
		{
			if (ctx.isCollapsed) return;
			ctx.withSelection((sel) =>
			{
				console.log(sel);
			});

			if (ev)
			{
				ev.preventDefault();
				ev.stopPropagation();
			}
		}
	}

	/**
	 * Команда показа меню блока
	 */
	class BlockMenu
	{
		id						= 'block-menu';
		hotKey					= 'Ctrl+Space';
		tryExec(ctx)
		{
			ctx.blockMenu();
		}
	}

	return {
		BlockMenu:		BlockMenu,
		BlockTypeCmd:	BlockTypeCmd,
		TextCmd:		TextCmd,

		addBuiltinBlocks: (editor) =>
		{
			editor.addCommands(
				new BlockMenu(),
				new BlockTypeCmd('set-h1', 'Заголовок 1', 'H1', /^#\s/),
				new BlockTypeCmd('set-h2', 'Заголовок 2', 'H2', /^##\s/),
				new BlockTypeCmd('set-h3', 'Заголовок 3', 'H3', /^###\s/),
				new BlockTypeCmd('set-p',  '¶ Абзац',     'P' ),
			);
		},

		addBuiltinInline: (editor) =>
		{
			editor.addCommands(
				new TextCmd('toggle-b', 'B', 'B', 'Ctrl+KeyB'),
				new TextCmd('toggle-i', 'I', 'I', 'Ctrl+KeyI'),
			);
		},
	};
});