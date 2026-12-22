// ==UserScript==
// @name         Multiview Ad Skip (YouTube/Twitch embed)
// @namespace    https://clowncat001.github.io/multiview/
// @version      0.2.0
// @description  YouTube埋め込み広告の自動スキップ・ミュート・高速再生と、Twitch広告中のミュート・黒画面化。複数窓視聴用。
// @match        https://www.youtube.com/embed/*
// @match        https://www.youtube-nocookie.com/embed/*
// @match        https://www.youtube.com/watch*
// @match        https://m.youtube.com/watch*
// @match        https://player.twitch.tv/*
// @match        https://embed.twitch.tv/*
// @match        https://www.twitch.tv/*
// @match        https://clowncat001.github.io/multiview/*
// @run-at       document-start
// @inject-into  content
// @updateURL    https://clowncat001.github.io/multiview/multiview-ad-skip.user.js
// @downloadURL  https://clowncat001.github.io/multiview/multiview-ad-skip.user.js
// ==/UserScript==

(function () {
  'use strict';

  var host = location.hostname;
  var isYouTube = /(^|\.)youtube(-nocookie)?\.com$/.test(host);
  var isTwitch = /(^|\.)twitch\.tv$/.test(host);
  var isMultiviewTop = host === 'clowncat001.github.io';
  if (!isYouTube && !isTwitch && !isMultiviewTop) return;

  // --- 注入確認バッジ（数秒だけ表示） ---
  // 複数窓の各プレイヤー左下にこれが出れば、スクリプトが
  // 埋め込み(iframe)の中まで入っている証拠になる。
  function showBadge() {
    if (!document.body || document.getElementById('mv-adskip-badge')) return;
    var b = document.createElement('div');
    b.id = 'mv-adskip-badge';
    b.textContent = isMultiviewTop ? 'ad-skip v2: top' : 'ad-skip v2: player';
    b.style.cssText = [
      'position:fixed', 'left:8px', 'top:8px', 'z-index:2147483647',
      'background:rgba(180,0,0,.85)', 'color:#fff', 'font-size:14px',
      'font-weight:bold', 'padding:4px 9px', 'border-radius:8px',
      'pointer-events:none', 'font-family:sans-serif'
    ].join(';');
    document.body.appendChild(b);
  }
  // プレイヤー側のDOM再構築で消されても、20秒間は出し直す。
  var badgeUntil = Date.now() + 20000;
  var badgeTimer = setInterval(function () {
    if (Date.now() > badgeUntil) {
      clearInterval(badgeTimer);
      var b = document.getElementById('mv-adskip-badge');
      if (b) b.remove();
      return;
    }
    showBadge();
  }, 500);
  showBadge();
  document.addEventListener('DOMContentLoaded', showBadge);
  if (isMultiviewTop) return; // 複数窓の親ページでは注入確認だけ

  function visible(el) {
    if (!el) return false;
    var s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' &&
           el.offsetParent !== null || el.getClientRects().length > 0;
  }

  // ================= YouTube =================
  if (isYouTube) {
    // バナー/オーバーレイ広告を隠す（スキップボタンは隠さない）
    var style = document.createElement('style');
    style.textContent =
      '.ytp-ad-overlay-container,.ytp-ad-overlay-slot,.ytp-ad-text-overlay,' +
      '.ytp-ad-image-overlay,.ytp-ad-action-interstitial,.ytp-ad-progress-list' +
      '{display:none!important}';
    (document.head || document.documentElement).appendChild(style);

    var saved = null;      // 広告前の {muted, volume, rate}
    var lastSeekAt = 0;

    function tickYouTube() {
      var player = document.querySelector('.html5-video-player, #movie_player');
      var video = document.querySelector('video.html5-main-video, video');
      if (!player || !video) return;

      var adShowing = player.classList.contains('ad-showing') ||
                      player.classList.contains('ad-interrupting');

      // スキップボタンが出ていれば押す
      var skip = document.querySelector(
        '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern,' +
        ' .videoAdUiSkipButton');
      if (skip && visible(skip)) {
        try { skip.click(); } catch (e) {}
      }
      var overlayClose = document.querySelector('.ytp-ad-overlay-close-button');
      if (overlayClose && visible(overlayClose)) {
        try { overlayClose.click(); } catch (e) {}
      }

      if (adShowing) {
        if (!saved) {
          saved = {
            muted: video.muted,
            volume: video.volume,
            rate: video.playbackRate || 1
          };
        }
        video.muted = true;
        try { video.playbackRate = 16; } catch (e) {}
        // スキップ不可広告は末尾へ飛ばす（有限長の広告のみ、2秒に1回まで）
        var now = Date.now();
        if (isFinite(video.duration) && video.duration > 1 &&
            video.currentTime < video.duration - 0.5 &&
            now - lastSeekAt > 2000) {
          lastSeekAt = now;
          try { video.currentTime = video.duration - 0.05; } catch (e) {}
        }
      } else if (saved) {
        video.muted = saved.muted;
        video.volume = saved.volume;
        try { video.playbackRate = saved.rate; } catch (e) {}
        saved = null;
      }
    }
    setInterval(tickYouTube, 250);
  }

  // ================= Twitch =================
  if (isTwitch) {
    var twSaved = null;
    var adGoneSince = 0;

    function twitchAdShowing() {
      return !!document.querySelector(
        '[data-a-target="video-ad-label"],' +
        '[data-a-target="video-ad-countdown"],' +
        '.video-player__ad-overlay,' +
        '[class*="ad-overlay"],' +
        '[data-test-selector="ad-banner-default-text"]');
    }

    function tickTwitch() {
      var video = document.querySelector('video');
      if (!video) return;

      // スキップ/閉じるボタンがあれば押す
      var skip = document.querySelector(
        '[data-a-target="ad-skip-button"], button[aria-label*="Skip ad"],' +
        ' button[aria-label*="広告をスキップ"]');
      if (skip && visible(skip)) {
        try { skip.click(); } catch (e) {}
      }

      if (twitchAdShowing()) {
        adGoneSince = 0;
        if (!twSaved) {
          twSaved = { muted: video.muted, opacity: video.style.opacity || '' };
        }
        video.muted = true;
        video.style.opacity = '0'; // 広告中は黒画面
      } else if (twSaved) {
        // ラベルが一瞬消えただけの誤判定を避けるため1秒待って復帰
        if (!adGoneSince) adGoneSince = Date.now();
        if (Date.now() - adGoneSince > 1000) {
          video.muted = twSaved.muted;
          video.style.opacity = twSaved.opacity;
          twSaved = null;
          adGoneSince = 0;
        }
      }
    }
    setInterval(tickTwitch, 250);
  }
})();
