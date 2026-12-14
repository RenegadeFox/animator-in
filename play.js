// Animator In.com Video
// Plays one episode. Which one comes from the address, like
// play.html?id=avm&season=0&episode=0

var CREDIT_SECONDS = 5; // how long the tiny words stay before they fade
var SKIP_BUTTON_SECONDS = 5; // how long the Skip intro button stays before it fades
var SKIP_FADE_SECONDS = 1.5; // must match --fade-seconds in play.css

// The ads that play in the middle of every episode (pretend ads, since real ones cost money).
// One of them is picked at random each time. To add another ad, put its video in the
// videos folder and add a line here (with a comma after the line before it).
var AD_VIDEOS = [
  "videos/ad.mp4",
  "videos/ad-2.mp4",
  "videos/ad-4.mp4",
  "videos/ad-5.mp4"
];
var AD_START_WAIT_SECONDS = 6; // if the ad has not started by then, it is skipped
var AD_WINDOW_SECONDS = 5;   // the ad starts when the video gets to the middle (within this many seconds)

// ---------- Things on the page ----------
var player = document.getElementById("player");
var video = document.getElementById("video");
var credit = document.getElementById("credit");
var skipButton = document.getElementById("skip-button");
var adLabel = document.getElementById("ad-label");
var backLink = document.getElementById("back-link");
var notFoundMessage = document.getElementById("not-found");

// ---------- Find the episode ----------
var params = new URLSearchParams(window.location.search);
var showId = params.get("id");
var seasonNumber = parseInt(params.get("season"), 10);
var episodeNumber = parseInt(params.get("episode"), 10);

var show = null;
var episode = null;
if (showId && Object.prototype.hasOwnProperty.call(SHOW_PAGES, showId)) {
  show = SHOW_PAGES[showId];
  var season = show.seasons[seasonNumber];
  if (season) {
    episode = season.episodes[episodeNumber] || null;
  }
}

