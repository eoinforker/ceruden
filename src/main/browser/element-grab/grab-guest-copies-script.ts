/** Faint outlines on the other places an element shows, when it is written once and rendered many times. */
export const GRAB_GUEST_COPIES_SCRIPT = `  var MAX_SHOWN_COPIES = 60;
  var MAX_SCANNED_PEERS = 2000;
  var COPY_SCAN_SLICE_MS = 3;
  var copiesLayer = document.createElement('div');
  copiesLayer.setAttribute('data-ceruden-grab-copies', '');
  overlay.insertBefore(copiesLayer, highlightBox);
  var copyBoxes = [];
  var copiesOf = null;
  var copiesPlace = '';
  var copyEls = [];
  var copyFrame = 0;

  function placeCopies() {
    var boundsCache = new Map();
    var rects = [];
    // Every read comes before the first write, so the page lays out once.
    for (var i = 0; i < copyEls.length && rects.length < MAX_SHOWN_COPIES; i++) {
      var rect = pickerFrameDom.isConnected(copyEls[i])
        ? pickerFrameDom.rect(copyEls[i], document, 'visible', boundsCache)
        : null;
      if (rect && rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 &&
          rect.left < window.innerWidth && rect.top < window.innerHeight) rects.push(rect);
    }
    for (var j = 0; j < Math.max(rects.length, copyBoxes.length); j++) {
      var box = copyBoxes[j];
      var at = rects[j];
      if (!at) {
        box.style.display = 'none';
        continue;
      }
      if (!box) {
        box = document.createElement('div');
        box.style.cssText = 'position:fixed;left:0;top:0;box-sizing:border-box;border:1px dashed rgba(255,255,255,0.85);border-radius:3px;pointer-events:none;box-shadow:0 0 0 1px rgba(0,0,0,0.35);';
        copyBoxes.push(box);
        copiesLayer.appendChild(box);
      }
      box.style.transform = 'translate(' + at.x + 'px,' + at.y + 'px)';
      box.style.width = at.width + 'px';
      box.style.height = at.height + 'px';
      box.style.display = 'block';
    }
  }

  function clearCopies() {
    if (copyFrame) cancelAnimationFrame(copyFrame);
    copyFrame = 0;
    copiesOf = null;
    copyEls = [];
    for (var i = 0; i < copyBoxes.length; i++) copyBoxes[i].style.display = 'none';
  }

  // Looks for copies only when the element changes, a few milliseconds a frame; later calls just follow scrolling.
  function showCopies(el, rect) {
    var place = [rect.x, rect.y, rect.width, rect.height].join();
    if (el === copiesOf) {
      if (place !== copiesPlace && copyEls.length > 0 && !copyFrame) {
        copyFrame = requestAnimationFrame(function() { copyFrame = 0; placeCopies(); });
      }
      copiesPlace = place;
      return;
    }
    clearCopies();
    copiesOf = el;
    copiesPlace = place;
    var next = 0;
    var site = null;
    var peers = null;
    var scan = function() {
      copyFrame = 0;
      if (el !== currentEl) return;
      try {
        var started = performance.now();
        if (!peers) {
          site = getWrittenAt(el);
          if (!site) return;
          peers = pickerFrameDom.ownerDocument(el).getElementsByTagName(el.tagName);
        }
        var end = Math.min(peers.length, MAX_SCANNED_PEERS);
        while (next < end) {
          var peer = peers[next++];
          if (peer !== el && getWrittenAt(peer) === site) copyEls.push(peer);
          if (performance.now() - started > COPY_SCAN_SLICE_MS) break;
        }
        if (next < end) copyFrame = requestAnimationFrame(scan);
        else if (copyEls.length > 0) placeCopies();
      } catch (e) {
        clearCopies();
      }
    };
    copyFrame = requestAnimationFrame(scan);
  }
`
