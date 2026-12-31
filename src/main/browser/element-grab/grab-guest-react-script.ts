// Escape the arrow in the guest source to keep the entire script one-byte in V8 and IPC.
const PATH_SEPARATOR = ' \\u2192 '

export const GRAB_GUEST_REACT_SCRIPT = `  function isElementFixed(el) {
    var current = el;
    while (current && current !== document.body) {
      var position = window.getComputedStyle(current).position;
      if (position === 'fixed' || position === 'sticky') return true;
      // Cross into the host so a fixed web component still counts for elements inside it.
      current = composedParent(current);
    }
    return false;
  }

  function getFiberFromElement(el) {
    var keys = Object.keys(el);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf('__reactFiber$') === 0 || keys[i].indexOf('__reactInternalInstance$') === 0) {
        try {
          return el[keys[i]] || null;
        } catch (e) {
          return null;
        }
      }
    }
    return null;
  }

  function getComponentNameFromFiber(fiber) {
    if (!fiber) return null;
    var type = fiber.type || fiber.elementType;
    if (!type || typeof type === 'string') return null;
    if (type.displayName || type.name) return type.displayName || type.name;
    if (type.render && (type.render.displayName || type.render.name)) {
      return type.render.displayName || type.render.name;
    }
    if (type.type && (type.type.displayName || type.type.name)) {
      return type.type.displayName || type.type.name;
    }
    return null;
  }

  function shouldSkipReactName(name) {
    if (!name || name.length <= 2) return true;
    return /^(Fragment|Root|Routes|Route|Outlet|Provider|Consumer|Profiler|Suspense)$/.test(name) ||
      /(?:Boundary|BoundaryHandler|Router|Provider|Consumer|Context|Wrapper)$/.test(name) ||
      /^(Inner|Outer|Client|Server|RSC|Dev|React|Hot)/.test(name);
  }

  function cleanSourcePath(path) {
    if (!path) return '';
    return String(path)
      .replace(/[?#].*$/, '')
      .replace(/^turbopack:\\/\\/\\/\\[project\\]\\//, '')
      .replace(/^webpack-internal:\\/\\/\\/\\.\\//, '')
      .replace(/^webpack-internal:\\/\\/\\//, '')
      .replace(/^webpack:\\/\\/\\/\\.\\//, '')
      .replace(/^webpack:\\/\\/\\//, '')
      .replace(/^turbopack:\\/\\/\\//, '')
      .replace(/^https?:\\/\\/[^/]+\\//, '')
      .replace(/^file:\\/\\/\\//, '/')
      .replace(/^\\([^)]+\\)\\/\\.\\//, '')
      .replace(/^\\.\\//, '');
  }

  function getComponentStack(fiber) {
    var made = fiber && (fiber._debugStack || fiber.debugStack);
    var stack = made && (typeof made === 'string' ? made : made.stack);
    return typeof stack === 'string' ? stack.split('\\n').slice(0, 12).join('\\n') : null;
  }

  // React 19 records where an element was written as a stack; library elements defer to their owner.
  function getSourceStacks(el) {
    var stacks = [];
    try {
      var fiber = getFiberFromElement(el);
      for (var depth = 0; fiber && depth < 12 && stacks.length < 6; depth++) {
        var stack = getComponentStack(fiber);
        if (stack) stacks.push(clampStr(stack, 4000));
        fiber = fiber._debugOwner || fiber.owner;
      }
    } catch (e) {}
    return stacks;
  }

  // How many elements on this page came from the same line, so a shared one is not restyled by surprise.
  function countSameSource(el) {
    try {
      var site = getWrittenAt(el);
      if (!site) return 0;
      var peers = el.ownerDocument.getElementsByTagName(el.tagName);
      var count = 0;
      for (var i = 0; i < peers.length && i < 2000; i++) {
        if (getWrittenAt(peers[i]) === site) count++;
      }
      return count;
    } catch (e) {
      return 0;
    }
  }

  var writtenAtByStack = new WeakMap();
  function getWrittenAt(el) {
    var fiber = getFiberFromElement(el);
    var made = fiber && (fiber._debugStack || fiber.debugStack);
    // Reading a stack the first time makes the browser format it, so each one is read once.
    if (made && typeof made === 'object' && writtenAtByStack.has(made)) return writtenAtByStack.get(made);
    var stack = getComponentStack(fiber);
    if (stack) {
      var site = stack.split('\\n')[2] || null;
      if (typeof made === 'object') writtenAtByStack.set(made, site);
      return site;
    }
    var source = fiber && fiber._debugSource;
    if (source && source.fileName) {
      return source.fileName + ':' + source.lineNumber + ':' + source.columnNumber;
    }
    var loc = el.__svelte_meta && el.__svelte_meta.loc;
    return loc && loc.file ? loc.file + ':' + loc.line + ':' + loc.column : null;
  }

  function getTemplateSource(el) {
    var loc = el.__svelte_meta && el.__svelte_meta.loc;
    if (loc && loc.file && typeof loc.line === 'number') {
      // Svelte 4 counts lines from zero and also reports a character offset.
      return cleanSourcePath(loc.file) + ':' + (loc.line + (typeof loc.char === 'number' ? 1 : 0));
    }
    var vue = el.__vueParentComponent;
    return vue && vue.type && typeof vue.type.__file === 'string' ? cleanSourcePath(vue.type.__file) : null;
  }

  function getReactMetadata(el) {
    try {
      var fiber = getFiberFromElement(el);
      var components = [];
      var sourceFile = null;
      var depth = 0;
      while (fiber && depth < 35) {
        var name = getComponentNameFromFiber(fiber);
        if (name && !shouldSkipReactName(name) && components.indexOf(name) === -1 && components.length < 6) {
          components.push(name);
        }
        var source = fiber._debugSource || (fiber._debugOwner && fiber._debugOwner._debugSource);
        if (!sourceFile && source && source.fileName && source.lineNumber) {
          sourceFile = cleanSourcePath(source.fileName) + ':' + source.lineNumber +
            (source.columnNumber !== undefined ? ':' + source.columnNumber : '');
          if (containsSecret(sourceFile)) {
            sourceFile = null;
          }
        }
        fiber = fiber.return;
        depth++;
      }
      if (!sourceFile) {
        sourceFile = getTemplateSource(el);
        if (sourceFile && containsSecret(sourceFile)) sourceFile = null;
      }
      return {
        reactComponents: components.length > 0
          ? clampStr(components.slice().reverse().map(function(c) { return '<' + c + '>'; }).join(' '), BUDGET.reactComponentsMaxLength)
          : null,
        sourceFile: sourceFile ? clampStr(sourceFile, BUDGET.sourceFileMaxLength) : null
      };
    } catch (e) {
      return { reactComponents: null, sourceFile: null };
    }
  }

  function buildScopedFrameSelector(frame) {
    var parts = [];
    for (var current = frame; current; ) {
      parts.unshift(buildSelector(current));
      var root = current.getRootNode ? current.getRootNode() : null;
      current = root && root.nodeType === 11 && root.host ? root.host : null;
    }
    return parts.join('${PATH_SEPARATOR}');
  }

  function extractPayload(el) {
    var rect = pickerFrameDom.rect(el, document);
    if (!rect) throw new Error('Element is outside the picker viewport');
    var doc = pickerFrameDom.ownerDocument(el) || document;
    var frames = pickerFrameDom.framesTo(doc, document) || [];
    var outerFrame = frames[frames.length - 1];
    var framePath = frames.slice().reverse().map(buildScopedFrameSelector);
    var readablePath = buildReadablePath(el);
    var rawFullPath = buildFullPath(el);
    var elementPath = (readablePath ? framePath.concat(readablePath) : framePath).join('${PATH_SEPARATOR}');
    var fullPath = (rawFullPath ? framePath.concat(rawFullPath) : framePath).join('${PATH_SEPARATOR}');
    var react = getReactMetadata(el);
    return {
      page: {
        sanitizedUrl: sanitizeUrl(window.location.href),
        title: document.title || '',
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        devicePixelRatio: window.devicePixelRatio || 1,
        capturedAt: new Date().toISOString()
      },
      target: {
        tagName: el.tagName.toLowerCase(),
        selector: buildSelector(el),
        elementPath: clampStr(elementPath, BUDGET.pathMaxLength),
        fullPath: clampStr(fullPath, BUDGET.pathMaxLength),
        cssClasses: containsSecret(el.getAttribute('class') || '')
          ? '[redacted]'
          : clampStr(el.getAttribute('class') || '', BUDGET.cssClassesMaxLength),
        nearbyElements: getNearbyElements(el),
        selectedText: getSelectedText(doc) || null,
        isFixed: isElementFixed(outerFrame || el),
        reactComponents: react.reactComponents,
        sourceFile: react.sourceFile,
        sameSourceCount: countSameSource(el),
        textSnippet: getTextSnippet(el),
        htmlSnippet: getHtmlSnippet(el),
        attributes: getSafeAttributes(el),
        accessibility: getAccessibility(el),
        rectViewport: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height
        },
        rectPage: {
          x: rect.x + window.scrollX,
          y: rect.y + window.scrollY,
          width: rect.width,
          height: rect.height
        },
        computedStyles: getComputedStyleSubset(el)
      },
      nearbyText: getNearbyText(el),
      ancestorPath: getAncestorPath(el),
      sourceStacks: react.sourceFile ? [] : getSourceStacks(el),
      screenshot: null
    };
  }

  // Catch selection clicks in the overlay so the page does not receive them.
`
