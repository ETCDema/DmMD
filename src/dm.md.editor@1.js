/************************************************
 * DmMarkdown 1.0 - Работа с markdown разметкой *
 * Редактор DOM                                 *
 ************************************************/
(function (global, factory)
{
	typeof exports === 'object' && typeof module !== 'undefined' ? module.exports = factory()
	: typeof define === 'function' && define.amd				 ? define(factory)
	: (global = typeof globalThis !== 'undefined'				 ? globalThis 
	: global || self, (global.DmMD || (global.DmMD = {})).parser = factory());
})(this, function ()
{
	'use strict';

	class BlockTypeCmd
	{
		#tag;

		constructor(id, text, tag)
		{
			this.id				= id;
			this.text			= text;
			this.#tag			= tag;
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

	class TextCmd
	{
		#tag;

		constructor(id, text, tag)
		{
			this.id				= id;
			this.text			= text;
			this.#tag			= tag;
			this.inline			= true;
		}

		tryExec(ctx)
		{
			if (ctx.isCollapsed) return;
			console.log(ctx.getSelection());
		}
	}

	class NewLine
	{
		id						= 'new-line';
		hotKey					= 'Enter';

		tryExec(ctx, ev)
		{
			if (ev) _stop(ev);
			const block			= ctx.block;
			if (block && ctx.isCollapsed) ctx.withSelection((sel) =>
			{
				if (ctx.isEmpty(block, true))
				{
					//sel.createBlock('p', null, block);
				} else if (sel.atStartOf(block))
				{
					sel.createBlock('p', null, block, true);
				} else
				{
					sel.selectBlock(block, 'toEnd');
					sel.createBlock('p', sel.extractFragment(), block);
					ctx.fixEmpty(block);
				}
			});
		}
	}

	class MergeToPrev
	{
		id						= 'merge-to-prev';
		hotKey					= 'Backspace';

		tryExec(ctx, ev)
		{
			const block			= ctx.block;
			if (block && ctx.isCollapsed && ctx.withSelection((sel) =>
			{
				if (!sel.atStartOf(block)) return false;

				const prev		= sel.getPrevBlock(block);
				if (prev)
				{
					const end			= prev.lastChild;
					const prevEmpty		= _isEmpty(prev, true);

					sel.selectBlock(block);
					const fragment 		= sel.extractFragment();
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
				}
				return true;
			}) && ev) _stop(ev);
		}
	}

	class ContextSelection
	{
		#ctx;
		#sel;
		constructor(ctx, sel)
		{
			this.#ctx			= ctx;
			this.#sel			= sel;
		}

		atStartOf(block)
		{
			const sel			= this.#sel;
			if (sel.anchorOffset!==0) return false;
			const waiting		= sel.anchorNode;
			let el				= block;
			while(el)
			{
				if (el===waiting) return true;
				el				= el.firstChild;
			}
			return false;
		}

		getPrevBlock(block)
		{
			let prev			= block.previousElementSibling;
			while(prev && prev.role==='toolbar') prev = prev.previousElementSibling;
			return prev;
		}

		select(el)
		{
			const sel			= this.#sel;
			const range 		= document.createRange();
			range.selectNode(el);
			sel.removeAllRanges();
			sel.addRange(range);
		}

		selectBlock(block, mode)
		{
			const sel			= this.#sel;

			if (mode==='toEnd')
			{
				const startN	= sel.anchorNode;
				const startO	= sel.anchorOffset;

				sel.selectAllChildren(block);
				sel.setBaseAndExtent(startN, startO, sel.focusNode, sel.focusOffset);
			} else if (mode==='toStart')
			{
				const endN		= sel.focusNode;
				const endO		= sel.focusOffset;

				sel.selectAllChildren(block);
				sel.setBaseAndExtent(sel.anchorNode, sel.anchorOffset, endN, endO);
			} else
			{
				sel.selectAllChildren(block);
			}
		}

		ToStart()
		{
			const sel			= this.#sel;
			sel.collapseToStart();
		}

		ToEnd()
		{
			const sel			= this.#sel;
			sel.collapseToEnd();
		}

		extractFragment()
		{
			const sel			= this.#sel;
			const fragment		= sel.rangeCount===1 ? sel.getRangeAt(0).extractContents() : null;
			return fragment && 0<fragment.childNodes.length && !_singleEmptyText(fragment.childNodes[0]) ? fragment : null;
		}

		createBlock(tag, content, existBlock, before)
		{
			const block			= document.createElement(tag);
			block.appendChild(content || document.createElement('br'));
			existBlock.insertAdjacentElement(before ? 'beforeBegin' : 'afterEnd', block);

			const sel			= this.#sel;
			sel.selectAllChildren(block);
			sel.collapseToStart();
			return block;
		}
	}

	class Context
	{
		#root;
		#block;
		#blockTools;
		#inlineTools;
		#collapsed = true;
		#inside = false;
		#commands = {};
		#keys = {};
		#getSelectionFx;

		isEmpty = _isEmpty;

		constructor(root, blockTools, inlineTools)
		{
			this.#root			= root;
			this.#blockTools	= blockTools;
			this.#inlineTools	= inlineTools;
			this.#getSelectionFx= root.getSelection
								? () => root.getSelection()
								: () => document.getSelection();
		}

		get root()
		{
			return this.#root;
		}

		get isCollapsed()
		{
			return this.#collapsed;
		}

		get block()
		{
			return this.#inside ? this.#block : null;
		}

		addCommand(cmd)
		{
			if (!cmd || !cmd.id) throw new Error('Context.addCommand('+cmd+') FAIL: cmd.id is null');
			if (this.#commands[cmd.id]) throw new Error('Context.addCommand('+cmd+') FAIL: command with same cmd.id exists');
			const key			= cmd.hotKey;
			if (this.#keys[key]) throw new Error('Context.addCommand('+cmd+') FAIL: command with same cmd.hotKey exists');

			this.#commands[cmd.id]		= cmd;
			if (key) this.#keys[key]	= cmd;
			if (cmd.block)
				this.#blockTools.lastElementChild.appendChild(_buildCmd(cmd.id, cmd.text));
			else if (cmd.inline)
				this.#inlineTools.appendChild(_buildCmd(cmd.id, cmd.text));
		}

		trackCursor()
		{
			// Пробуем получить что выделено
			const sel			= this.#getSelectionFx();
			if (!sel) return this.#setBlock();

			// Получаем первый элемент
			let el				= sel.anchorNode;
			if (el && el.nodeType === 3) el = el.parentNode;

			const block			= _findBlock(el);
			const collapsed		= sel.isCollapsed;
			const inside		= collapsed || block && sel.focusNode && block.contains(sel.focusNode);

			this.#collapsed		= collapsed;

			// Первый элемент не поменялся или в инструментах - ничего не меняем
			if (_onTools(el, this.#blockTools) || (this.#block===block && this.#inside===inside))
			{
				if (block) this.#blockTools.style.marginTop = this.#blockTools.previousSibling ? window.getComputedStyle(block).marginTop : '0';
				return;
			}

			// Запомним новое положение
			this.#setBlock(block, inside);
		}

		tryExec(cmd, data)
		{
			const command		= this.#commands[cmd];
			if (command)
				command.tryExec(this, data) && this.trackCursor();
			else
				console.error('Context.exec (', cmd, ') FAIL: unknown command');
		}

		tryKey(ev)
		{
			let key				= [];
			if (ev.ctrlKey)  key.push('Ctrl');
			if (ev.altKey)   key.push('Alt');
			if (ev.shiftKey) key.push('Shift');
			key.push(ev.code);
			key					= key.join('+');

			const command		= this.#keys[key];
			if (command) command.tryExec(this, ev) && this.trackCursor(); else console.log('No command for ', key);
		}

		withSelection(fx)
		{
			const sel			= this.#getSelectionFx();
			if (!sel) return;
			try
			{
				return fx(new ContextSelection(this, sel));
			} catch(e)
			{
				console.error('withSelection FAIL: ',e);
			} finally
			{
				this.trackCursor();
			}
		}

		fixEmpty(block)
		{
			if (!_isAllEmpty(block.childNodes)) return;
			block.replaceChildren(document.createElement('br'));
		}

		getSelection()
		{
			return this.#getSelectionFx();
		}

		#setBlock(block, inside)
		{
			// Делаем блок неактивным
			if (!!this.#block) this.#block.classList.remove('active');

			//this.#blockTools.replaceChildren();			
			this.#block			= block;
			this.#inside		= inside;

			if (!!block && inside)
			{
				this.#blockTools.firstChild.innerText = block.tagName || '*';
				block.insertAdjacentElement('beforebegin', this.#blockTools);
				block.classList.add('active');
				this.#blockTools.style.marginTop = this.#blockTools.previousSibling ? window.getComputedStyle(block).marginTop : '0';
			} else
			{
				this.#blockTools.remove();
			}

			console.log('Context changed: ', block && block.tagName || 'no block', inside ? 'inside block' : 'multi/no blocks', this.#collapsed ? 'collapsed' : 'range');
		}
	}

	class DmMDEditor extends HTMLElement
	{
		#layout;
		#inlineTools;
		#renderFx;
		#context;

		constructor()
		{
			super();
		}

		connectedCallback()
		{
			if (this.#layout) return;

			// Create a shadow root
			const shadow 		= this.attachShadow({ mode: "open" });

			// Create editor CSS
			const style 		= document.createElement("link");
			style.setAttribute("href", "css/editor.css");
			style.setAttribute("rel", "stylesheet");

			const styleMD 		= document.createElement("link");
			styleMD.setAttribute("href", "css/example.css");
			styleMD.setAttribute("rel", "stylesheet");

			// Create main element
			const wrapper 		= document.createElement("div");
			wrapper.setAttribute("class", "dmmd-editor");

			// Create layout element
			const layout		= document.createElement("div");
			layout.setAttribute("id", "result");
			layout.setAttribute("class", "layout");
			layout.setAttribute("contenteditable", "true");

			const blockTools	= document.createElement("div");
			blockTools.setAttribute("class", "block-tools");
			blockTools.setAttribute("contenteditable", "false");
			blockTools.setAttribute("tabindex", "0");
			blockTools.role		= 'toolbar';

			const inlineTools	= document.createElement("div");
			inlineTools.setAttribute("class", "inline-tools");
			inlineTools.setAttribute("contenteditable", "false");
			inlineTools.role	= 'toolbar';

			// Attach the created elements to the shadow dom
			wrapper.appendChild(layout);
			shadow.appendChild(style);
			shadow.appendChild(styleMD);
			shadow.appendChild(wrapper);

			_buildTools(blockTools);

			this.#layout		= layout;
			this.#inlineTools	= inlineTools;
			this.#context		= new Context(shadow, blockTools, inlineTools);

			let tid;
			layout.addEventListener('focusin',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); });
			layout.addEventListener('focusout',	(ev) => { clearTimeout(tid); tid = setTimeout(() => this.#context.trackCursor(), 10); });
			layout.addEventListener('mousedown',(ev) => { clearTimeout(tid); this.#context.trackCursor(); });
			layout.addEventListener('keydown',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); this.#context.tryKey(ev); });
			layout.addEventListener('mouseup',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); });
			layout.addEventListener('keyup',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); });
			layout.addEventListener('input',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); });

			blockTools .addEventListener('click', (ev) => this.#tryCmd(ev))
			inlineTools.addEventListener('click', (ev) => this.#tryCmd(ev))

			this.#context.addCommand(new NewLine());
			this.#context.addCommand(new MergeToPrev());

			this.#context.addCommand(new BlockTypeCmd('set-h1', 'Заголовок 1', 'H1'));
			this.#context.addCommand(new BlockTypeCmd('set-h2', 'Заголовок 2', 'H2'));
			this.#context.addCommand(new BlockTypeCmd('set-h3', 'Заголовок 3', 'H3'));
			this.#context.addCommand(new BlockTypeCmd('set-p',  '¶ Абзац',     'P' ));

			this.#context.addCommand(new TextCmd('toggle-b', 'B', 'B'));
			this.#context.addCommand(new TextCmd('toggle-i', 'I', 'I'));
		}

		useRender(renderFx)
		{
			this.#renderFx		= renderFx;
		}

		setDOM(dom)
		{
			if (!this.#renderFx) throw new Error('DmMDEditor.setDom FAIL: no render, call useRender first');
			if (!dom) throw new Error('DmMDEditor.setDom FAIL: Empty DOM');
			if (dom.type!=='ROOT' || !dom.items || !dom.urls) throw new Error('DmMDEditor.setDom FAIL: invalid DOM - required { type: ROOT, items: [...], urls: {...} }');

			// Сносим ВСЕ!
			const layout		= this.#layout;
			layout.replaceChildren(this.#inlineTools);
			
			const article		= document.createElement('section');
			article.innerHTML	= this.#renderFx(dom);
			layout.appendChild(article.firstElementChild);
		}

		#tryCmd(ev)
		{
			const cmd			= ev.srcElement.dataset.editorCmd;
			if (cmd) this.#context.tryExec(cmd);
		}
	}

	customElements.define("dmmd-editor", DmMDEditor);

	function _onTools(el, blockTools)
	{
		while(el)
		{
			if (el===blockTools) return true;
			el					= el.parentNode;
		}
		return false;
	}

	const _blockTags			= [ 'P', 'H1', 'H2', 'H3' ];

	function _findBlock(el)
	{
		while(el)
		{
			if (-1<_blockTags.indexOf(el.tagName)) return el;
			el					= el.parentNode;
		}
		return null;
	}

	function _buildCmd(cmd, txt)
	{
		const el				= document.createElement("div");
		el.setAttribute("class", "cmd");
		el.dataset.editorCmd	= cmd;
		el.innerText			= txt;
		return el;
	}

	function _buildTools(tools)
	{
		const menu				= document.createElement("div");
		menu.setAttribute("class", "menu");

		const button			= document.createElement("div");
		button.setAttribute("class", "button");
		tools.appendChild(button);
		tools.appendChild(menu);
	}

	function _isEmpty(el, skipBR)
	{
		if (!skipBR && el.nodeName==='BR' || el.nodeName==='IMG') return false;
		if (el.nodeType===1) return _isAllEmpty(el.childNodes, skipBR);
		if (el.nodeType===3) return !el.nodeValue;
		return true;
	}

	function _isAllEmpty(nodes, skipBR)
	{
		for (let i = 0; i < nodes.length; i++)
		{
			if (!_isEmpty(nodes[i], skipBR)) return false;
		}
		return true;
	}

	function _singleEmptyText(n)
	{
		return !(n.nextSibling || n.nodeType!==3 || n.nodeValue);
	}

	function _stop(ev)
	{
		ev.stopPropagation();
		ev.preventDefault();
	}
});