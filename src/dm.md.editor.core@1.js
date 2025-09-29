/************************************************
 * DmMarkdown 1.0 - Работа с markdown разметкой *
 * Редактор DOM                                 *
 ************************************************/
(function (global, factory)
{
	typeof exports === 'object' && typeof module !== 'undefined' ? module.exports = factory()
	: typeof define === 'function' && define.amd				 ? define(factory)
	: (global = typeof globalThis !== 'undefined'				 ? globalThis 
	: global || self, __buildDmMD(global, 'DmMD',  'editor', 'core', factory()));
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
	 * Команда вставки нового блока
	 */
	class NewLine
	{
		id						= 'new-block';
		hotKey					= 'Enter';

		tryExec(ctx, ev)
		{
			if (ev) _tryStop(ev);
			const block			= ctx.block;
			// Работаем только если у нас нет выделения для исключения сноса контента
			if (block && ctx.isCollapsed) ctx.withSelection((sel) =>
			{
				if (ctx.isEmpty(block, true))
				{
					// Пустые блоки не множим по мере возможности
					//sel.createBlock('p', null, block);
				} else if (sel.atStartOf(block))
				{
					// Вставляем блок перед текущим
					const prev	= sel.getPrevBlock(block);
					const li	= !prev ? ctx.tryGetListItem(block) : null;
					const toEl	= li ? sel.createBlock('li', null, li, true) : block;
					sel.createBlock('p', null, toEl, li ? 'in' : true);
				} else
				{
					// Разбиваем (при необходимости) и вставляем после
					const next	= sel.getNextBlock(block);
					const li	= !next ? ctx.tryGetListItem(block) : null;
					sel.selectBlock(block, 'toEnd');
					const frag	= sel.extractFragment();
					const toEl	= li ? sel.createBlock('li', null, li, false) : block;
					sel.createBlock('p', frag, toEl, li ? 'in' : false);
					ctx.fixEmpty(block);
				}
			});
		}
	}

	// Объединить с предыдущим
	class MergeToPrev
	{
		id						= 'merge-to-prev';
		hotKey					= '*+Backspace';

		tryExec(ctx, ev)
		{
			let cancel			= false;
			let container;
			// Обрабатываем все выделенные блоки
			if (ctx.forEachBlock((sel, block, single) =>
			{
				if (!container && !single) container = block.parentNode;

				cancel			= single
								? this.#tryMerge(ctx, sel, block)	// У нас один блок - попробуем объединить
								: this.#removeContent(sel, block);	// Несколько блоков - удалим контент
			}) && ev && cancel)
			{
				_tryStop(ev);
				if (container)
				{
					ctx.fixEmpty(container);
					ctx.trackCursor();					
				}
			}
		}

		#tryMerge(ctx, sel, block)
		{
			// Не в начале блока или что-то в блоке выделено - ничего не делаем
			if (!sel.atStartOf(block, sel.start) || !sel.collapsed) return false;

			// У нас в начале блока стоит курсор - нужно объединить с предыдущим блоком, если такой есть
			const prev			= sel.getPrevBlock(block);
			if (prev)
			{
				const end		= prev.lastChild;
				const prevEmpty	= ctx.isEmpty(prev, true);

				sel.selectBlock(block);
				const fragment 	= sel.extractFragment();
				if (fragment) prev.appendChild(fragment);
				block.remove();
				if (end)
				{
					sel.select(end);
					sel.ToEnd();
					if (!prevEmpty && prev.firstChild===end && end.tagName==='BR') end.remove();
				} else
				{
					sel.selectBlock(prev);
					sel.ToStart();
				}
			} else
			{
				const li		= ctx.tryGetListItem(block);
				this.#tryMergeLI(ctx, sel, li);
			}
			return true;
		}

		#tryMergeLI(ctx, sel, li)
		{
			const prev			= sel.getPrevBlock(li);
			const jumpTo		= sel.getFirst(li);
			if (prev)
			{
				prev.append(...li.children);
				li.remove();
			} else
			{
				const list		= li.parentElement;
				while(0<li.children.length) list.insertAdjacentElement('beforeBegin', li.children[0]);
				li.remove();
				if (list.children.length===0) list.remove();
			}
			if (jumpTo)
			{
				sel.selectBlock(jumpTo);
				sel.ToStart();
			}
		}

		#removeContent(sel, block)
		{
			if (sel.selectBlockPart(block, sel.start, sel.end)) 
				block.remove();
			else
				sel.extractFragment();

			return true;
		}
	}

	// Объединить со следующим
	class MergeNext
	{
		id						= 'merge-next';
		hotKey					= '*+Delete';

		tryExec(ctx, ev)
		{
			let cancel			= false;
			let container;
			// Обрабатываем все выделенные блоки
			if (ctx.forEachBlock((sel, block, single) =>
			{
				if (!container && !single) container = block.parentNode;

				cancel			= single
								? this.#tryMerge(ctx, sel, block)	// У нас один блок - попробуем объединить
								: this.#removeContent(sel, block);	// Несколько блоков - удалим контент
			}) && ev && cancel)
			{
				_tryStop(ev);
				if (container) ctx.fixEmpty(container);
				ctx.trackCursor();
			}
		}

		#tryMerge(ctx, sel, block)
		{
			if (sel.atEndOf(block, sel.end) && sel.collapsed)
			{
				// У нас в конце блока стоит курсор - нужно объединить со следующим блоком, если такой есть
				const next		= sel.getNextBlock(block);
				if (next)
				{
					// Если следующий не пуст - скопируем его содержимое
					if (!ctx.isEmpty(next, true)) block.append(...next.childNodes);
					next.remove();
				}
				
				return true;
			}
			return false;
		}

		#removeContent(sel, block)
		{
			if (sel.selectBlockPart(block, sel.start, sel.end)) 
				block.remove();
			else
				sel.extractFragment();

			return true;
		}
	}

	return {
		BlockMenu:		BlockMenu,
		NewLine:		NewLine,
		MergeToPrev:	MergeToPrev,
		MergeNext:		MergeNext,

		addCore: (editor) =>
		{
			editor.addCommands(
				new BlockMenu(),
				new NewLine(), 
				new MergeToPrev(), 
				new MergeNext(),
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