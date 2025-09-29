/************************************************
 * DmMarkdown 1.0 - Работа с markdown разметкой *
 * Редактор DOM                                 *
 ************************************************/
(function (global, factory)
{
	typeof exports === 'object' && typeof module !== 'undefined' ? module.exports = factory()
	: typeof define === 'function' && define.amd				 ? define(factory)
	: (global = typeof globalThis !== 'undefined'				 ? globalThis 
	: global || self, __buildDmMD(global, 'DmMD',  'editor', 'inline', factory()));
})(this, function ()
{
	'use strict';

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
		TextCmd:		TextCmd,

		addBuiltin: (editor) =>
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
function __buildDmMD(dst, ...path)
{
	const v 					= path.pop();
	Object.assign(path.reduce((r, p) => (r[p] || (r[p]={})), dst), v);
	return v;
}