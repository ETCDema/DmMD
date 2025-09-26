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

	/**
	 * Команда изменения блока: H1..3, P
	 */
	class BlockTypeCmd
	{
		#tag;
		#isP;

		constructor(id, text, tag, startMarker)
		{
			this.id				= id;
			this.text			= text;
			this.#tag			= tag;
			this.#isP			= tag==='P';
			this.startMarker	= startMarker;
			this.block			= true;
			if (tag[0]==='h') this.hotKey = 'Alt+'+tag[1];
		}

		tryExec(ctx)
		{
			const block			= ctx.block;
			if (!block) return false;
			const classes		= block.classList;
			const isOn			= classes.contains(this.#tag);

			classes.remove('h1', 'h2', 'h3');
			if (this.#isP || isOn)
			{
				block.role		= null;
				block.ariaLevel	= null;
			} else
			{
				classes.add(this.#tag);
				block.role		= 'heading';
				block.ariaLevel	= this.#tag[1];
			}
			return true;
		}
	}

	/**
	 * Команда изменения блока h3->h2->h1->P
	 */
	class TryDecHeading
	{
		id						= 'dec-heading';
		hotKey					= '*+Backspace';
		tryExec(ctx, ev)
		{
			const block			= ctx.block;
			if (!ctx.isCollapsed || !block) return false;
			return ctx.withSelection(sel =>
			{
				if (sel.atStartOf(block, sel.start) && block.role==='heading')
				{
					switch (block.ariaLevel)
					{
						case '1': return ctx.tryExec('set-p')  && _tryStop(ev);
						case '2': return ctx.tryExec('set-h1') && _tryStop(ev);
						case '3': return ctx.tryExec('set-h2') && _tryStop(ev);
					}
				}
				return false;
			}) || false;
		}
	}

	/**
	 * Команда изменения блока P->h1->h2->h3
	 */
	class TryIncHeading
	{
		id						= 'inc-heading';
		startMarker				= /^(#{1,3})\s/;
		#incTo					= {
			'P+#'				: 'set-h1',
			'P+##'				: 'set-h2',
			'P+###'				: 'set-h3',
			'H1+#'				: 'set-h2',
			'H1+##'				: 'set-h3',
			'H2+#'				: 'set-h3',
		};
		tryExec(ctx, text)
		{
			const block			= ctx.block;
			if (!ctx.isCollapsed || !block) return false;

			const key			= (block.role==='heading' && ('H'+block.ariaLevel) || 'P')
								+'+'+this.startMarker.exec(text)[1];
			const cmd			= this.#incTo[key];
			return cmd && ctx.tryExec(cmd) || false;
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
			if (ctx.isCollapsed) return false;
			ctx.withSelection((sel) =>
			{
				console.log(sel);
			});

			return _tryStop(ev);
		}
	}

	return {
		BlockMenu:		BlockMenu,
		BlockTypeCmd:	BlockTypeCmd,
		TextCmd:		TextCmd,
		TryDecHeading:	TryDecHeading,
		TryIncHeading:	TryIncHeading,

		addBuiltinBlocks: (editor) =>
		{
			editor.addCommands(
				new BlockMenu(),
				new BlockTypeCmd('set-h1', 'Заголовок 1', 'h1'),
				new BlockTypeCmd('set-h2', 'Заголовок 2', 'h2'),
				new BlockTypeCmd('set-h3', 'Заголовок 3', 'h3'),
				new BlockTypeCmd('set-p',  '¶ Абзац',     'P' ),
				new TryIncHeading(),
				new TryDecHeading(),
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

	function _tryStop(ev)
	{
		if (ev && ev.stopPropagation)
		{
			ev.stopPropagation();
			ev.preventDefault();
		}
		return true;
	}
});