// ---------- Start ----------
if (episode && episode.video) {
  // The Back button goes to the show page this episode is from
  backLink.href = "show.html?id=" + encodeURIComponent(showId);
  document.title = "Animator In.com " + episode.title;
  video.src = episode.video;

  // Autoplay can be blocked, and that is fine: the play button still works
  var tryPlaying = video.play();
  if (tryPlaying && tryPlaying.catch) {
    tryPlaying.catch(function () {});
  }

  // While the ad is playing, the video element is showing the ad, so everything that
  // watches the episode (saving your place, counting it as watched, the skip buttons)
  // has to wait. This tells them.
  var inAd = false;

  // An episode counts as watched once you reach the half-way point
  var countedAsWatched = false;
  video.addEventListener("timeupdate", function () {
    if (inAd) {
      return;
    }
    if (!countedAsWatched && video.duration > 0 && video.currentTime >= video.duration / 2) {
      countedAsWatched = true;
      markEpisodeWatched(showId, seasonNumber, episodeNumber);
    }
  });

  // ---------- Continue watching ----------
  // We remember where you stopped, so you can carry on from there later.
  var SAVE_EVERY_SECONDS = 2;
  var MIN_SECONDS_TO_SAVE = 5;   // a few seconds in is not worth remembering
  var lastSavedAt = -100;
  var finishedPlaying = false;

  function rememberPlace() {
    if (inAd || finishedPlaying || !(video.duration > 0) || video.currentTime < MIN_SECONDS_TO_SAVE) {
      return;
    }
    saveEpisodeProgress(showId, seasonNumber, episodeNumber, video.currentTime, video.duration);
    lastSavedAt = video.currentTime;
  }

  video.addEventListener("timeupdate", function () {
    if (inAd) {
      return;
    }
    if (Math.abs(video.currentTime - lastSavedAt) >= SAVE_EVERY_SECONDS) {
      rememberPlace();
    }
  });
  video.addEventListener("pause", rememberPlace);
  window.addEventListener("pagehide", rememberPlace);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") {
      rememberPlace();
    }
  });

  // Jump to where you stopped (unless that was almost the end).
  // "jumpToSeconds" is where the video should jump to as soon as it has loaded.
  var jumpToSeconds = getEpisodeProgressSeconds(showId, seasonNumber, episodeNumber);
  video.addEventListener("loadedmetadata", function () {
    if (!inAd && jumpToSeconds > 0 && jumpToSeconds < video.duration - 5) {
      video.currentTime = jumpToSeconds;
      // Coming back to a spot at or past the middle means you already got past the ad
      if (jumpToSeconds >= video.duration / 2 - 1) {
        adAlreadyPlayed = true;
      }
    }
    jumpToSeconds = 0; // only jump once
  });

  // Reaching the end means you finished it, so it leaves Continue watching
  video.addEventListener("ended", function () {
    if (inAd) {
      finishAd(); // the ad is over, so back to the episode
      return;
    }
    finishedPlaying = true;
    markEpisodeWatched(showId, seasonNumber, episodeNumber);
    clearEpisodeProgress(showId, seasonNumber, episodeNumber);
  });

  // ---------- Skip buttons (Skip intro, Skip credits) ----------
  // At a section's "from" time the button appears for a few seconds, then fades away.
  // Pressing it jumps the video to the section's "to" time.
  var skipSections = [];
  if (episode.skipIntro) {
    skipSections.push({ label: "Skip intro", from: episode.skipIntro.from, to: episode.skipIntro.to, shown: false });
  }
  if (episode.skipCredits) {
    skipSections.push({ label: "Skip credits", from: episode.skipCredits.from, to: episode.skipCredits.to, shown: false });
  }

  if (skipSections.length > 0) {
    var activeSection = null; // the section the button is showing for right now
    var skipFadeTimer = null;
    var skipHideTimer = null;

    function hideSkipButton() {
      window.clearTimeout(skipFadeTimer);
      window.clearTimeout(skipHideTimer);
      skipButton.hidden = true;
      skipButton.classList.remove("fade-out");
      activeSection = null;
    }

    function showSkipButton(section) {
      hideSkipButton();
      activeSection = section;
      skipButton.textContent = section.label; // textContent shows plain words only
      skipButton.hidden = false;
      skipFadeTimer = window.setTimeout(function () {
        skipButton.classList.add("fade-out");
        skipHideTimer = window.setTimeout(hideSkipButton, SKIP_FADE_SECONDS * 1000);
      }, SKIP_BUTTON_SECONDS * 1000);
    }

    video.addEventListener("timeupdate", function () {
      if (inAd) {
        return;
      }
      var time = video.currentTime;
      skipSections.forEach(function (section) {
        if (time >= section.from && time < section.to) {
          // Only shows when the video first gets to the start of the section,
          // not when you jump into the middle of it
          if (!section.shown && time < section.from + 2) {
            section.shown = true;
            showSkipButton(section);
          }
        } else {
          section.shown = false; // outside it, so it can show again next time
          if (activeSection === section) {
            hideSkipButton();
          }
        }
      });
    });

    skipButton.addEventListener("click", function () {
      if (activeSection) {
        var jumpTo = activeSection.to;
        hideSkipButton();
        video.currentTime = jumpTo;
      }
    });
  }

  // ---------- The ad in the middle ----------
  // When the episode gets to its middle, the ad plays, and then the episode carries on
  // from the same spot. It uses the same video box (not a second one), because iPads
  // only let a video play after you pressed play on that exact video.
  var adAlreadyPlayed = false;
  var spotBeforeAd = 0;
  var adWatchdog = null;

  function startAd() {
    adAlreadyPlayed = true;
    rememberPlace();                   // saves your spot (before the ad starts)
    spotBeforeAd = video.currentTime;
    inAd = true;
    video.pause();
    if (typeof hideSkipButton === "function") {
      hideSkipButton();                // there are no skip buttons during the ad
    }
    video.controls = false;            // no pausing or skipping the ad
    adLabel.textContent = "Ad";
    adLabel.hidden = false;
    video.src = AD_VIDEOS[Math.floor(Math.random() * AD_VIDEOS.length)];
    playVideo(finishAd);               // if the ad is not allowed to play, skip it
    // Safety: if the ad has not started after a few seconds, skip it so you are never stuck
    window.clearTimeout(adWatchdog);
    adWatchdog = window.setTimeout(function () {
      if (inAd && video.currentTime < 0.5) {
        finishAd();
      }
    }, AD_START_WAIT_SECONDS * 1000);
  }

  function finishAd() {
    if (!inAd) {
      return;
    }
    window.clearTimeout(adWatchdog);
    inAd = false;
    adLabel.hidden = true;
    video.controls = true;
    jumpToSeconds = spotBeforeAd;      // carry on where the episode was
    video.src = episode.video;
    playVideo();
  }

  // Starts playing. If the browser says no, "whenBlocked" runs (if there is one).
  // For the episode that is fine: the play button still works.
  function playVideo(whenBlocked) {
    var trying = video.play();
    if (trying && trying.catch) {
      trying.catch(function () {
        if (whenBlocked) {
          whenBlocked();
        }
      });
    }
  }

  video.addEventListener("timeupdate", function () {
    if (inAd) {
      // Shows how much of the ad is left, like "Ad · 0:12"
      if (video.duration > 0) {
        var left = Math.max(0, Math.ceil(video.duration - video.currentTime));
        adLabel.textContent = "Ad · 0:" + (left < 10 ? "0" : "") + left;
      }
      return;
    }
    // The ad only starts while the episode is really playing (not paused, not just loading)
    if (adAlreadyPlayed || video.paused || !(video.duration > 0)) {
      return;
    }
    var middle = video.duration / 2;
    // Only when the video plays INTO the middle (not when you jump far past it)
    if (video.currentTime >= middle && video.currentTime < middle + AD_WINDOW_SECONDS) {
      startAd();
    }
  });

  // If the ad cannot load, skip it so the episode is never stuck
  video.addEventListener("error", function () {
    if (inAd) {
      finishAd();
    }
  });

  // Tiny credit words, then they fade away
  if (episode.credit) {
    credit.textContent = episode.credit; // textContent shows plain words only
    credit.hidden = false;
    window.setTimeout(function () {
      credit.classList.add("fade-out");
    }, CREDIT_SECONDS * 1000);
  }
} else {
  player.hidden = true;
  notFoundMessage.hidden = false;
}
