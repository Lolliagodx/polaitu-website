(function () {
  'use strict';
  var mediaCards = new Set();
  var mediaStates = new WeakMap();
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var soundEnabled = true;
  function updateSound(state) {
    var muted = !state.video || state.video.muted;
    state.soundButton.setAttribute('aria-label', muted ? 'Включить звук' : 'Выключить звук');
    state.soundButton.setAttribute('aria-pressed', String(!muted));
    state.soundButton.classList.toggle('is-muted', muted);
    state.soundButton.title = muted ? 'Включить звук' : 'Выключить звук';
  }
  function warmVideo(state) {
    if (!state.video || !state.source) return;
    clearTimeout(state.unloadTimer);
    state.unloadTimer = null;
    if (!state.video.getAttribute('src')) {
      state.video.preload = 'auto';
      state.video.src = state.source;
      state.video.load();
    }
  }
  function revealFrame(state, video) {
    if (state.video !== video || video.readyState < 2) return;
    video.classList.add('is-frame-ready');
    if (state.wantsPlay && !video.paused && state.inView && !document.hidden) {
      state.hasPlayed = true;
      state.card.classList.add('is-playing', 'has-video-frame');
    }
  }
  function syncVideo(state) {
    var video = state.video;
    if (!video) return;
    if (state.near || state.wantsPlay) warmVideo(state);
    var shouldPlay = state.wantsPlay && state.inView && !document.hidden;
    if (shouldPlay) {
      video.muted = !soundEnabled || state.audioBlocked;
      revealFrame(state, video);
      if (video.paused && !state.playPending) {
        state.playPending = video;
        var interrupted = false;
        video.play().then(function () {
          if (state.video !== video) { video.pause(); return; }
          revealFrame(state, video);
        }).catch(function (error) {
          if (state.video !== video || !state.wantsPlay || !state.inView || document.hidden) return;
          // Hover may be allowed only without sound until the first click/tap.
          if (error.name === 'NotAllowedError' && !video.muted) {
            state.audioBlocked = true; video.muted = true; updateSound(state);
            return video.play().then(function () {
              if (state.video === video && state.wantsPlay) revealFrame(state, video);
              else video.pause();
            }).catch(function () { if (state.video === video) state.card.classList.remove('is-playing'); });
          }
          if (error.name === 'AbortError') interrupted = true;
          else state.card.classList.remove('is-playing');
        }).finally(function () {
          if (state.playPending === video) state.playPending = null;
          if (state.video !== video) return;
          if (!state.wantsPlay || !state.inView || document.hidden) video.pause();
          else if (interrupted && video.paused) syncVideo(state);
        });
      }
    } else {
      video.pause();
      state.card.classList.remove('is-playing');
      // Retain the decoded buffer between hovers; release it only far offscreen.
      if (!state.near && !state.unloadTimer && video.getAttribute('src')) {
        state.unloadTimer = setTimeout(function () {
          state.unloadTimer = null;
          if (state.video !== video || state.near || state.wantsPlay) return;
          state.hasPlayed = false; state.card.classList.remove('has-video-frame');
          video.classList.remove('is-frame-ready'); video.removeAttribute('src'); video.load();
        }, 5000);
      }
    }
    updateSound(state);
    state.card.setAttribute('aria-pressed', String(shouldPlay));
    state.card.setAttribute('aria-label', (shouldPlay ? 'Пауза: ' : state.hasPlayed ? 'Продолжить ролик: ' : 'Воспроизвести ролик: ') + state.title);
  }
  function startCard(state, gesture) {
    mediaCards.forEach(function (other) {
      if (other !== state && other.wantsPlay) { other.wantsPlay = false; syncVideo(other); }
    });
    if (gesture) state.audioBlocked = false;
    state.wantsPlay = true; syncVideo(state);
  }
  function toggleCard(state) {
    if (state.wantsPlay) {
      state.userPaused = true; state.wantsPlay = false; syncVideo(state);
    } else {
      state.userPaused = false; startCard(state, true);
    }
  }
  var mediaObserver = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var state = mediaStates.get(entry.target);
      state.inView = entry.isIntersecting;
      if (!state.inView) state.wantsPlay = false;
      syncVideo(state);
    });
  }, { threshold: 0.01 }) : null;
  var warmObserver = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var state = mediaStates.get(entry.target);
      state.near = entry.isIntersecting; syncVideo(state);
    });
  }, { rootMargin: '450px 0px', threshold: 0 }) : null;
  function prepareCard(card) {
    var state = mediaStates.get(card);
    if (state) return state;
    var image = card.querySelector('img');
    state = { card: card, imageTemplate: image.cloneNode(), wantsPlay: false, userPaused: false, hasPlayed: false, audioBlocked: false,
      inView: !mediaObserver, near: !warmObserver, layers: [], revision: 0, suppressClickUntil: 0 };
    image.remove();
    mediaStates.set(card, state); mediaCards.add(state);
    card.setAttribute('role', 'button'); card.tabIndex = 0;
    card.setAttribute('aria-pressed', 'false');
    var soundButton = document.createElement('button');
    soundButton.type = 'button'; soundButton.className = 'smm-media-sound';
    soundButton.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path class="smm-media-sound__waves" d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path class="smm-media-sound__slash" d="m15 9 6 6m0-6-6 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
    state.soundButton = soundButton; card.appendChild(soundButton); updateSound(state);
    soundButton.addEventListener('click', function (event) {
      event.stopPropagation();
      soundEnabled = !!state.video.muted; state.audioBlocked = false;
      state.video.muted = !soundEnabled;
      if (state.wantsPlay) syncVideo(state);
      else updateSound(state);
    });
    card.addEventListener('pointerenter', function (event) {
      // Leaving the card does not interrupt playback; an explicit pause persists.
      if (event.pointerType === 'mouse' && !state.userPaused) startCard(state, false);
    });
    card.addEventListener('click', function (event) {
      if (event.target.closest('a,button') || performance.now() < state.suppressClickUntil) return;
      toggleCard(state);
    });
    card.addEventListener('keydown', function (event) {
      if (event.target !== card || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault(); toggleCard(state);
    });
    if (mediaObserver) mediaObserver.observe(card);
    if (warmObserver) warmObserver.observe(card);
    return state;
  }
  function setInlineVideo(card, source, poster, title) {
    var state = prepareCard(card);
    var revision = ++state.revision;
    clearTimeout(state.unloadTimer); state.unloadTimer = null; state.playPending = null;
    // During rapid clicks retain a fully visible layer, not a still-loading cover.
    var previous = state.layers.slice().reverse().find(function (layer) {
      return layer.classList.contains('is-current') && Number(getComputedStyle(layer).opacity) > .99;
    }) || state.layers[0];
    if (previous && card.classList.contains('has-video-frame')) previous.classList.add('is-outgoing-playing');
    function release(layer) {
      var oldVideo = layer.querySelector('video');
      if (oldVideo) { oldVideo.pause(); oldVideo.removeAttribute('src'); oldVideo.load(); }
      layer.remove();
    }
    // Only the outgoing and incoming media layers may exist during a crossfade.
    if (state.fadeTimer) clearTimeout(state.fadeTimer);
    state.layers.filter(function (layer) { return layer !== previous; }).forEach(release);
    state.layers = previous ? [previous] : [];
    if (state.video) {
      state.video.pause();
      if (state.video._readyFrame) state.video.cancelVideoFrameCallback(state.video._readyFrame);
    }
    var layer = document.createElement('span'); layer.className = 'smm-media-layer';
    var image = state.imageTemplate.cloneNode();
    image.src = poster; image.alt = 'Кадр из работы ' + title;
    if (previous) image.loading = 'eager';
    layer.appendChild(image); card.appendChild(layer); state.layers.push(layer);
    state.video = null; state.source = source; state.title = title;
    state.wantsPlay = false; state.userPaused = false; state.hasPlayed = false;
    card.classList.remove('is-playing', 'has-video-frame');
    card.setAttribute('aria-label', 'Воспроизвести ролик: ' + title);
    card.setAttribute('aria-pressed', 'false');
    if (source) {
      var video = document.createElement('video');
      video.className = 'smm-inline-video';
      video.setAttribute('aria-hidden', 'true');
      video.muted = !soundEnabled || state.audioBlocked; video.loop = true; video.playsInline = true;
      video.setAttribute('playsinline', ''); video.preload = 'none';
      video.addEventListener('loadeddata', function () { revealFrame(state, video); });
      video.addEventListener('playing', function () {
        if (state.video !== video) return;
        if (!state.wantsPlay || !state.inView || document.hidden) { syncVideo(state); return; }
        revealFrame(state, video); updateSound(state);
      });
      video.addEventListener('error', function () {
        if (state.video !== video) return;
        state.wantsPlay = false; card.classList.remove('is-playing'); card.setAttribute('aria-pressed', 'false');
      });
      video.poster = poster; layer.appendChild(video); state.video = video;
    }
    function reveal() {
      if (revision !== state.revision) return;
      requestAnimationFrame(function () {
        if (revision !== state.revision) return;
        layer.classList.add('is-current');
        state.fadeTimer = setTimeout(function () {
          if (revision !== state.revision) return;
          state.layers.filter(function (old) { return old !== layer; }).forEach(release);
          state.layers = [layer];
        }, reducedMotion.matches ? 0 : 480);
      });
    }
    if (!previous || reducedMotion.matches) { layer.classList.add('is-current'); reveal(); }
    else if (image.decode) image.decode().then(reveal, reveal);
    else if (image.complete) reveal();
    else { image.addEventListener('load', reveal, { once: true }); image.addEventListener('error', reveal, { once: true }); }
    if (card.matches(':hover') && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      startCard(state, false);
    } else syncVideo(state);
  }
  document.addEventListener('visibilitychange', function () { mediaCards.forEach(syncVideo); });
  document.querySelectorAll('.smm-gallery__item[data-video-source]').forEach(function (card) {
    setInlineVideo(card, card.dataset.videoSource, card.querySelector('img').getAttribute('src'), card.dataset.previewTitle);
  });
  var cases = window.POLAITU_SMM_CASES || [];
  cases.forEach(function (entry) {
    var root = document.querySelector('[data-smm-case="' + entry.id + '"]');
    if (!root || !entry.slides || !entry.slides.length) return;
    var controls = root.querySelector('[data-case-controls]');
    var poster = root.querySelector('[data-case-poster]');
    var current = 0;
    var initialized = false;
    var buttons = [];
    if (entry.slides.length > 1) {
      controls.setAttribute('role', 'group');
      controls.setAttribute('aria-label', 'Слайды кейса');
    }
    function show(index) {
      var next = (index + entry.slides.length) % entry.slides.length;
      if (initialized && next === current) return;
      current = next;
      var slide = entry.slides[current];
      root.querySelector('[data-case-title]').innerHTML = slide.titleHTML || entry.titleHTML;
      root.querySelector('[data-case-logo]').src = slide.logo || entry.logo;
      root.querySelector('[data-case-goal]').innerHTML = slide.goalHTML || entry.goalHTML;
      poster.dataset.videoSource = slide.video || '';
      poster.dataset.sourceUrl = slide.sourceUrl || '';
      poster.dataset.previewTitle = (slide.titleHTML || entry.titleHTML).replace(/<br\s*\/?\s*>/gi, ' ').replace(/<[^>]*>/g, '') + (slide.videoTitle ? ' — ' + slide.videoTitle : '');
      poster.setAttribute('aria-label', poster.dataset.previewTitle);
      setInlineVideo(poster, slide.video, slide.poster, poster.dataset.previewTitle);
      var sourceLink = root.querySelector('[data-case-source]');
      if (!sourceLink) { sourceLink = document.createElement('a'); sourceLink.dataset.caseSource = ''; sourceLink.className = 'smm-case__source'; sourceLink.target = '_blank'; sourceLink.rel = 'noopener noreferrer'; poster.appendChild(sourceLink); }
      sourceLink.hidden = !slide.sourceUrl;
      if (slide.sourceUrl) { sourceLink.href = slide.sourceUrl; sourceLink.textContent = 'Оригинал ролика в VK ↗'; } else sourceLink.removeAttribute('href');
      root.querySelector('[data-case-views]').textContent = slide.views;
      root.querySelector('[data-case-metric-label]').textContent = slide.metricLabel;
      root.querySelector('[data-case-metric-value]').textContent = slide.metricValue;
      var comments = root.querySelector('[data-case-comments]');
      comments.replaceChildren();
      (slide.comments || []).forEach(function (src) {
        var image = document.createElement('img');
        image.className = 'smm-case__comment'; image.src = src; image.alt = 'Комментарий зрителя к работе'; image.loading = 'lazy';
        var wrapper = document.createElement('div'); wrapper.className = 'smm-comment'; wrapper.appendChild(image); comments.appendChild(wrapper);
      });
      comments.hidden = !(slide.comments || []).length;
      comments.dispatchEvent(new CustomEvent('smm:comments-changed', { bubbles: true }));
      buttons.forEach(function (button, i) { button.setAttribute('aria-pressed', String(i === current)); });
      if (initialized && !reducedMotion.matches) {
        root.querySelectorAll('[data-case-title],[data-case-goal],.smm-case__metrics').forEach(function (element) {
          if (element._slideAnimation) element._slideAnimation.cancel();
          if (element.animate) element._slideAnimation = element.animate([
            { opacity: 0 }, { opacity: 1 }
          ], { duration: 360, easing: 'ease-out' });
        });
      }
      initialized = true;
    }
    if (entry.slides.length > 1) entry.slides.forEach(function (slide, index) {
      var button = document.createElement('button');
      button.type = 'button'; button.className = 'smm-case__dot';
      button.setAttribute('aria-label', 'Слайд ' + (index + 1) + ' из ' + entry.slides.length);
      button.addEventListener('click', function () { show(index); button.focus({ preventScroll: true }); });
      controls.appendChild(button); buttons.push(button);
    });
    if (entry.slides.length > 1) {
      var media = document.createElement('div'); media.className = 'smm-case__media';
      poster.parentNode.insertBefore(media, poster); media.appendChild(poster);
      var nextButton = document.createElement('button');
      nextButton.type = 'button'; nextButton.className = 'smm-case__next';
      nextButton.setAttribute('aria-label', 'Следующий ролик');
      nextButton.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 5 7 7-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      nextButton.addEventListener('click', function () { show(current + 1); });
      root.querySelector('.smm-case__body').appendChild(nextButton);
      var mobileNext = nextButton.cloneNode(true);
      mobileNext.classList.add('smm-case__next--mobile');
      mobileNext.addEventListener('click', function () { show(current + 1); });
      media.appendChild(mobileNext);
    }
    root.addEventListener('keydown', function (event) {
      if (entry.slides.length < 2) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault(); show(current + (event.key === 'ArrowRight' ? 1 : -1));
    });
    var touchStart = null;
    if (entry.slides.length > 1) poster.style.touchAction = 'pan-y';
    poster.addEventListener('pointerdown', function (event) { if (entry.slides.length > 1) touchStart = { x: event.clientX, y: event.clientY }; });
    poster.addEventListener('pointerup', function (event) {
      if (!touchStart) return;
      var dx = event.clientX - touchStart.x, dy = event.clientY - touchStart.y; touchStart = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
        mediaStates.get(poster).suppressClickUntil = performance.now() + 500;
        show(current + (dx < 0 ? 1 : -1));
      }
    });
    poster.addEventListener('pointercancel', function () { touchStart = null; });
    show(entry.id === 'zapravka' ? 1 : 0);
    // Reserve the tallest title/intro at the current width, including after fonts load.
    // A longer brand name must never move the video frame or the slide controls.
    function reserveHeadingSpace() {
      ['heading', 'goal'].forEach(function (part) {
        var original = root.querySelector('.smm-case__' + part);
        var probe = original.cloneNode(true);
        probe.removeAttribute('id'); probe.setAttribute('aria-hidden', 'true'); probe.inert = true;
        probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;top:0;left:0;width:' + root.clientWidth + 'px;';
        probe.querySelectorAll('[id]').forEach(function (element) { element.removeAttribute('id'); });
        root.appendChild(probe);
        var height = 0;
        entry.slides.forEach(function (slide) {
          if (part === 'heading') probe.querySelector('[data-case-title]').innerHTML = slide.titleHTML || entry.titleHTML;
          else probe.innerHTML = slide.goalHTML || entry.goalHTML;
          height = Math.max(height, probe.getBoundingClientRect().height);
        });
        probe.remove(); original.style.minHeight = Math.ceil(height) + 'px';
      });
    }
    reserveHeadingSpace();
    if (document.fonts) document.fonts.ready.then(reserveHeadingSpace);
    if ('ResizeObserver' in window) {
      var previousWidth = root.clientWidth;
      new ResizeObserver(function () {
        if (root.clientWidth !== previousWidth) { previousWidth = root.clientWidth; reserveHeadingSpace(); }
      }).observe(root);
    } else window.addEventListener('resize', reserveHeadingSpace);
  });
  var contact = document.getElementById('smmContactForm');
  if (contact) contact.addEventListener('submit', function (event) {
    var submit = document.querySelector('[form="smmContactForm"]');
    if (submit && submit.disabled) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  var hero = document.querySelector('[data-smm-hero-video]');
  if (hero) {
    hero.addEventListener('error', function () { hero.classList.add('is-unavailable'); });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) hero.pause();
    else if ('IntersectionObserver' in window) new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) hero.play().catch(function () {}); else hero.pause();
    }).observe(hero);
  }
})();
