/************************************************
 * DmMarkdown 1.0 - Работа с markdown разметкой *
 * Редактор DOM                                 *
 ************************************************/
(function (global, factory)
{
	typeof exports === 'object' && typeof module !== 'undefined' ? module.exports = factory()
	: typeof define === 'function' && define.amd				 ? define(factory)
	: (global = typeof globalThis !== 'undefined'				 ? globalThis 
	: global || self, (global.DmMD || (global.DmMD = {})).editor = factory());
})(this, function ()
{
	'use strict';

	/**
	 * Команда вставки нового блока
	 */
	class NewLine
	{
		id						= 'new-block';
		hotKey					= 'Enter';

		tryExec(ctx, ev)
		{
			if (ev) _stop(ev);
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
					sel.createBlock('p', null, block, true);
				} else
				{
					// Разбиваем (при необходимости) и вставляем после
					sel.selectBlock(block, 'toEnd');
					sel.createBlock('p', sel.extractFragment(), block);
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
								? this.#tryMerge(sel, block)		// У нас один блок - попробуем объединить
								: this.#removeContent(sel, block);	// Несколько блоков - удалим контент
			}) && ev && cancel)
			{
				_stop(ev);
				if (container)
				{
					ctx.fixEmpty(container);
					ctx.trackCursor();					
				}
			}
		}

		#tryMerge(sel, block)
		{
			// Не в начале блока или что-то в блоке выделено - ничего не делаем
			if (!sel.atStartOf(block, sel.start) || !sel.collapsed) return false;

			// У нас в начале блока стоит курсор - нужно объединить с предыдущим блоком, если такой есть
			const prev			= sel.getPrevBlock(block);
			if (prev)
			{
				const end		= prev.lastChild;
				const prevEmpty	= _isEmpty(prev, true);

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
			}
			return true;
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
								? this.#tryMerge(sel, block)		// У нас один блок - попробуем объединить
								: this.#removeContent(sel, block);	// Несколько блоков - удалим контент
			}) && ev && cancel)
			{
				_stop(ev);
				if (container) ctx.fixEmpty(container);
				ctx.trackCursor();
			}
		}

		#tryMerge(sel, block)
		{
			if (sel.atEndOf(block, sel.end) && sel.collapsed)
			{
				// У нас в конце блока стоит курсор - нужно объединить со следующим блоком, если такой есть
				const next		= sel.getNextBlock(block);
				if (next)
				{
					// Если следующий не пуст - скопируем его содержимое
					if (!_isEmpty(next, true)) block.append(...next.childNodes);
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

	class ContextSelection
	{
		#ctx;
		#sel;
		#start;
		#end;
		#collapsed;
		
		constructor(ctx, sel)
		{
			this.#ctx			= ctx;
			this.#sel			= sel;
			this.#start			= this.#getStart(sel);
			this.#end			= this.#getEnd(sel);
			this.#collapsed		= sel.isCollapsed;
		}

		get collapsed()  		{ return this.#collapsed; }
		get start() 			{ return this.#start; }
		get end()   			{ return this.#end; }

		atStartOf(block, pos)
		{
			const start			= pos || this.#getStart(this.#sel);
			const waiting		= start.n;
			if (!waiting || start.o!==0) return false;
			
			let el				= block;
			while(el)
			{
				if (el===waiting) return true;
				el				= el.firstChild;
			}
			return false;
		}

		atEndOf(block, pos)
		{
			const end			= pos || this.#getEnd(this.#sel);
			const waiting		= end.n;
			if (!waiting) return false;
			
			let el				= block;
			while(el)
			{
				while (el.nodeType===3 && !el.nodeValue && el!==waiting)
				{
					el			= el.previousSibling;
					if (!el) return false;
				}
				if (el===waiting) return end.o===(el.nodeType===3 ? el.nodeValue.length : _getNodesLength(el.childNodes));
				el				= el.lastChild;
			}
			return false;
		}

		getPrevBlock(block)
		{
			let prev			= block.previousElementSibling;
			while(prev && prev.role==='toolbar') prev = prev.previousElementSibling;
			return prev;
		}

		getNextBlock(block)
		{
			let next			= block.nextElementSibling;
			while(next && next.role==='toolbar') next = next.nextElementSibling;
			return next;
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

		selectBlockPart(block, start, end)
		{
			const fromStart		= !block.contains(start.n) || this.atStartOf(block, start);
			const toEnd			= !block.contains(end.n)   || this.atEndOf(block, end);
			
			const sel			= this.#sel;
			sel.selectAllChildren(block);
			if (fromStart && toEnd) return true;

			if (fromStart) sel.setBaseAndExtent(sel.anchorNode, sel.anchorOffset, end.n, end.o);
			if (toEnd)     sel.setBaseAndExtent(start.n, start.o, sel.focusNode, sel.focusOffset);
			return false;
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

		#getStart(sel)
		{
			return sel.direction==='forward'
				 ? { n: sel.anchorNode, o: sel.anchorOffset } 
				 : { n: sel.focusNode,  o: sel.focusOffset  };
		}

		#getEnd(sel)
		{
			return sel.direction==='forward'
				 ? { n: sel.focusNode,  o: sel.focusOffset  }
				 : { n: sel.anchorNode, o: sel.anchorOffset };
		}
	}

	class Context
	{
		#domRoot;
		#block;
		#blockTools;
		#inlineTools;
		#collapsed = true;
		#inside = false;
		#commands = {};
		#textTrackers = [];
		#textProcessing;
		#keys = {};
		#usedKeys = {};
		#getSelectionFx;
		#trackScheduled;

		isEmpty = _isEmpty;

		constructor(root, blockTools, inlineTools)
		{
			this.#blockTools	= blockTools;
			this.#inlineTools	= inlineTools;
			this.#getSelectionFx= root.getSelection
								? () => root.getSelection()
								: () => document.getSelection();
		}

		get isCollapsed()
		{
			return this.#collapsed;
		}

		get block()
		{
			return this.#inside ? this.#block : null;
		}

		setDOMRoot(domRoot)
		{
			this.#domRoot		= domRoot;
			this.cursorToStart();
		}

		cursorToStart()
		{
			this.#domRoot.parentElement.focus();
			const sel			= this.#getSelectionFx();
			sel.setPosition(this.#domRoot.firstElementChild);
			this.trackCursor();
		}

		addCommand(cmd)
		{
			if (!cmd || !cmd.id) throw new Error('Context.addCommand('+cmd+') FAIL: cmd.id is null');
			if (this.#commands[cmd.id]) throw new Error('Context.addCommand('+cmd+') FAIL: command with same cmd.id exists');
			const key			= cmd.hotKey;
			let keyCmd			= cmd;
			if (key && this.#keys[key])
				keyCmd			= {
					next		: this.#keys[key],
					tryExec		: function (ctx, ev) { return cmd.tryExec(ctx, ev) || this.next.tryExec(ctx, ev); }
				};

			this.#commands[cmd.id]		= cmd;
			if (key)
			{
				this.#keys[key]			= keyCmd;
				this.#usedKeys[key.split('+').pop()] = true;
			}
			if (cmd.block)
				this.#blockTools.lastElementChild.appendChild(_buildCmd(cmd.id, cmd.text, cmd.hotKey));
			else if (cmd.inline)
				this.#inlineTools.appendChild(_buildCmd(cmd.id, cmd.text, cmd.hotKey));

			if (cmd.startMarker) this.#textTrackers.push(cmd);
		}

		blockMenu()
		{
			this.#blockTools.focus();
		}

		trackCursor()
		{
			if (this.#trackScheduled) return true;
			this.#trackScheduled		= true;
			requestAnimationFrame(() =>
			{
				if (!this.#trackScheduled) return;
				this.#trackScheduled	= false;
				this.trackCursorSync();
			});
			return true;
		}

		trackCursorSync()
		{
			// Пробуем получить что выделено
			const sel			= this.#getSelectionFx();
			if (!sel) return this.#setBlock();

			//console.log(sel);

			const from			= sel.direction==='forward'
								? { n: sel.anchorNode, o: sel.anchorOffset } 
								: { n: sel.focusNode,  o: sel.focusOffset  };

			const to			= sel.direction==='forward'
								? { n: sel.focusNode,  o: sel.focusOffset } 
								: { n: sel.anchorNode, o: sel.anchorOffset  };
			
			let moved			= false;
			if (sel.containsNode(this.#domRoot))
			{
				const content	= this.#domRoot;
				from.n			= content.firstChild;
				while(from.n.role==='toolbar') from.n = from.n.nextElementSibling;
				from.o			= 0;
				to.n			= content.lastChild;
				to.o			= to.n.nodeType===3 ? to.n.nodeValue.length : to.n.childNodes.length;
				moved			= true;
			}

			if (!this.#domRoot.contains(from.n) || !this.#domRoot.contains(to.n)) return;

			if (moved) sel.setBaseAndExtent(from.n, from.o, to.n, to.o);

			// Получаем первый элемент
			let el				= from.n;
			if (el && el.nodeType === 3) el = el.parentNode;

			const block			= _findBlock(el);
			const collapsed		= sel.isCollapsed;
			const inside		= collapsed || block && to.n && block.contains(to.n);

			this.#collapsed		= collapsed;
			// Первый элемент не поменялся или в инструментах - ничего не меняем
			if (this.#block===block && this.#inside===inside) return _ensurePosition(this.#blockTools, block);

			// Запомним новое положение
			this.#setBlock(block, inside);
		}

		tryExec(cmd, data)
		{
			const command		= this.#commands[cmd];
			if (command)
				return command.tryExec(this, data) && this.trackCursor();
			else
				console.error('Context.exec (', cmd, ') FAIL: unknown command');
			return false;
		}

		tryKey(ev)
		{
			//console.log(ev);
			if (!this.#usedKeys[ev.code] && !this.#usedKeys[ev.key]) return;

			let key				= [];
			if (ev.ctrlKey)  key.push('Ctrl');
			if (ev.altKey)   key.push('Alt');
			if (ev.shiftKey) key.push('Shift');
			key					= 0<key.length ? key.join('+')+'+' : '';

			const command		=  this.#keys[key+ev.code]  || this.#keys[key+ev.key]
								|| this.#keys['*+'+ev.code] || this.#keys['*+'+ev.key];
			if (command) command.tryExec(this, ev) && this.trackCursor();// else console.log('No command for ', key);
		}

		trackTextSync()
		{
			if (this.#textProcessing) return;

			// Сначала определим где курсор и у нас не выделение
			this.trackCursorSync();
			if (!this.#collapsed || !this.#textTrackers.length) return;

			// Ищем первый текстовой элемент в блоке и смотрим на нем ли курсор
			let sel				= this.#getSelectionFx(); if (!sel) return;
			let el				= this.#tryGetFirstText(this.#block); if (!el || !sel.containsNode(el, true)) return;

			// Теперь иеребираем все трекеры текста и ищем кто сможет
			const text			= el.nodeValue;
			const trackers		= this.#textTrackers;
			for (let i=0; i<trackers.length; i++)
			{
				const tracker	= trackers[i];
				if (tracker.startMarker.test(text))
				{
					// Нашли обработчик - запустим его
					this.#textProcessing		= true;
					if (tracker.tryExec(this, text))
					{
						// Обработчик у нас может все снести - получаем еще раз выделение, определяем где мы и ищем опять первый текст
						sel		= this.#getSelectionFx();
						if (sel)
						{
							this.trackCursorSync();
							el	= this.#tryGetFirstText(this.#block);
							if (el && sel.containsNode(el, true))
							{
								// Убираем найденный текст, проверяем блок и где опять мы оказались
								el.nodeValue	= text.replace(tracker.startMarker, '');
								this.fixEmpty(this.#block);
								this.trackCursor();
							}
						}
					}
					this.#textProcessing		= false;
					return;
				}
			}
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

		forEachBlock(fx)
		{
			//this.#ctx.trackCursor();
			const sel			= this.#getSelectionFx();
			if (!sel || sel.rangeCount!==1) return false;

			// Сначала соберем блоки - потом их могут удалять.
			const range			= sel.getRangeAt(0);
			let block			= this.#block;
			const list			= [];
			while(block)
			{
				if (block.role!=='toolbar') list.push(block);
				block			= block.nextElementSibling;
				if (block && !range.intersectsNode(block)) break;
			}
			if (list.length===0) return false;

			// Теперь обработаем
			const single		= list.length===1;
			const selCtx		= new ContextSelection(this, sel);
			list.forEach(block => fx(selCtx, block, single));
			return true;
		}

		fixEmpty(block)
		{
			if (!block) return;
			const isRoot		= block.tagName==='ARTICLE';
			if (_isAllEmpty(block.childNodes, isRoot))
			{
				let br			= document.createElement('br');
				if (isRoot)
				{
					const p		= document.createElement('P');
					p.appendChild(br);
					br			= p;
				}
				block.replaceChildren(br);
				if (isRoot) this.#getSelectionFx().setPosition(br);
			}
		}

		#tryGetFirstText(el)
		{
			while (el && el.nodeType!==3) el = el.firstChild;
			return (el && el.nodeValue) ? el : null;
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
				block.insertAdjacentElement('beforebegin', this.#blockTools);
				block.classList.add('active');
				_ensurePosition(this.#blockTools, block);
			} else
			{
				this.#blockTools.remove();
			}

			//console.log('Context changed: ', block && block.tagName || 'no block', inside ? 'inside block' : 'multi/no blocks', this.#collapsed ? 'collapsed' : 'range');
		}
	}

	class DmMDEditor extends HTMLElement
	{
		#layout;
		#inlineTools;
		#renderFx;
		#renderExt				= {
			headingTags			: false,
		};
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

			const partsReady	= { editorCss: false, mdCss: false };

			// Create editor CSS
			const style 		= document.createElement("link");
			style.setAttribute("href", "css/editor.css");
			style.setAttribute("rel", "stylesheet");
			style.onload		= () => { this.#onPartsReady(partsReady, 'editorCss'); };

			const styleMD 		= document.createElement("link");
			styleMD.setAttribute("href", "css/example.css");
			styleMD.setAttribute("rel", "stylesheet");
			styleMD.onload		= () => { this.#onPartsReady(partsReady, 'mdCss'); };

			// Create main element
			const wrapper 		= document.createElement("div");
			wrapper.setAttribute("class", "dmmd-editor");

			// Create layout element
			const layout		= document.createElement("div");
			layout.setAttribute("id", "result");
			layout.setAttribute("class", "layout");
			layout.setAttribute("contenteditable", "true");
			layout.style.display= 'none';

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

			_buildTools(blockTools, layout);

			this.#layout		= layout;
			this.#inlineTools	= inlineTools;
			this.#context		= new Context(shadow, blockTools, inlineTools);

			let tid;
			layout.addEventListener('focusin',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); });
			layout.addEventListener('focusout',	(ev) => { clearTimeout(tid); tid = setTimeout(() => this.#context.trackCursor(), 10); });
			layout.addEventListener('mousedown',(ev) => { clearTimeout(tid); this.#context.trackCursor(); });
			layout.addEventListener('keydown',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); this.#context.tryKey(ev); });
			layout.addEventListener('mouseup',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); });
			layout.addEventListener('keyup',	(ev) => { clearTimeout(tid); this.#context.trackCursor(); _stop(ev); });
			layout.addEventListener('input',	(ev) => { clearTimeout(tid); this.#context.trackTextSync(); });

			blockTools .addEventListener('click', (ev) => this.#tryCmd(ev))
			inlineTools.addEventListener('click', (ev) => this.#tryCmd(ev))

			const article		= _initEmptyRoot();
			layout.replaceChildren(this.#inlineTools, article);
			this.#context.setDOMRoot(article);

			this.addCommands(
				new NewLine(), 
				new MergeToPrev(), 
				new MergeNext()
			);
		}

		addCommands(...cmd)
		{
			cmd.forEach(this.#context.addCommand, this.#context);
			return this;
		}

		useRender(renderFx)
		{
			this.#renderFx		= renderFx;
			return this;
		}

		setDOM(dom)
		{
			if (!this.#renderFx) throw new Error('DmMDEditor.setDom FAIL: no render, call useRender first');
			if (!dom) throw new Error('DmMDEditor.setDom FAIL: Empty DOM');
			if (dom.type!=='ROOT' || !dom.items || !dom.urls) throw new Error('DmMDEditor.setDom FAIL: invalid DOM - required { type: ROOT, items: [...], urls: {...} }');

			// Сносим ВСЕ!
			const parser		= document.createElement('section');
			parser.innerHTML	= this.#renderFx(dom, this.#renderExt);
			const article		= parser.firstElementChild;
			this.#layout.replaceChildren(this.#inlineTools, article);
			this.#context.setDOMRoot(article);
			return this;
		}

		#onPartsReady(partsReady, part)
		{
			partsReady[part]	= true;
			if (Object.values(partsReady).some(p => !p)) return;
			this.#layout.style.display	= null;
			this.#context.cursorToStart();
		}

		#tryCmd(ev)
		{
			const cmd			= ev.srcElement.dataset.editorCmd;
			if (cmd) this.#context.tryExec(cmd);
		}
	}

	customElements.define("dmmd-editor", DmMDEditor);

	const _blockTags			= { 'P' : '¶', 'H1': '#', 'H2': '##', 'H3': '###' };

	function _findBlock(el)
	{
		while(el)
		{
			if (_blockTags[el.tagName]) return el;
			el					= el.parentNode;
		}
		return null;
	}

	function _setIcon(block, dst)
	{
		dst.innerText			= block.role==='heading' && _blockTags['H'+block.ariaLevel]
								|| _blockTags[block.tagName]
								|| '✳️';
	}

	function _ensurePosition(el, block)
	{
		if (!block || !el) return;

		const elR				= el.getBoundingClientRect();
		const blockR			= block.getBoundingClientRect();

		const elY				= elR.y-(el.dataset.lastDelta || 0);
		const blockY			= blockR.y+1;
		const delta				= Math.round(blockY-elY);
		el.style.marginTop		= delta+'px';
		el.dataset.lastDelta	= delta;

		_setIcon(block, el.firstChild);
	}

	function _initEmptyRoot()
	{
		const p					= document.createElement('p');
		p.appendChild(document.createElement('br'));

		const article			= document.createElement('article');
		article.appendChild(p);
		return article;
	}

	function _buildCmd(cmd, txt, hotKey)
	{
		const el				= document.createElement("div");
		el.setAttribute("class", "cmd");
		el.dataset.editorCmd	= cmd;
		el.innerText			= txt;
		
		const hint				= document.createElement("div");
		hint.setAttribute("class", "desc");
		hint.dataset.editorCmd	= cmd;
		el.appendChild(hint);
		if (hotKey)
			hint.innerText		= hotKey;
		else
			hint.innerHTML		= '&nbsp;';
		return el;
	}

	function _initBlockTools(tools, menu, layout)
	{
		let current				= -1;
		tools.addEventListener('focus',     function() { current = -1; _showSelectedItem(menu, current); });
		tools.addEventListener('mouseover', function() { current = -1; _showSelectedItem(menu, current); });
		tools.addEventListener('keydown', function(ev)
		{
			switch(ev.code)
			{
				case 'Escape':    layout.focus(); break;
				case 'Space':
				case 'Enter':     _execSelectedItem(menu.children[current]); break;
				case 'ArrowUp':   current--; if (current<0) current = menu.children.length-1; _showSelectedItem(menu, current); break;
				case 'ArrowDown': current++; if (menu.children.length<=current) current = 0;  _showSelectedItem(menu, current); break;
			}
			ev.preventDefault();
			ev.stopPropagation();
		});
	}

	function _showSelectedItem(menu, current)
	{
		const old				= menu.querySelector('.selected');
		if (old) old.classList.remove('selected');

		const curr				= menu.children[current];
		if (curr) curr.classList.add('selected');
	}

	function _execSelectedItem(item)
	{
		if (item) item.click();
	}

	function _buildTools(tools, layout)
	{
		const menu				= document.createElement("div");
		menu.setAttribute("class", "menu");

		const button			= document.createElement("div");
		button.setAttribute("class", "button");
		button.title			= 'Ctrl+Пробел';
		tools.appendChild(button);
		tools.appendChild(menu);

		_initBlockTools(tools, menu, layout);
	}

	function _getNodesLength(nodes)
	{
		const len				= nodes.length;
		if (len!==1) return len;
		return nodes[0].tagName==='BR' ? 0 : 1;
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